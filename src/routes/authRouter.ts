import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, eq, isNotNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { roles, users } from '../db/schema.ts';
import { ensureBootstrapped, logAudit } from '../db/seedAndBootstrap.ts';
import {
  defaultPermissionsForRole,
  requireAuth,
  resolvePermissionsForRole,
  type AuthRequest,
  type RoleName,
  type RolePermissions,
} from '../middleware/auth.ts';
import type { Request } from 'express';
import {
  createSessionCookieValue,
  hashPassword,
  SESSION_COOKIE_NAME,
  verifyPassword,
  verifySessionCookieValue,
} from '../services/passwordAuth.ts';

export const authRouter = Router();

function parseCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      const val = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return undefined;
}

function getSessionCookieOptions(req: Request) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    path: '/',
    maxAge: 8 * 60 * 60 * 1000,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    secure: isHttps,
  };
}

export function toSafeUser(u: typeof users.$inferSelect, permissions?: RolePermissions) {
  const roleName = (u.roleName as RoleName) || 'Viewer';
  return {
    id: u.id,
    uid: u.uid ?? null,
    username: u.username || u.email.split('@')[0],
    email: u.email,
    displayName: u.displayName,
    roleId: u.roleId ?? null,
    roleName,
    permissions: permissions ?? defaultPermissionsForRole(roleName),
    isActive: u.isActive,
    hasPassword: Boolean(u.passwordHash),
    lastLoginDate: u.lastLoginDate ?? null,
    createdDate: u.createdDate,
    modifiedDate: u.modifiedDate,
  };
}

function constantTimeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getEnvAdminConfig() {
  const password = typeof process.env.ADMIN_DEFAULT_PASSWORD === 'string'
    ? process.env.ADMIN_DEFAULT_PASSWORD
    : '';
  const username = (process.env.ADMIN_DEFAULT_USERNAME || '').trim().toLowerCase();
  return {
    configured: password.length > 0,
    password,
    username,
  };
}

// GET /api/auth/setup-status (public; also resolves optional active session without 401)
authRouter.get('/setup-status', async (req, res) => {
  try {
    await ensureBootstrapped();
    const envAdmin = getEnvAdminConfig();
    const existingPasswordAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.roleName, 'Admin'),
          eq(users.isActive, true),
          isNotNull(users.passwordHash),
        ),
      );
    const needsAdminSetup = !envAdmin.configured && existingPasswordAdmins.length === 0;
    let defaultUsername: string | undefined;
    if (needsAdminSetup) {
      const [firstAdmin] = await db
        .select({ username: users.username, email: users.email })
        .from(users)
        .where(and(eq(users.roleName, 'Admin'), eq(users.isActive, true)))
        .orderBy(asc(users.id));
      defaultUsername = envAdmin.username || firstAdmin?.username || firstAdmin?.email.split('@')[0] || 'admin';
    }
    const allRoles = await db.select().from(roles).orderBy(asc(roles.id));

    let currentUser: ReturnType<typeof toSafeUser> | null = null;
    const sessionCookie = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
    const session = verifySessionCookieValue(sessionCookie);
    if (session) {
      const [dbUser] = await db.select().from(users).where(eq(users.id, session.userId));
      if (dbUser && dbUser.isActive) {
        const permissions = await resolvePermissionsForRole((dbUser.roleName as RoleName) || 'Viewer');
        currentUser = toSafeUser(dbUser, permissions);
      }
    }

    res.json({
      needsAdminSetup,
      defaultUsername,
      roles: allRoles,
      user: currentUser,
    });
  } catch (error) {
    console.error('Error checking auth setup status:', error);
    res.status(500).json({ error: 'Failed to check authentication setup status.' });
  }
});

