import { Router } from 'express';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { applicationSettings, auditLogs, roles, users } from '../db/schema.ts';
import { getCalculationSettingsFromDb, logAudit } from '../db/seedAndBootstrap.ts';
import {
  requirePermission,
  resolvePermissionsForRole,
  type AuthRequest,
  type RoleName,
} from '../middleware/auth.ts';
import { hashPassword } from '../services/passwordAuth.ts';
import { toSafeUser } from './authRouter.ts';
import {
  calculateBookingFinancials,
  type ShiftingType,
} from '../services/calculationService.ts';

export const adminRouter = Router();

// POST /api/calculations/preview - Backend-authoritative financial preview
adminRouter.post('/calculations/preview', async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const totalAmount = Number(body.totalAmount);
    const gstPercentage = Number(body.gstPercentage);
    const shiftingType = String(body.shiftingType || 'Local') as ShiftingType;
    const shiftingDate = typeof body.shiftingDate === 'string' ? body.shiftingDate : undefined;

    const settings = await getCalculationSettingsFromDb();
    const result = calculateBookingFinancials(
      { totalAmount, gstPercentage, shiftingType, shiftingDate },
      settings,
    );
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Invalid calculation inputs.' });
  }
});

// GET /api/calculations/settings
adminRouter.get('/calculations/settings', async (_req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(applicationSettings).orderBy(asc(applicationSettings.id));
    const structured = await getCalculationSettingsFromDb();
    res.json({ settings: rows, structured });
  } catch (error) {
    console.error('Error fetching settings:', error);
    res.status(500).json({ error: 'Failed to fetch application settings.' });
  }
});

// PUT /api/calculations/settings (Admin / Settings permission)
adminRouter.put(
  '/calculations/settings',
  requirePermission('canManageSettingsAndUsers'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body || {};
      const updates: Array<{ key: string; value: string }> = [
        { key: 'COMPANY_NAME', value: String(body.companyName || 'Packyatra Relocation Private Limited').trim() },
        { key: 'LOCAL_VENDOR_SHARE_PCT', value: String(Number(body.localVendorSharePct ?? 85)) },
        { key: 'LOCAL_TDS_PCT', value: String(Number(body.localTdsPct ?? 1)) },
        { key: 'LOCAL_PACKYATRA_PCT', value: String(Number(body.localPackyatraPct ?? 15)) },
        { key: 'LINE_VENDOR_SHARE_PCT', value: String(Number(body.lineVendorSharePct ?? 80)) },
        { key: 'LINE_TDS_PCT', value: String(Number(body.lineTdsPct ?? 1)) },
        { key: 'LINE_PACKYATRA_PCT', value: String(Number(body.linePackyatraPct ?? 20)) },
        { key: 'GST_RATES', value: String(body.gstRates || '0,5,10,18') },
      ];

      for (const u of updates) {
        if (u.key !== 'COMPANY_NAME' && u.key !== 'GST_RATES') {
          const num = Number(u.value);
          if (!Number.isFinite(num) || num < 0 || num > 100) {
            res.status(400).json({ error: `Invalid percentage value for ${u.key}.` });
            return;
          }
        }
      }

      const actor = req.appUser!.email;
      for (const u of updates) {
        await db
          .update(applicationSettings)
          .set({
            settingValue: u.value,
            modifiedDate: new Date(),
            modifiedBy: actor,
          })
          .where(eq(applicationSettings.settingKey, u.key));
      }

      await logAudit({
        entityType: 'ApplicationSettings',
        entityId: 'GLOBAL',
        action: 'UPDATE',
        actorEmail: actor,
        actorRole: req.appUser!.roleName,
        details: 'Updated configurable calculation percentages and GST rates',
      });

      const structured = await getCalculationSettingsFromDb();
      const rows = await db.select().from(applicationSettings).orderBy(asc(applicationSettings.id));
      res.json({ settings: rows, structured });
    } catch (error) {
      console.error('Error updating settings:', error);
      res.status(500).json({ error: 'Failed to update application settings.' });
    }
  },
);

// ==================== ROLE MANAGEMENT (RBAC) ====================

adminRouter.get(
  '/roles',
  requirePermission('canManageSettingsAndUsers'),
  async (_req: AuthRequest, res) => {
    try {
      const allRoles = await db.select().from(roles).orderBy(asc(roles.id));
      const allUsers = await db.select({ roleName: users.roleName }).from(users);
      const counts = new Map<string, number>();
      for (const u of allUsers) {
        counts.set(u.roleName, (counts.get(u.roleName) || 0) + 1);
      }
      res.json({
        roles: allRoles.map((r) => ({
          ...r,
          userCount: counts.get(r.name) || 0,
        })),
      });
    } catch (error) {
      console.error('Error listing roles:', error);
      res.status(500).json({ error: 'Failed to load roles.' });
    }
  },
);

