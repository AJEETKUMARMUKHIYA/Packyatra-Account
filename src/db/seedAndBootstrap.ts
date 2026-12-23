import { eq, isNull, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  applicationSettings,
  bookings,
  gstRates,
  roles,
  users,
} from './schema.ts';
import {
  DEFAULT_CALCULATION_SETTINGS,
  type CalculationSettings,
} from '../services/calculationService.ts';
import { hashPassword } from '../services/passwordAuth.ts';

let bootstrapPromise: Promise<void> | null = null;

export async function getCalculationSettingsFromDb(): Promise<CalculationSettings> {
  const rows = await db.select().from(applicationSettings);
  const map = new Map(rows.map((r) => [r.settingKey, r.settingValue]));

  const parseNum = (key: string, fallback: number) => {
    const raw = map.get(key);
    const num = raw !== undefined ? Number(raw) : NaN;
    return Number.isFinite(num) ? num : fallback;
  };

  const gstRaw = map.get('GST_RATES') as string | undefined;
  const allowedGstRates = gstRaw
    ? gstRaw
        .split(',')
        .map((v: any) => Number(v.trim()))
        .filter((v: any) => Number.isFinite(v) && v >= 0)
    : DEFAULT_CALCULATION_SETTINGS.allowedGstRates;

  return {
    localVendorSharePct: parseNum('LOCAL_VENDOR_SHARE_PCT', DEFAULT_CALCULATION_SETTINGS.localVendorSharePct),
    localTdsPct: parseNum('LOCAL_TDS_PCT', DEFAULT_CALCULATION_SETTINGS.localTdsPct),
    localPackyatraPct: parseNum('LOCAL_PACKYATRA_PCT', DEFAULT_CALCULATION_SETTINGS.localPackyatraPct),
    lineVendorSharePct: parseNum('LINE_VENDOR_SHARE_PCT', DEFAULT_CALCULATION_SETTINGS.lineVendorSharePct),
    lineTdsPct: parseNum('LINE_TDS_PCT', DEFAULT_CALCULATION_SETTINGS.lineTdsPct),
    linePackyatraPct: parseNum('LINE_PACKYATRA_PCT', DEFAULT_CALCULATION_SETTINGS.linePackyatraPct),
    allowedGstRates: allowedGstRates.length > 0 ? allowedGstRates : [0, 5, 10, 18],
  };
}

export async function ensureBootstrapped(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  return bootstrapPromise;
}

