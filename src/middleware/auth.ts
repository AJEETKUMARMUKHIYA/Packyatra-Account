import type { Request, Response, NextFunction } from 'express';
import { count, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { roles, users } from '../db/schema.ts';
import { ensureBootstrapped } from '../db/seedAndBootstrap.ts';
import { verifySessionToken, type RolePermissions } from '../services/passwordAuth.ts';

export type RoleName = string;
export type { RolePermissions };

export function defaultPermissionsForRole(roleName: string): RolePermissions {
  switch (roleName) {
    case 'Admin':
      return {
        canEditBookings: true,
        canDeleteBookings: true,
        canManagePayments: true,
        canManageTax: true,
        canManageSettingsAndUsers: true,
      };
    case 'Accountant':
      return {
        canEditBookings: false,
        canDeleteBookings: false,
        canManagePayments: true,
        canManageTax: true,
        canManageSettingsAndUsers: false,
      };
    case 'Operations':
      return {
        canEditBookings: true,
        canDeleteBookings: false,
        canManagePayments: false,
        canManageTax: false,
        canManageSettingsAndUsers: false,
      };
    default:
      return {
        canEditBookings: false,
        canDeleteBookings: false,
        canManagePayments: false,
        canManageTax: false,
        canManageSettingsAndUsers: false,
      };
  }
}

export async function resolvePermissionsForRole(roleName: string): Promise<RolePermissions> {
  const [roleRow] = await db.select().from(roles).where(eq(roles.name, roleName));
  if (roleRow) {
    return {
      canEditBookings: Boolean(roleRow.canEditBookings),
      canDeleteBookings: Boolean(roleRow.canDeleteBookings),
      canManagePayments: Boolean(roleRow.canManagePayments),
      canManageTax: Boolean(roleRow.canManageTax),
      canManageSettingsAndUsers: Boolean(roleRow.canManageSettingsAndUsers),
    };
  }
  return defaultPermissionsForRole(roleName);
}

export interface AppUserContext {
  id: number;
  uid: string | null;
  username: string;
  email: string;
  displayName: string;
  roleName: RoleName;
  permissions: RolePermissions;
  isActive: boolean;
  hasPassword: boolean;
  lastLoginDate: Date | null;
}

export interface AuthRequest extends Request {
  firebaseUid?: string;
  appUser?: AppUserContext;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
    return;
  }

  try {
    await ensureBootstrapped();

    // 1. Check PackYatra Role-Based JWT Session Token first
    const customSession = verifySessionToken(token);
    if (customSession) {
      const userId = Number(customSession.sub);
      if (!Number.isInteger(userId) || userId <= 0) {
        res.status(401).json({ error: 'Unauthorized: Invalid session subject' });
        return;
      }

      const [dbUser] = await db.select().from(users).where(eq(users.id, userId));
      if (!dbUser) {
        res.status(401).json({ error: 'Unauthorized: User account no longer exists' });
        return;
      }
      if (!dbUser.isActive) {
        res.status(403).json({ error: 'Your user account is inactive. Contact an Administrator.' });
        return;
      }

      const roleName = dbUser.roleName || 'Viewer';
      const permissions = await resolvePermissionsForRole(roleName);

      req.appUser = {
        id: dbUser.id,
        uid: dbUser.uid ?? null,
        username: dbUser.username || dbUser.email.split('@')[0],
        email: dbUser.email,
        displayName: dbUser.displayName,
        roleName,
        permissions,
        isActive: dbUser.isActive,
        hasPassword: Boolean(dbUser.passwordHash),
        lastLoginDate: dbUser.lastLoginDate ?? null,
      };
      next();
      return;
    }

    // 2. Fallback to Firebase Auth ID Token (Google Sign-In)
    const decoded = await adminAuth.verifyIdToken(token);
    const uid = decoded.uid;
    const email = (decoded.email ?? '').toLowerCase();
    const displayName = decoded.name || email.split('@')[0] || 'PackYatra User';

    if (!email) {
      res.status(401).json({ error: 'Authenticated account must include a verified email address.' });
      return;
    }

    // Check by UID first, then by pre-registered email
    let [existing] = await db.select().from(users).where(eq(users.uid, uid));
    if (!existing) {
      [existing] = await db.select().from(users).where(eq(users.email, email));
    }

    if (existing) {
      if (!existing.isActive) {
        res.status(403).json({ error: 'Your user account is inactive. Contact an Administrator.' });
        return;
      }
      if (!existing.uid || existing.uid !== uid) {
        const [updated] = await db
          .update(users)
          .set({
            uid,
            displayName: existing.displayName || displayName,
            lastLoginDate: new Date(),
            modifiedDate: new Date(),
            modifiedBy: email,
          })
          .where(eq(users.id, existing.id))
          .returning();
        existing = updated;
      }
    } else {
      // First user in the workspace gets Admin role automatically; subsequent sign-ins default to Viewer until promoted by Admin
      const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
      const assignedRole: RoleName = Number(totalUsers) === 0 ? 'Admin' : 'Viewer';
      const [roleRow] = await db.select().from(roles).where(eq(roles.name, assignedRole));

      const [inserted] = await db
        .insert(users)
        .values({
          uid,
          email,
          displayName,
          roleId: roleRow?.id ?? null,
          roleName: assignedRole,
          isActive: true,
          lastLoginDate: new Date(),
          createdBy: email,
          modifiedBy: email,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: {
            uid,
            displayName,
            lastLoginDate: new Date(),
            modifiedDate: new Date(),
            modifiedBy: email,
          },
        })
        .returning();
      existing = inserted;
    }

    const roleName = existing.roleName || 'Viewer';
    const permissions = await resolvePermissionsForRole(roleName);

    req.firebaseUid = uid;
    req.appUser = {
      id: existing.id,
      uid: existing.uid ?? uid,
      username: existing.username || existing.email.split('@')[0],
      email: existing.email,
      displayName: existing.displayName,
      roleName,
      permissions,
      isActive: existing.isActive,
      hasPassword: Boolean(existing.passwordHash),
      lastLoginDate: existing.lastLoginDate ?? null,
    };
    next();
  } catch (error) {
    console.error('Authentication verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
  }
};

export const requireRole = (...allowedRoles: RoleName[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const user = req.appUser;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!allowedRoles.includes(user.roleName)) {
      res.status(403).json({
        error: `Forbidden: ${user.roleName} role does not have permission for this action. Required: ${allowedRoles.join(', ')}.`,
      });
      return;
    }
    next();
  };
};

export const requirePermission = (...allowedAny: Array<keyof RolePermissions>) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const user = req.appUser;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const granted = allowedAny.some((perm) => Boolean(user.permissions?.[perm]));
    if (!granted) {
      res.status(403).json({
        error: `Forbidden: Your assigned role (${user.roleName}) does not have permission for this action.`,
      });
      return;
    }
    next();
  };
};