adminRouter.post(
  '/roles',
  requirePermission('canManageSettingsAndUsers'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body || {};
      const name = String(body.name || '').trim();
      const description = String(body.description || '').trim();

      if (!name || name.length < 2 || name.length > 50) {
        res.status(400).json({ error: 'Role name must be between 2 and 50 characters.' });
        return;
      }
      if (name.toLowerCase() === 'auto') {
        res.status(400).json({ error: '"Auto" is a reserved login option and cannot be used as a role name.' });
        return;
      }
      if (!/^[A-Za-z0-9 _-]+$/.test(name)) {
        res.status(400).json({ error: 'Role name may only contain letters, numbers, spaces, hyphens, and underscores.' });
        return;
      }
      if (!description) {
        res.status(400).json({ error: 'Role description is required.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(roles)
        .where(sql`LOWER(${roles.name}) = LOWER(${name})`);
      if (existing) {
        res.status(409).json({ error: `Role "${existing.name}" already exists.` });
        return;
      }

      const [created] = await db
        .insert(roles)
        .values({
          name,
          description,
          isSystem: false,
          canEditBookings: Boolean(body.canEditBookings),
          canDeleteBookings: Boolean(body.canDeleteBookings),
          canManagePayments: Boolean(body.canManagePayments),
          canManageTax: Boolean(body.canManageTax),
          canManageSettingsAndUsers: Boolean(body.canManageSettingsAndUsers),
        })
        .returning();

      await logAudit({
        entityType: 'Role',
        entityId: created.id,
        action: 'CREATE',
        actorEmail: req.appUser!.email,
        actorRole: req.appUser!.roleName,
        details: `Created custom role "${created.name}"`,
      });

      res.status(201).json({ role: { ...created, userCount: 0 } });
    } catch (error) {
      console.error('Error creating role:', error);
      res.status(500).json({ error: 'Failed to create role.' });
    }
  },
);

adminRouter.put(
  '/roles/:id',
  requirePermission('canManageSettingsAndUsers'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid role ID.' });
        return;
      }

      const [existing] = await db.select().from(roles).where(eq(roles.id, id));
      if (!existing) {
        res.status(404).json({ error: 'Role not found.' });
        return;
      }

      const body = req.body || {};
      const nextName = existing.isSystem
        ? existing.name
        : String(body.name ?? existing.name).trim();
      const description = String(body.description ?? existing.description).trim();

      if (!nextName || nextName.length < 2 || nextName.length > 50) {
        res.status(400).json({ error: 'Role name must be between 2 and 50 characters.' });
        return;
      }
      if (!existing.isSystem && nextName.toLowerCase() === 'auto') {
        res.status(400).json({ error: '"Auto" is a reserved login option.' });
        return;
      }
      if (!existing.isSystem && !/^[A-Za-z0-9 _-]+$/.test(nextName)) {
        res.status(400).json({ error: 'Role name may only contain letters, numbers, spaces, hyphens, and underscores.' });
        return;
      }
      if (!description) {
        res.status(400).json({ error: 'Role description is required.' });
        return;
      }

      if (!existing.isSystem && nextName.toLowerCase() !== existing.name.toLowerCase()) {
        const [dup] = await db
          .select()
          .from(roles)
          .where(sql`LOWER(${roles.name}) = LOWER(${nextName})`);
        if (dup) {
          res.status(409).json({ error: `Role "${dup.name}" already exists.` });
          return;
        }
      }

      // Protect core Admin access so Administrators cannot lock themselves out
      const isSystemAdmin = existing.isSystem && existing.name === 'Admin';
      const canEditBookings = isSystemAdmin
        ? true
        : body.canEditBookings !== undefined
          ? Boolean(body.canEditBookings)
          : existing.canEditBookings;
      const canDeleteBookings = isSystemAdmin
        ? true
        : body.canDeleteBookings !== undefined
          ? Boolean(body.canDeleteBookings)
          : existing.canDeleteBookings;
      const canManagePayments = isSystemAdmin
        ? true
        : body.canManagePayments !== undefined
          ? Boolean(body.canManagePayments)
          : existing.canManagePayments;
      const canManageTax = isSystemAdmin
        ? true
        : body.canManageTax !== undefined
          ? Boolean(body.canManageTax)
          : existing.canManageTax;
      const canManageSettingsAndUsers = isSystemAdmin
        ? true
        : body.canManageSettingsAndUsers !== undefined
          ? Boolean(body.canManageSettingsAndUsers)
          : existing.canManageSettingsAndUsers;

      const updated = await db.transaction(async (tx) => {
        const [updRole] = await tx
          .update(roles)
          .set({
            name: nextName,
            description,
            canEditBookings,
            canDeleteBookings,
            canManagePayments,
            canManageTax,
            canManageSettingsAndUsers,
          })
          .where(eq(roles.id, id))
          .returning();

        if (!existing.isSystem && nextName !== existing.name) {
          await tx
            .update(users)
            .set({ roleName: nextName, modifiedDate: new Date(), modifiedBy: req.appUser!.email })
            .where(eq(users.roleId, id));
        }

        return updRole;
      });

      await logAudit({
        entityType: 'Role',
        entityId: id,
        action: 'UPDATE',
        actorEmail: req.appUser!.email,
        actorRole: req.appUser!.roleName,
        details: `Updated role "${updated.name}" permissions`,
      });

      const assignedUsers = await db.select({ id: users.id }).from(users).where(eq(users.roleName, updated.name));
      res.json({ role: { ...updated, userCount: assignedUsers.length } });
    } catch (error) {
      console.error('Error updating role:', error);
      res.status(500).json({ error: 'Failed to update role.' });
    }
  },
);

