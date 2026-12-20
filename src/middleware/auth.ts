import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { roles, users } from '../db/schema.ts';
import { ensureBootstrapped } from '../db/seedAndBootstrap.ts';
import {
  SESSION_COOKIE_NAME,
  verifySessionCookieValue,
  type RolePermissions,
} from '../services/passwordAuth.ts';

export type RoleName = string;
export type { RolePermissions };

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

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
  appUser?: AppUserContext;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await ensureBootstrapped();

    const cookies = parseCookies(req.headers.cookie);
    const session = verifySessionCookieValue(cookies[SESSION_COOKIE_NAME]);
    if (!session) {
      res.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }

    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, session.userId));

    if (!dbUser) {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }

    if (!dbUser.isActive) {
      res.status(403).json({ error: 'Your user account is inactive. Contact an Administrator.' });
      return;
    }

    const roleName = (dbUser.roleName as RoleName) || 'Viewer';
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
  } catch (error) {
    console.error('Session authentication error:', error);
    res.status(500).json({ error: 'Authentication service error.' });
  }
};

export const requireRole = (...allowedRoles: RoleName[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const user = req.appUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.roleName === 'Admin' || allowedRoles.includes(user.roleName)) {
      next();
      return;
    }
    res.status(403).json({ error: `Role ${user.roleName} is not authorized for this action.` });
  };
};

export const requirePermission = (...allowedAny: Array<keyof RolePermissions>) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const user = req.appUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (
      user.roleName === 'Admin' ||
      allowedAny.some((permKey) => Boolean(user.permissions[permKey]))
    ) {
      next();
      return;
    }
    res.status(403).json({ error: 'Your role does not have permission to perform this action.' });
  };
};