async function runBootstrap(): Promise<void> {
  // 1. Seed Roles & Permissions idempotently
  const defaultRoles = [
    {
      name: 'Admin',
      description: 'Full system access, user management, settings, bookings, payments, and reports',
      isSystem: true,
      canEditBookings: true,
      canDeleteBookings: true,
      canManagePayments: true,
      canManageTax: true,
      canManageSettingsAndUsers: true,
    },
    {
      name: 'Accountant',
      description: 'Financial records, GST, TDS, token & vendor payments, and reports',
      isSystem: true,
      canEditBookings: false,
      canDeleteBookings: false,
      canManagePayments: true,
      canManageTax: true,
      canManageSettingsAndUsers: false,
    },
    {
      name: 'Operations',
      description: 'Create and update bookings, view vendor details and MIS',
      isSystem: true,
      canEditBookings: true,
      canDeleteBookings: false,
      canManagePayments: false,
      canManageTax: false,
      canManageSettingsAndUsers: false,
    },
    {
      name: 'Viewer',
      description: 'Read-only access to dashboard, MIS, and reports',
      isSystem: true,
      canEditBookings: false,
      canDeleteBookings: false,
      canManagePayments: false,
      canManageTax: false,
      canManageSettingsAndUsers: false,
    },
  ];
  for (const r of defaultRoles) {
    await db
      .insert(roles)
      .values(r)
      .onConflictDoUpdate({
        target: roles.name,
        set: {
          isSystem: true,
          canEditBookings: r.canEditBookings,
          canDeleteBookings: r.canDeleteBookings,
          canManagePayments: r.canManagePayments,
          canManageTax: r.canManageTax,
          canManageSettingsAndUsers: r.canManageSettingsAndUsers,
        },
      });
  }

  // 1b. Backfill internal usernames for any pre-existing user rows
  const usersMissingUsername = await db.select().from(users).where(isNull(users.username));
  for (const u of usersMissingUsername) {
    const base = (u.email.split('@')[0] || `user${u.id}`)
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    const candidate = base.length >= 3 ? base : `user_${u.id}`;
    const [collision] = await db.select({ id: users.id }).from(users).where(eq(users.username, candidate));
    const finalUsername = collision ? `${candidate}_${u.id}` : candidate;
    await db.update(users).set({ username: finalUsername }).where(eq(users.id, u.id));
  }

  // 1c. Seed one starter account for each built-in role (Admin, Accountant, Operations, Viewer)
  const rawSeedPassword =
    typeof process.env.SEED_DEFAULT_PASSWORD === 'string' &&
    process.env.SEED_DEFAULT_PASSWORD.length >= 6
      ? process.env.SEED_DEFAULT_PASSWORD
      : null;

  const starterRoleAccounts = [
    { username: 'admin', email: 'admin@packyatra.internal', displayName: 'Workspace Admin', roleName: 'Admin' },
    { username: 'accountant', email: 'accountant@packyatra.internal', displayName: 'PackYatra Accountant', roleName: 'Accountant' },
    { username: 'operations', email: 'operations@packyatra.internal', displayName: 'PackYatra Operations', roleName: 'Operations' },
    { username: 'viewer', email: 'viewer@packyatra.internal', displayName: 'PackYatra Viewer', roleName: 'Viewer' },
  ];

  const allRolesRows = (await db.select().from(roles)) as any[];
  const roleByName = new Map(allRolesRows.map((r: any) => [r.name, r]));

  for (const acct of starterRoleAccounts) {
    const roleRow = roleByName.get(acct.roleName);
    if (!roleRow) continue;

    const [existingAcct] = await db
      .select()
      .from(users)
      .where(
        or(
          sql`LOWER(${users.username}) = LOWER(${acct.username})`,
          sql`LOWER(${users.email}) = LOWER(${acct.email})`,
        ),
      );

    if (!existingAcct) {
      await db.insert(users).values({
        username: acct.username,
        email: acct.email,
        displayName: acct.displayName,
        passwordHash: rawSeedPassword ? hashPassword(rawSeedPassword) : null,
        roleId: roleRow.id,
        roleName: roleRow.name,
        isActive: true,
        createdBy: 'seed',
        modifiedBy: 'seed',
      });
    } else if (rawSeedPassword && !existingAcct.passwordHash) {
      await db
        .update(users)
        .set({
          passwordHash: hashPassword(rawSeedPassword),
          modifiedDate: new Date(),
          modifiedBy: 'seed',
        })
        .where(eq(users.id, existingAcct.id));
    }
  }

  // 2. Seed GST Rates idempotently
  const defaultGst = [
    { percentage: '0.00', label: '0% Exempt / Non-GST', isActive: true },
    { percentage: '5.00', label: '5% Concessional Relocation GST', isActive: true },
    { percentage: '10.00', label: '10% Composite Shifting GST', isActive: true },
    { percentage: '18.00', label: '18% Standard Relocation GST', isActive: true },
  ];
  for (const g of defaultGst) {
    await db.insert(gstRates).values(g).onConflictDoNothing({ target: gstRates.percentage });
  }

  // 3. Seed Application Settings idempotently
  const defaultSettings = [
    { settingKey: 'COMPANY_NAME', settingValue: 'Packyatra Relocation Private Limited', description: 'Legal entity name printed on MIS reports and exports' },
    { settingKey: 'LOCAL_VENDOR_SHARE_PCT', settingValue: '85', description: 'Vendor share percentage for Local shifting' },
    { settingKey: 'LOCAL_TDS_PCT', settingValue: '1', description: 'TDS percentage deducted on Local vendor share' },
    { settingKey: 'LOCAL_PACKYATRA_PCT', settingValue: '15', description: 'PackYatra revenue share percentage for Local shifting' },
    { settingKey: 'LINE_VENDOR_SHARE_PCT', settingValue: '80', description: 'Vendor share percentage for Line shifting' },
    { settingKey: 'LINE_TDS_PCT', settingValue: '1', description: 'TDS percentage deducted on Line vendor share' },
    { settingKey: 'LINE_PACKYATRA_PCT', settingValue: '20', description: 'PackYatra revenue share percentage for Line shifting' },
    { settingKey: 'GST_RATES', settingValue: '0,5,10,18', description: 'Comma-separated active GST percentages' },
  ];
  for (const s of defaultSettings) {
    await db.insert(applicationSettings).values(s).onConflictDoNothing({ target: applicationSettings.settingKey });
  }
}

export async function logAudit(params: {
  entityType: string;
  entityId: string | number;
  action: string;
  actorEmail: string;
  actorRole: string;
  details: string;
}) {
  const { auditLogs } = await import('./schema.ts');
  await db.insert(auditLogs).values({
    entityType: params.entityType,
    entityId: String(params.entityId),
    action: params.action,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    details: params.details,
  });
}

export async function getNextSerialAndBookingNumber() {
  const rows = await db
    .select({ serialNo: bookings.serialNo })
    .from(bookings);
  const maxSerial = rows.reduce((max, r) => Math.max(max, Number(r.serialNo || 0)), 0);
  const nextSerial = maxSerial + 1;
  const year = new Date().getFullYear();
  let candidate = `PY-${year}-${String(nextSerial).padStart(4, '0')}`;
  // Ensure uniqueness even if manual numbers exist
  const existing = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(eq(bookings.bookingNumber, candidate));
  if (existing.length > 0) {
    candidate = `PY-${year}-${String(nextSerial).padStart(4, '0')}-${Date.now().toString().slice(-4)}`;
  }
  return { serialNo: nextSerial, bookingNumber: candidate };
}