adminRouter.delete(
  '/roles/:id',
  requirePermission('canManageSettingsAndUsers'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid role ID.' });
        return;
      }

      const [existing] = await db.select().from(roles).where(eq(roles.id, id));
      if (!existing) {
        res.status(404).json({ error: 'Role not found.' });
        return;
      }
      if (existing.isSystem) {
        res.status(400).json({ error: `Built-in system role "${existing.name}" cannot be deleted.` });
        return;
      }

      const assignedUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.roleName, existing.name));
      if (assignedUsers.length > 0) {
        res.status(409).json({
          error: `Cannot delete role "${existing.name}" because ${assignedUsers.length} user(s) are assigned to it. Reassign those users first.`,
        });
        return;
      }

      await db.delete(roles).where(eq(roles.id, id));

      await logAudit({
        entityType: 'Role',
        entityId: id,
        action: 'DELETE',
        actorEmail: req.appUser!.email,
        actorRole: req.appUser!.roleName,
        details: `Deleted custom role "${existing.name}"`,
      });

      res.json({ message: `Role "${existing.name}" deleted.`, id });
    } catch (error) {
      console.error('Error deleting role:', error);
      res.status(500).json({ error: 'Failed to delete role.' });
    }
  },
);

// ==================== USER MANAGEMENT (RBAC) ====================

adminRouter.get(
  '/users',
  requirePermission('canManageSettingsAndUsers'),
  async (_req: AuthRequest, res) => {
    try {
      const allUsers = await db.select().from(users).orderBy(asc(users.id));
      const allRoles = await db.select().from(roles).orderBy(asc(roles.id));
      const rolePermMap = new Map(
        allRoles.map((r) => [
          r.name,
          {
            canEditBookings: Boolean(r.canEditBookings),
            canDeleteBookings: Boolean(r.canDeleteBookings),
            canManagePayments: Boolean(r.canManagePayments),
            canManageTax: Boolean(r.canManageTax),
            canManageSettingsAndUsers: Boolean(r.canManageSettingsAndUsers),
          },
        ]),
      );
      const counts = new Map<string, number>();
      for (const u of allUsers) {
        counts.set(u.roleName, (counts.get(u.roleName) || 0) + 1);
      }

      res.json({
        users: allUsers.map((u: any) => toSafeUser(u, rolePermMap.get(u.roleName) as any)),
        roles: allRoles.map((r) => ({ ...r, userCount: counts.get(r.name) || 0 })),
      });
    } catch (error) {
      console.error('Error listing users:', error);
      res.status(500).json({ error: 'Failed to load users.' });
    }
  },
);

