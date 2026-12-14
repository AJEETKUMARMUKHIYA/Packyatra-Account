import { Router } from 'express';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { applicationSettings, auditLogs, roles, users } from '../db/schema.ts';
import { getCalculationSettingsFromDb, logAudit } from '../db/seedAndBootstrap.ts';
import { requireRole, type AuthRequest, type RoleName } from '../middleware/auth.ts';
import {
  calculateBookingFinancials,
  type ShiftingType,
} from '../services/calculationService.ts';

export const adminRouter = Router();

// GET /api/auth/me
adminRouter.get('/auth/me', (req: AuthRequest, res) => {
  res.json({ user: req.appUser });
});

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

// PUT /api/calculations/settings (Admin only)
adminRouter.put('/calculations/settings', requireRole('Admin'), async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const updates: Array<{ key: string; value: string }> = [
      { key: 'COMPANY_NAME', value: String(body.companyName || 'Packyatra Relocation Private Limited').trim() },
      { key: 'TOKEN_PERCENTAGE', value: String(Number(body.tokenPercentage ?? 10)) },
      { key: 'LOCAL_VENDOR_SHARE_PCT', value: String(Number(body.localVendorSharePct ?? 85)) },
      { key: 'LOCAL_TDS_PCT', value: String(Number(body.localTdsPct ?? 1)) },
      { key: 'LOCAL_PACKYATRA_PCT', value: String(Number(body.localPackyatraPct ?? 15)) },
      { key: 'LINE_VENDOR_SHARE_PCT', value: String(Number(body.lineVendorSharePct ?? 80)) },
      { key: 'LINE_TDS_PCT', value: String(Number(body.lineTdsPct ?? 1)) },
      { key: 'LINE_PACKYATRA_PCT', value: String(Number(body.linePackyatraPct ?? 20)) },
      { key: 'GST_RATES', value: String(body.gstRates || '0,10,18') },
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
});

// ==================== USER MANAGEMENT (RBAC) ====================

adminRouter.get('/users', requireRole('Admin'), async (_req: AuthRequest, res) => {
  try {
    const allUsers = await db.select().from(users).orderBy(asc(users.id));
    const allRoles = await db.select().from(roles).orderBy(asc(roles.id));
    res.json({ users: allUsers, roles: allRoles });
  } catch (error) {
    console.error('Error listing users:', error);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

adminRouter.post('/users', requireRole('Admin'), async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const email = String(body.email || '').trim().toLowerCase();
    const displayName = String(body.displayName || '').trim() || email.split('@')[0];
    const roleName = String(body.roleName || 'Viewer') as RoleName;

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (!['Admin', 'Accountant', 'Operations', 'Viewer'].includes(roleName)) {
      res.status(400).json({ error: 'Role must be Admin, Accountant, Operations, or Viewer.' });
      return;
    }

    const [existing] = await db.select().from(users).where(eq(users.email, email));
    if (existing) {
      res.status(409).json({ error: `User with email ${email} already exists.` });
      return;
    }

    const [roleRow] = await db.select().from(roles).where(eq(roles.name, roleName));
    const actor = req.appUser!.email;

    const [created] = await db
      .insert(users)
      .values({
        email,
        displayName,
        roleId: roleRow?.id ?? null,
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
      details: `Provisioned user ${email} with role ${roleName}`,
    });

    res.status(201).json({ user: created });
  } catch (error) {
    console.error('Error creating user:', error);
    res.status(500).json({ error: 'Failed to add user.' });
  }
});

adminRouter.put('/users/:id', requireRole('Admin'), async (req: AuthRequest, res) => {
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
    const roleName = (body.roleName ?? existing.roleName) as RoleName;
    if (!['Admin', 'Accountant', 'Operations', 'Viewer'].includes(roleName)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }

    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive;
    const displayName = String(body.displayName ?? existing.displayName).trim();

    if (existing.id === req.appUser!.id && (!isActive || roleName !== 'Admin')) {
      res.status(400).json({ error: 'You cannot deactivate or demote your own active Admin account.' });
      return;
    }

    const [roleRow] = await db.select().from(roles).where(eq(roles.name, roleName));
    const actor = req.appUser!.email;

    const [updated] = await db
      .update(users)
      .set({
        displayName,
        roleId: roleRow?.id ?? existing.roleId,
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
      details: `Updated user ${existing.email} -> Role: ${roleName}, Active: ${isActive}`,
    });

    res.json({ user: updated });
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

adminRouter.get('/audit-logs', requireRole('Admin', 'Accountant'), async (_req: AuthRequest, res) => {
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
});