// POST /api/auth/setup-admin (public one-time first-run setup)
authRouter.post('/setup-admin', async (req, res) => {
  try {
    await ensureBootstrapped();
    const envAdmin = getEnvAdminConfig();
    if (envAdmin.configured) {
      res.status(403).json({
        error: 'Admin login is already configured via environment secrets. Please sign in with your User ID and password.',
      });
      return;
    }

    const body = req.body || {};
    const rawUsername = String(body.username || body.email || '').trim().toLowerCase();
    const username = rawUsername.includes('@') ? rawUsername.split('@')[0] : rawUsername;
    const emailInput = String(body.email || '').trim().toLowerCase();
    const email = emailInput.includes('@') ? emailInput : `${username}@packyatra.internal`;
    const displayName = String(body.displayName || '').trim() || username || 'Administrator';
    const password = String(body.password || '');

    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      res.status(400).json({
        error: 'Username must be at least 3 characters (letters, numbers, dot, underscore, or hyphen).',
      });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    const passwordHash = hashPassword(password);

    const createdOrUpdated = await db.transaction(async (tx) => {
      const existingPasswordAdmins = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.roleName, 'Admin'),
            eq(users.isActive, true),
            isNotNull(users.passwordHash),
          ),
        );

      if (existingPasswordAdmins.length > 0) {
        return null;
      }

      const [adminRole] = await tx.select().from(roles).where(eq(roles.name, 'Admin'));
      const [existingMatch] = await tx
        .select()
        .from(users)
        .where(
          or(
            sql`LOWER(${users.username}) = LOWER(${username})`,
            sql`LOWER(${users.email}) = LOWER(${email})`,
          ),
        );
      const now = new Date();

      if (existingMatch) {
        const [upd] = await tx
          .update(users)
          .set({
            username,
            displayName: displayName || existingMatch.displayName,
            passwordHash,
            roleId: adminRole?.id ?? existingMatch.roleId,
            roleName: 'Admin',
            isActive: true,
            lastLoginDate: now,
            modifiedDate: now,
            modifiedBy: username,
          })
          .where(eq(users.id, existingMatch.id))
          .returning();
        return upd;
      }

      const [ins] = await tx
        .insert(users)
        .values({
          username,
          email,
          displayName,
          passwordHash,
          roleId: adminRole?.id ?? null,
          roleName: 'Admin',
          isActive: true,
          lastLoginDate: now,
          createdBy: username,
          modifiedBy: username,
        })
        .returning();
      return ins;
    });

    if (!createdOrUpdated) {
      res.status(403).json({
        error: 'Initial Admin password is already configured. Please sign in with your username and password.',
      });
      return;
    }

    await logAudit({
      entityType: 'Auth',
      entityId: createdOrUpdated.id,
      action: 'ADMIN_SETUP',
      actorEmail: createdOrUpdated.email,
      actorRole: 'Admin',
      details: `Configured initial internal Admin account (${username})`,
    });

    const permissions = await resolvePermissionsForRole('Admin');
    res.cookie(
      SESSION_COOKIE_NAME,
      createSessionCookieValue(createdOrUpdated.id),
      getSessionCookieOptions(req),
    );
    res.status(201).json({
      user: toSafeUser(createdOrUpdated, permissions),
    });
  } catch (error) {
    console.error('Error setting up initial admin:', error);
    res.status(500).json({ error: 'Failed to set up initial Admin account.' });
  }
});