adminRouter.post(
  '/users',
  requirePermission('canManageSettingsAndUsers'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body || {};
      const rawUsername = String(body.username || '').trim().toLowerCase();
      const rawEmail = String(body.email || '').trim().toLowerCase();
      const username = rawUsername || (rawEmail.includes('@') ? rawEmail.split('@')[0].replace(/[^a-z0-9._-]/g, '') : '');
      const email = rawEmail && rawEmail.includes('@') ? rawEmail : `${username}@packyatra.internal`;
      const displayName = String(body.displayName || '').trim() || username;
      const requestedRole = String(body.roleName || 'Viewer').trim();
      const rawPassword = typeof body.password === 'string' ? body.password : '';

      if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
        res.status(400).json({
          error: 'Username must be at least 3 characters (letters, numbers, dot, underscore, or hyphen).',
        });
        return;
      }

      const [roleRow] = await db.select().from(roles).where(eq(roles.name, requestedRole));
      if (!roleRow) {
        res.status(400).json({ error: `Role "${requestedRole}" does not exist. Create the role first.` });
        return;
      }

      if (!rawPassword || rawPassword.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        return;
      }

      const [existingUsername] = await db
        .select()
        .from(users)
        .where(sql`LOWER(${users.username}) = LOWER(${username})`);
      if (existingUsername) {
        res.status(409).json({ error: `Username "${username}" is already taken.` });
        return;
      }

      const [existingEmail] = await db
        .select()
        .from(users)
        .where(sql`LOWER(${users.email}) = LOWER(${email})`);
      if (existingEmail) {
        res.status(409).json({ error: `User with email ${email} already exists.` });
        return;
      }

      const actor = req.appUser!.email;
      const passwordHash = hashPassword(rawPassword);
      const roleName = roleRow.name as RoleName;

      const [created] = await db
        .insert(users)
        .values({
          username,
          email,
          displayName,
          passwordHash,
          roleId: roleRow.id,
          roleName,
          isActive: true,
          createdBy: actor,
          modifiedBy: actor,
        })
        .returning();

      await logAudit({
        entityType: 'User',
        entityId: created.id,
        action: 'CREATE',
        actorEmail: actor,
        actorRole: req.appUser!.roleName,
        details: `Created internal user "${username}" with role ${roleName}`,
      });

      const permissions = await resolvePermissionsForRole(roleName);
      res.status(201).json({ user: toSafeUser(created, permissions) });
    } catch (error) {
      console.error('Error creating user:', error);
      res.status(500).json({ error: 'Failed to add user.' });
    }
  },
);

adminRouter.put(
  '/users/:id',
  requirePermission('canManageSettingsAndUsers'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }

      const [existing] = await db.select().from(users).where(eq(users.id, id));
      if (!existing) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const body = req.body || {};
      const nextUsername =
        typeof body.username === 'string' && body.username.trim()
          ? body.username.trim().toLowerCase()
          : existing.username || existing.email.split('@')[0];

      if (!nextUsername || nextUsername.length < 3 || !/^[a-z0-9._-]+$/.test(nextUsername)) {
        res.status(400).json({
          error: 'Username must be at least 3 characters (letters, numbers, dot, underscore, or hyphen).',
        });
        return;
      }

      if (nextUsername.toLowerCase() !== (existing.username || '').toLowerCase()) {
        const [dupUser] = await db
          .select()
          .from(users)
          .where(sql`LOWER(${users.username}) = LOWER(${nextUsername})`);
        if (dupUser && dupUser.id !== id) {
          res.status(409).json({ error: `Username "${nextUsername}" is already taken.` });
          return;
        }
      }

      const requestedRole = String(body.roleName ?? existing.roleName).trim();
      const [roleRow] = await db.select().from(roles).where(eq(roles.name, requestedRole));
      if (!roleRow) {
        res.status(400).json({ error: `Invalid role "${requestedRole}".` });
        return;
      }

      const roleName = roleRow.name as RoleName;
      const isActive = body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive;
      const displayName = String(body.displayName ?? existing.displayName).trim();
      const rawPassword = typeof body.password === 'string' ? body.password : '';

      if (rawPassword && rawPassword.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        return;
      }

      if (existing.id === req.appUser!.id && (!isActive || !roleRow.canManageSettingsAndUsers)) {
        res.status(400).json({
          error: 'You cannot deactivate your account or assign a role without User Management access to yourself.',
        });
        return;
      }

      const actor = req.appUser!.email;
      const passwordHash = rawPassword ? hashPassword(rawPassword) : existing.passwordHash;

      const [updated] = await db
        .update(users)
        .set({
          username: nextUsername,
          displayName,
          passwordHash,
          roleId: roleRow.id,
          roleName,
          isActive,
          modifiedDate: new Date(),
          modifiedBy: actor,
        })
        .where(eq(users.id, id))
        .returning();

      await logAudit({
        entityType: 'User',
        entityId: id,
        action: 'UPDATE',
        actorEmail: actor,
        actorRole: req.appUser!.roleName,
        details: `Updated user ${nextUsername} -> Role: ${roleName}, Active: ${isActive}${rawPassword ? ' (password updated)' : ''}`,
      });

      const permissions = await resolvePermissionsForRole(roleName);
      res.json({ user: toSafeUser(updated, permissions) });
    } catch (error) {
      console.error('Error updating user:', error);
      res.status(500).json({ error: 'Failed to update user.' });
    }
  },
);

adminRouter.get(
  '/audit-logs',
  requirePermission('canManageSettingsAndUsers', 'canManageTax', 'canManagePayments'),
  async (_req: AuthRequest, res) => {
    try {
      const logs = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdDate))
        .limit(100);
      res.json({ items: logs });
    } catch (error) {
      console.error('Error fetching audit logs:', error);
      res.status(500).json({ error: 'Failed to load audit logs.' });
    }
  },
);
