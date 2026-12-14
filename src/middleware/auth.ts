import type { Request, Response, NextFunction } from 'express';
import { count, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { roles, users } from '../db/schema.ts';
import { ensureBootstrapped } from '../db/seedAndBootstrap.ts';

export type RoleName = 'Admin' | 'Accountant' | 'Operations' | 'Viewer';

export interface AppUserContext {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  roleName: RoleName;
  isActive: boolean;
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
    const decoded = await adminAuth.verifyIdToken(token);
    await ensureBootstrapped();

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
          createdBy: email,
          modifiedBy: email,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: {
            uid,
            displayName,
            modifiedDate: new Date(),
            modifiedBy: email,
          },
        })
        .returning();
      existing = inserted;
    }

    req.firebaseUid = uid;
    req.appUser = {
      id: existing.id,
      uid: existing.uid ?? uid,
      email: existing.email,
      displayName: existing.displayName,
      roleName: (existing.roleName as RoleName) || 'Viewer',
      isActive: existing.isActive,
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