// POST /api/auth/login (public internal username/email + password login; role resolved automatically from DB)
authRouter.post('/login', async (req, res) => {
  try {
    await ensureBootstrapped();
    const body = req.body || {};
    const identifier = String(body.username || body.identifier || body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const requestedRole = typeof body.role === 'string' ? body.role.trim() : 'Auto';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    if (requestedRole && requestedRole !== 'Auto') {
      const [validRole] = await db.select().from(roles).where(eq(roles.name, requestedRole));
      if (!validRole) {
        res.status(400).json({ error: 'Invalid role selected.' });
        return;
      }
    }

    const [existingUser] = await db
      .select()
      .from(users)
      .where(
        or(
          sql`LOWER(${users.username}) = LOWER(${identifier})`,
          sql`LOWER(${users.email}) = LOWER(${identifier})`,
        ),
      );

    const envAdmin = getEnvAdminConfig();
    const envTargetUsername = envAdmin.username || 'admin';
    const envTargetLocalPart = envTargetUsername.includes('@') ? envTargetUsername.split('@')[0] : envTargetUsername;
    const isEnvAdminTarget =
      envAdmin.configured &&
      (identifier === envTargetUsername ||
        identifier === envTargetLocalPart ||
        (existingUser?.roleName === 'Admin' &&
          (!envAdmin.username || existingUser.email.toLowerCase() === envAdmin.username)));

    let authenticatedUser = existingUser;

    if (isEnvAdminTarget) {
      if (!constantTimeEqual(password, envAdmin.password)) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      if (authenticatedUser && !authenticatedUser.isActive) {
        res.status(403).json({ error: 'Your user account is inactive. Contact an Administrator.' });
        return;
      }
      if (!authenticatedUser) {
        const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'Admin'));
        const cleanUsername = envTargetLocalPart.replace(/[^a-z0-9._-]/g, '') || 'admin';
        const emailValue = envTargetUsername.includes('@')
          ? envTargetUsername
          : `${cleanUsername}@packyatra.internal`;
        const [createdAdmin] = await db
          .insert(users)
          .values({
            username: cleanUsername,
            email: emailValue,
            displayName: cleanUsername === 'admin' ? 'Administrator' : cleanUsername,
            roleId: adminRole?.id ?? null,
            roleName: 'Admin',
            isActive: true,
            lastLoginDate: new Date(),
            createdBy: cleanUsername,
            modifiedBy: cleanUsername,
          })
          .returning();
        authenticatedUser = createdAdmin;
      }
    } else {
      if (!authenticatedUser || !authenticatedUser.passwordHash || !verifyPassword(password, authenticatedUser.passwordHash)) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      if (!authenticatedUser.isActive) {
        res.status(403).json({ error: 'Your user account is inactive. Contact an Administrator.' });
        return;
      }
    }

    const user = authenticatedUser;

    if (requestedRole && requestedRole !== 'Auto' && user.roleName !== requestedRole) {
      res.status(403).json({
        error: `Role mismatch: Your account is assigned the ${user.roleName} role, not ${requestedRole}.`,
      });
      return;
    }

    const now = new Date();
    const [updated] = await db
      .update(users)
      .set({
        lastLoginDate: now,
        modifiedDate: now,
      })
      .where(eq(users.id, user.id))
      .returning();

    const roleName = (updated.roleName as RoleName) || 'Viewer';
    const permissions = await resolvePermissionsForRole(roleName);

    await logAudit({
      entityType: 'Auth',
      entityId: updated.id,
      action: 'LOGIN',
      actorEmail: updated.email,
      actorRole: roleName,
      details: `Signed in as ${updated.username || updated.email} (${roleName})`,
    });

    res.cookie(
      SESSION_COOKIE_NAME,
      createSessionCookieValue(updated.id),
      getSessionCookieOptions(req),
    );
    res.json({
      user: toSafeUser(updated, permissions),
    });
  } catch (error) {
    console.error('Error during login:', error);
    res.status(500).json({ error: 'Authentication service error.' });
  }
});

// POST /api/auth/logout (clear session cookie)
authRouter.post('/logout', (req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions(req));
  res.json({ message: 'Signed out successfully.' });
});

// GET /api/auth/me (authenticated)
authRouter.get('/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.appUser });
});

// POST /api/auth/change-password (authenticated)
authRouter.post('/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = String(body.newPassword || '');

    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      return;
    }

    const [dbUser] = await db.select().from(users).where(eq(users.id, req.appUser!.id));
    if (!dbUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (dbUser.passwordHash && !verifyPassword(currentPassword, dbUser.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const passwordHash = hashPassword(newPassword);
    await db
      .update(users)
      .set({
        passwordHash,
        modifiedDate: new Date(),
        modifiedBy: dbUser.email,
      })
      .where(eq(users.id, dbUser.id));

    await logAudit({
      entityType: 'Auth',
      entityId: dbUser.id,
      action: 'CHANGE_PASSWORD',
      actorEmail: dbUser.email,
      actorRole: dbUser.roleName,
      details: `Updated login password for ${dbUser.email}`,
    });

    res.json({ message: 'Password updated successfully.' });
  } catch (error) {
    console.error('Error changing password:', error);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});
