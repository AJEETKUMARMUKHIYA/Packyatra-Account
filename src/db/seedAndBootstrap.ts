import { count, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  applicationSettings,
  bookingFinancials,
  bookings,
  customers,
  gstRates,
  roles,
  tdsRecords,
  tokenPayments,
  users,
  vendorPayments,
  vendors,
} from './schema.ts';
import {
  calculateBookingFinancials,
  DEFAULT_CALCULATION_SETTINGS,
  type CalculationSettings,
  type ShiftingType,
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

  // 4. Seed initial vendors and sample operational bookings ONLY if database has 0 vendors
  const [{ totalVendors }] = await db.select({ totalVendors: count() }).from(vendors);
  if (Number(totalVendors) === 0) {
    const seedVendors = [
      {
        vendorName: 'Agarwal Express Fleet',
        contactPerson: 'Rajesh Agarwal',
        mobileNumber: '9811245780',
        emailAddress: 'dispatch@agarwalexpress.in',
        address: 'Plot 42, Transport Nagar, New Delhi 110042',
        gstNumber: '07AABCA4521K1Z5',
        panNumber: 'AABCA4521K',
        bankAccountDetails: 'HDFC Bank · A/C 50200041882910',
        ifscCode: 'HDFC0000240',
        vendorType: 'Both',
        status: 'Active',
      },
      {
        vendorName: 'Deccan Safe Movers',
        contactPerson: 'Suresh Reddy',
        mobileNumber: '9849012345',
        emailAddress: 'accounts@deccansafemovers.in',
        address: 'Survey 18, Bowenpally Logistics Hub, Hyderabad 500011',
        gstNumber: '36AABCD8912M1Z2',
        panNumber: 'AABCD8912M',
        bankAccountDetails: 'ICICI Bank · A/C 000805019283',
        ifscCode: 'ICIC0000008',
        vendorType: 'Line',
        status: 'Active',
      },
      {
        vendorName: 'Metro City Packers',
        contactPerson: 'Vikram Kulkarni',
        mobileNumber: '9820188412',
        emailAddress: 'vikram@metrocitypackers.in',
        address: 'Unit 9, Kalamboli Warehousing, Navi Mumbai 410218',
        gstNumber: '27AABCM7721Q1Z9',
        panNumber: 'AABCM7721Q',
        bankAccountDetails: 'SBI · A/C 38192044510',
        ifscCode: 'SBIN0004412',
        vendorType: 'Local',
        status: 'Active',
      },
      {
        vendorName: 'Southern Cargo Carriers',
        contactPerson: 'Karthik Nair',
        mobileNumber: '9845233901',
        emailAddress: 'billing@southerncargo.in',
        address: 'No 14, Peenya Industrial Area Phase II, Bengaluru 560058',
        gstNumber: '29AABCS3109P1Z1',
        panNumber: 'AABCS3109P',
        bankAccountDetails: 'Axis Bank · A/C 919020048172631',
        ifscCode: 'UTIB0000055',
        vendorType: 'Both',
        status: 'Active',
      },
    ];

    const insertedVendors = await db.insert(vendors).values(seedVendors).returning();
    const vendorMap = new Map(insertedVendors.map((v) => [v.vendorName, v]));
    const settings = await getCalculationSettingsFromDb();

    const today = new Date();
    const fmtDate = (offsetDays: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() + offsetDays);
      return d.toISOString().slice(0, 10);
    };

    const seedBookings = [
      {
        customerName: 'Ananya Sharma',
        shiftingDate: fmtDate(-14),
        shiftingFrom: 'Koramangala, Bengaluru',
        shiftingTo: 'Indiranagar, Bengaluru',
        gstPercentage: 18,
        shiftingType: 'Local' as ShiftingType,
        totalAmount: 18500,
        vendorName: 'Southern Cargo Carriers',
        remarks: '2BHK local household relocation with fragile packing',
        tokenReceived: 1850,
        vendorPaid: 15567.75,
      },
      {
        customerName: 'Rohan Malhotra',
        shiftingDate: fmtDate(-10),
        shiftingFrom: 'Gurugram, Haryana',
        shiftingTo: 'Powai, Mumbai',
        gstPercentage: 18,
        shiftingType: 'Line' as ShiftingType,
        totalAmount: 42000,
        vendorName: 'Agarwal Express Fleet',
        remarks: '3BHK intercity closed-container transit + car carrier',
        tokenReceived: 4200,
        vendorPaid: 20000,
      },
      {
        customerName: 'Priya Deshmukh',
        shiftingDate: fmtDate(-5),
        shiftingFrom: 'Baner, Pune',
        shiftingTo: 'Banjara Hills, Hyderabad',
        gstPercentage: 10,
        shiftingType: 'Line' as ShiftingType,
        totalAmount: 28000,
        vendorName: 'Deccan Safe Movers',
        remarks: '1BHK express line haul with insurance',
        tokenReceived: 1500,
        vendorPaid: 0,
      },
      {
        customerName: 'Siddharth Iyer',
        shiftingDate: fmtDate(-2),
        shiftingFrom: 'Bandra West, Mumbai',
        shiftingTo: 'Thane West, Mumbai',
        gstPercentage: 18,
        shiftingType: 'Local' as ShiftingType,
        totalAmount: 10000,
        vendorName: 'Metro City Packers',
        remarks: 'Standard 1RK local shifting benchmark entry',
        tokenReceived: 1000,
        vendorPaid: 8415,
      },
      {
        customerName: 'Meera Krishnan',
        shiftingDate: fmtDate(0),
        shiftingFrom: 'Whitefield, Bengaluru',
        shiftingTo: 'Adyar, Chennai',
        gstPercentage: 18,
        shiftingType: 'Line' as ShiftingType,
        totalAmount: 35000,
        vendorName: 'Southern Cargo Carriers',
        remarks: 'Corporate executive relocation, GST invoice required',
        tokenReceived: 0,
        vendorPaid: 0,
      },
      {
        customerName: 'Arvind Gupta',
        shiftingDate: fmtDate(-32),
        shiftingFrom: 'Dwarka, New Delhi',
        shiftingTo: 'Noida Sector 62',
        gstPercentage: 0,
        shiftingType: 'Local' as ShiftingType,
        totalAmount: 14000,
        vendorName: 'Agarwal Express Fleet',
        remarks: 'Exempt basic transport shifting',
        tokenReceived: 1400,
        vendorPaid: 11781,
      },
    ];

    for (let idx = 0; idx < seedBookings.length; idx++) {
      const item = seedBookings[idx];
      const vendor = vendorMap.get(item.vendorName) as any;
      if (!vendor) continue;

      const [cust] = (await db
        .insert(customers)
        .values({
          name: item.customerName,
          city: item.shiftingFrom.split(',').pop()?.trim() || '',
          createdBy: 'system',
          modifiedBy: 'system',
        })
        .returning()) as any[];

      const calc = calculateBookingFinancials(
        {
          totalAmount: item.totalAmount,
          gstPercentage: item.gstPercentage,
          shiftingType: item.shiftingType,
          shiftingDate: item.shiftingDate,
        },
        settings,
      );

      const serialNo = idx + 1;
      const bookingNumber = `PY-${new Date().getFullYear()}-${String(serialNo).padStart(4, '0')}`;

      const [createdBooking] = (await db
        .insert(bookings)
        .values({
          serialNo,
          bookingNumber,
          customerId: cust?.id,
          customerName: item.customerName,
          shiftingDate: item.shiftingDate,
          shiftingFrom: item.shiftingFrom,
          shiftingTo: item.shiftingTo,
          gstPercentage: calc.gstPercentage.toFixed(2),
          shiftingType: calc.shiftingType,
          totalAmount: calc.baseAmount.toFixed(2),
          gstAmount: calc.gstAmount.toFixed(2),
          totalWithGst: calc.totalWithGst.toFixed(2),
          vendorId: vendor?.id,
          vendorName: vendor?.vendorName,
          remarks: item.remarks,
          isDeleted: false,
          createdBy: 'system',
          modifiedBy: 'system',
        })
        .returning()) as any[];

      await db.insert(bookingFinancials).values({
        bookingId: createdBooking.id,
        localShifting85: calc.localShifting85.toFixed(2),
        localTds1: calc.localTds1.toFixed(2),
        localNetPayable: calc.localNetPayable.toFixed(2),
        lineShifting80: calc.lineShifting80.toFixed(2),
        lineTds1: calc.lineTds1.toFixed(2),
        lineNetPayable: calc.lineNetPayable.toFixed(2),
        packyatraRevenue15: calc.packyatraRevenue15.toFixed(2),
        packyatraRevenue20: calc.packyatraRevenue20.toFixed(2),
        grossVendorShare: calc.grossVendorShare.toFixed(2),
        tdsAmount: calc.tdsAmount.toFixed(2),
        netVendorPayable: calc.netVendorPayable.toFixed(2),
        packyatraRevenue: calc.packyatraRevenue.toFixed(2),
        vendorSharePctSnapshot: calc.vendorSharePctApplied.toFixed(2),
        tdsPctSnapshot: calc.tdsPercentage.toFixed(2),
        packyatraPctSnapshot: calc.packyatraPctApplied.toFixed(2),
        createdBy: 'system',
        modifiedBy: 'system',
      });

      await db.insert(tdsRecords).values({
        bookingId: createdBooking.id,
        vendorId: vendor.id,
        shiftingType: calc.shiftingType,
        grossVendorShare: calc.grossVendorShare.toFixed(2),
        tdsPercentage: calc.tdsPercentage.toFixed(2),
        tdsAmount: calc.tdsAmount.toFixed(2),
        financialYear: calc.financialYear,
        paymentStatus: item.vendorPaid > 0 ? 'Deducted - Pending Deposit' : 'Accrued',
        createdBy: 'system',
        modifiedBy: 'system',
      });

      if (item.tokenReceived > 0) {
        await db.insert(tokenPayments).values({
          bookingId: createdBooking.id,
          actualAmountReceived: item.tokenReceived.toFixed(2),
          paymentDate: item.shiftingDate,
          paymentMode: 'UPI',
          transactionReference: `UPI-PY-${10040 + serialNo}`,
          remarks: 'Initial booking advance collection',
          createdBy: 'system',
          modifiedBy: 'system',
        });
      }

      if (item.vendorPaid > 0) {
        const status =
          item.vendorPaid >= calc.netVendorPayable
            ? 'Paid'
            : item.vendorPaid > 0
              ? 'Partially Paid'
              : 'Pending';
        await db.insert(vendorPayments).values({
          bookingId: createdBooking.id,
          vendorId: vendor.id,
          grossVendorShare: calc.grossVendorShare.toFixed(2),
          tdsAmount: calc.tdsAmount.toFixed(2),
          netPayable: calc.netVendorPayable.toFixed(2),
          amountPaid: item.vendorPaid.toFixed(2),
          isAuthorizedAdjustment: false,
          paymentDate: item.shiftingDate,
          paymentMode: 'NEFT',
          transactionReference: `NEFT-HDFC-${90200 + serialNo}`,
          paymentStatus: status,
          remarks: status === 'Paid' ? 'Full net vendor settlement' : 'Part settlement released',
          createdBy: 'system',
          modifiedBy: 'system',
        });
      }
    }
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
