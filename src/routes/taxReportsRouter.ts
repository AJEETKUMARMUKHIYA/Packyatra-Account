import { Router } from 'express';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  bookingFinancials,
  bookings,
  gstRemittances,
  tdsRecords,
  tokenPayments,
  vendorPayments,
  vendors,
} from '../db/schema.ts';
import { logAudit } from '../db/seedAndBootstrap.ts';
import { requirePermission, type AuthRequest } from '../middleware/auth.ts';
import { round2 } from '../services/calculationService.ts';
import { normalizeIncomingDate, resolveDateRange } from '../utils/dateRange.ts';

export const taxReportsRouter = Router();

async function fetchFilteredBookingRows(query: Record<string, unknown>) {
  const conditions = [eq(bookings.isDeleted, false)];

  const shiftingType = typeof query.shiftingType === 'string' ? query.shiftingType : '';
  if (shiftingType === 'Local' || shiftingType === 'Line') {
    conditions.push(eq(bookings.shiftingType, shiftingType));
  }

  if (query.vendorId !== undefined && query.vendorId !== '' && query.vendorId !== 'all') {
    const vId = Number(query.vendorId);
    if (Number.isInteger(vId) && vId > 0) conditions.push(eq(bookings.vendorId, vId));
  }

  if (query.gstPercentage !== undefined && query.gstPercentage !== '' && query.gstPercentage !== 'all') {
    const gstNum = Number(query.gstPercentage);
    if (Number.isFinite(gstNum)) conditions.push(eq(bookings.gstPercentage, gstNum.toFixed(2)));
  }

  if (typeof query.month === 'string' && /^\d{4}-\d{2}$/.test(query.month)) {
    conditions.push(gte(bookings.shiftingDate, `${query.month}-01`));
    conditions.push(lte(bookings.shiftingDate, `${query.month}-31`));
  } else {
    const { startDate, endDate } = resolveDateRange(
      typeof query.datePreset === 'string' ? query.datePreset : 'custom',
      typeof query.fromDate === 'string' ? query.fromDate : undefined,
      typeof query.toDate === 'string' ? query.toDate : undefined,
    );
    if (startDate) conditions.push(gte(bookings.shiftingDate, startDate));
    if (endDate) conditions.push(lte(bookings.shiftingDate, endDate));
  }

  return db
    .select({
      booking: bookings,
      fin: bookingFinancials,
    })
    .from(bookings)
    .leftJoin(bookingFinancials, eq(bookings.id, bookingFinancials.bookingId))
    .where(and(...conditions))
    .orderBy(asc(bookings.shiftingDate), asc(bookings.serialNo));
}

// ==================== TDS MANAGEMENT ====================

taxReportsRouter.get('/tds', async (req: AuthRequest, res) => {
  try {
    const fy = typeof req.query.financialYear === 'string' ? req.query.financialYear : 'all';
    const shiftingType = typeof req.query.shiftingType === 'string' ? req.query.shiftingType : 'all';
    const vendorId = req.query.vendorId ? Number(req.query.vendorId) : null;

    const rows = await db
      .select({
        tds: tdsRecords,
        fin: bookingFinancials,
        bookingNumber: bookings.bookingNumber,
        customerName: bookings.customerName,
        shiftingDate: bookings.shiftingDate,
        vendorName: vendors.vendorName,
        panNumber: vendors.panNumber,
      })
      .from(tdsRecords)
      .innerJoin(bookings, eq(tdsRecords.bookingId, bookings.id))
      .leftJoin(bookingFinancials, eq(bookings.id, bookingFinancials.bookingId))
      .innerJoin(vendors, eq(tdsRecords.vendorId, vendors.id))
      .where(eq(bookings.isDeleted, false))
      .orderBy(desc(bookings.shiftingDate));

    const filtered = rows.filter((r) => {
      if (fy !== 'all' && r.tds.financialYear !== fy) return false;
      if (shiftingType !== 'all' && r.tds.shiftingType !== shiftingType) return false;
      if (vendorId && r.tds.vendorId !== vendorId) return false;
      return true;
    });

    const items = filtered.map((r) => ({
      id: r.tds.id,
      bookingId: r.tds.bookingId,
      bookingNumber: r.bookingNumber,
      customerName: r.customerName,
      shiftingDate: r.shiftingDate,
      vendorId: r.tds.vendorId,
      vendorName: r.vendorName,
      panNumber: r.panNumber,
      shiftingType: r.tds.shiftingType,
      localShifting85: Number(r.fin?.localShifting85 || 0),
      localTds1: Number(r.fin?.localTds1 || 0),
      localNetPayable: Number(r.fin?.localNetPayable || 0),
      lineShifting80: Number(r.fin?.lineShifting80 || 0),
      lineTds1: Number(r.fin?.lineTds1 || 0),
      lineNetPayable: Number(r.fin?.lineNetPayable || 0),
      grossVendorShare: Number(r.tds.grossVendorShare),
      tdsPercentage: Number(r.tds.tdsPercentage),
      tdsAmount: Number(r.tds.tdsAmount),
      netVendorPayable: Number(r.fin?.netVendorPayable || round2(Number(r.tds.grossVendorShare) - Number(r.tds.tdsAmount))),
      financialYear: r.tds.financialYear,
      paymentStatus: r.tds.paymentStatus,
      depositedDate: r.tds.depositedDate || '',
      challanNumber: r.tds.challanNumber || '',
    }));

    const localTdsTotal = items
      .filter((i) => i.shiftingType === 'Local')
      .reduce((s, i) => round2(s + i.tdsAmount), 0);
    const lineTdsTotal = items
      .filter((i) => i.shiftingType === 'Line')
      .reduce((s, i) => round2(s + i.tdsAmount), 0);
    const localNetPayableTotal = items
      .filter((i) => i.shiftingType === 'Local')
      .reduce((s, i) => round2(s + i.localNetPayable), 0);
    const lineNetPayableTotal = items
      .filter((i) => i.shiftingType === 'Line')
      .reduce((s, i) => round2(s + i.lineNetPayable), 0);
    const depositedTotal = items
      .filter((i) => i.paymentStatus === 'Deposited')
      .reduce((s, i) => round2(s + i.tdsAmount), 0);

    res.json({
      items,
      summary: {
        localTdsTotal,
        lineTdsTotal,
        localNetPayableTotal,
        lineNetPayableTotal,
        totalTds: round2(localTdsTotal + lineTdsTotal),
        depositedTotal,
        pendingDepositTotal: Math.max(0, round2(localTdsTotal + lineTdsTotal - depositedTotal)),
      },
    });
  } catch (error) {
    console.error('Error loading TDS records:', error);
    res.status(500).json({ error: 'Failed to load TDS records.' });
  }
});

taxReportsRouter.put('/tds/:id', requirePermission('canManageTax'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid TDS record ID.' });
      return;
    }
    const [existing] = await db.select().from(tdsRecords).where(eq(tdsRecords.id, id));
    if (!existing) {
      res.status(404).json({ error: 'TDS record not found.' });
      return;
    }

    const body = req.body || {};
    const paymentStatus = String(body.paymentStatus || existing.paymentStatus);
    const depositedDate = body.depositedDate ? normalizeIncomingDate(body.depositedDate) : null;
    const challanNumber = String(body.challanNumber ?? existing.challanNumber).trim();

    const actor = req.appUser!.email;
    const [updated] = await db
      .update(tdsRecords)
      .set({
        paymentStatus,
        depositedDate,
        challanNumber,
        modifiedDate: new Date(),
        modifiedBy: actor,
      })
      .where(eq(tdsRecords.id, id))
      .returning();

    await logAudit({
      entityType: 'TDSRecord',
      entityId: id,
      action: 'UPDATE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Updated TDS record #${id} status to ${paymentStatus}`,
    });

    res.json({ tdsRecord: updated });
  } catch (error) {
    console.error('Error updating TDS record:', error);
    res.status(500).json({ error: 'Failed to update TDS record.' });
  }
});

// ==================== GST REMITTANCE TRACKING ====================

taxReportsRouter.get('/gst/remittances', async (_req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(gstRemittances).orderBy(desc(gstRemittances.depositedDate));
    res.json({
      items: rows.map((r) => ({
        ...r,
        gstPercentage: Number(r.gstPercentage),
        amountDeposited: Number(r.amountDeposited),
      })),
    });
  } catch (error) {
    console.error('Error loading GST remittances:', error);
    res.status(500).json({ error: 'Failed to load GST remittances.' });
  }
});

taxReportsRouter.post('/gst/remittances', requirePermission('canManageTax'), async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const periodMonth = String(body.periodMonth || '').trim();
    const gstPercentage = Number(body.gstPercentage);
    const amountDeposited = Number(body.amountDeposited);
    const depositedDate = normalizeIncomingDate(body.depositedDate);
    const challanReference = String(body.challanReference || '').trim();
    const remarks = String(body.remarks || '').trim();

    if (!/^\d{4}-\d{2}$/.test(periodMonth)) {
      res.status(400).json({ error: 'Period Month must be in YYYY-MM format.' });
      return;
    }
    if (!Number.isFinite(gstPercentage) || gstPercentage < 0) {
      res.status(400).json({ error: 'Valid GST percentage is required.' });
      return;
    }
    if (!Number.isFinite(amountDeposited) || amountDeposited <= 0) {
      res.status(400).json({ error: 'Amount Deposited must be greater than zero.' });
      return;
    }
    if (!depositedDate) {
      res.status(400).json({ error: 'Valid Deposit Date is required.' });
      return;
    }

    const actor = req.appUser!.email;
    const [created] = await db
      .insert(gstRemittances)
      .values({
        periodMonth,
        gstPercentage: gstPercentage.toFixed(2),
        amountDeposited: round2(amountDeposited).toFixed(2),
        depositedDate,
        challanReference,
        remarks,
        createdBy: actor,
      })
      .returning();

    await logAudit({
      entityType: 'GSTRemittance',
      entityId: created.id,
      action: 'CREATE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Recorded GST remittance of ₹${round2(amountDeposited)} for ${periodMonth} (${gstPercentage}%)`,
    });

    res.status(201).json({ remittance: created });
  } catch (error) {
    console.error('Error recording GST remittance:', error);
    res.status(500).json({ error: 'Failed to record GST remittance.' });
  }
});

// ==================== REPORTS (ALL 11 REPORTS) ====================

taxReportsRouter.get('/reports/daily-revenue', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const map = new Map<string, any>();

    for (const { booking: b, fin } of rows) {
      const entry = map.get(b.shiftingDate) || {
        date: b.shiftingDate,
        bookingCount: 0,
        baseAmount: 0,
        gstAmount: 0,
        totalWithGst: 0,
        vendorShare: 0,
        tdsAmount: 0,
        packyatraRevenue: 0,
      };
      entry.bookingCount += 1;
      entry.baseAmount = round2(entry.baseAmount + Number(b.totalAmount));
      entry.gstAmount = round2(entry.gstAmount + Number(b.gstAmount));
      entry.totalWithGst = round2(entry.totalWithGst + Number(b.totalWithGst));
      entry.vendorShare = round2(entry.vendorShare + Number(fin?.grossVendorShare || 0));
      entry.tdsAmount = round2(entry.tdsAmount + Number(fin?.tdsAmount || 0));
      entry.packyatraRevenue = round2(entry.packyatraRevenue + Number(fin?.packyatraRevenue || 0));
      map.set(b.shiftingDate, entry);
    }

    res.json({ items: Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date)) });
  } catch (error) {
    console.error('Error generating daily revenue report:', error);
    res.status(500).json({ error: 'Failed to generate daily revenue report.' });
  }
});

taxReportsRouter.get('/reports/monthly-revenue', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const map = new Map<string, any>();

    for (const { booking: b, fin } of rows) {
      const month = b.shiftingDate.slice(0, 7);
      const entry = map.get(month) || {
        month,
        bookingCount: 0,
        localCount: 0,
        lineCount: 0,
        baseAmount: 0,
        gstAmount: 0,
        totalWithGst: 0,
        vendorShare: 0,
        tdsAmount: 0,
        packyatraRevenue: 0,
      };
      entry.bookingCount += 1;
      if (b.shiftingType === 'Local') entry.localCount += 1;
      else entry.lineCount += 1;
      entry.baseAmount = round2(entry.baseAmount + Number(b.totalAmount));
      entry.gstAmount = round2(entry.gstAmount + Number(b.gstAmount));
      entry.totalWithGst = round2(entry.totalWithGst + Number(b.totalWithGst));
      entry.vendorShare = round2(entry.vendorShare + Number(fin?.grossVendorShare || 0));
      entry.tdsAmount = round2(entry.tdsAmount + Number(fin?.tdsAmount || 0));
      entry.packyatraRevenue = round2(entry.packyatraRevenue + Number(fin?.packyatraRevenue || 0));
      map.set(month, entry);
    }

    res.json({ items: Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month)) });
  } catch (error) {
    console.error('Error generating monthly revenue report:', error);
    res.status(500).json({ error: 'Failed to generate monthly revenue report.' });
  }
});

taxReportsRouter.get('/reports/customer-wise', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const map = new Map<string, any>();

    for (const { booking: b, fin } of rows) {
      const key = b.customerName.trim().toLowerCase();
      const entry = map.get(key) || {
        customerName: b.customerName,
        bookingCount: 0,
        lastShiftingDate: b.shiftingDate,
        baseAmount: 0,
        gstAmount: 0,
        totalWithGst: 0,
        packyatraRevenue: 0,
      };
      entry.bookingCount += 1;
      if (b.shiftingDate > entry.lastShiftingDate) entry.lastShiftingDate = b.shiftingDate;
      entry.baseAmount = round2(entry.baseAmount + Number(b.totalAmount));
      entry.gstAmount = round2(entry.gstAmount + Number(b.gstAmount));
      entry.totalWithGst = round2(entry.totalWithGst + Number(b.totalWithGst));
      entry.packyatraRevenue = round2(entry.packyatraRevenue + Number(fin?.packyatraRevenue || 0));
      map.set(key, entry);
    }

    res.json({ items: Array.from(map.values()).sort((a, b) => b.baseAmount - a.baseAmount) });
  } catch (error) {
    console.error('Error generating customer-wise report:', error);
    res.status(500).json({ error: 'Failed to generate customer-wise revenue report.' });
  }
});

taxReportsRouter.get('/reports/gst', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const byRate = new Map<number, any>();
    const byMonth = new Map<string, any>();

    for (const { booking: b } of rows) {
      const pct = Number(b.gstPercentage);
      const rEntry = byRate.get(pct) || {
        gstPercentage: pct,
        bookingCount: 0,
        totalBaseAmount: 0,
        gstAmount: 0,
        totalWithGst: 0,
      };
      rEntry.bookingCount += 1;
      rEntry.totalBaseAmount = round2(rEntry.totalBaseAmount + Number(b.totalAmount));
      rEntry.gstAmount = round2(rEntry.gstAmount + Number(b.gstAmount));
      rEntry.totalWithGst = round2(rEntry.totalWithGst + Number(b.totalWithGst));
      byRate.set(pct, rEntry);

      const month = b.shiftingDate.slice(0, 7);
      const mKey = `${month}|${pct}`;
      const mEntry = byMonth.get(mKey) || {
        month,
        gstPercentage: pct,
        bookingCount: 0,
        totalBaseAmount: 0,
        gstAmount: 0,
        totalWithGst: 0,
      };
      mEntry.bookingCount += 1;
      mEntry.totalBaseAmount = round2(mEntry.totalBaseAmount + Number(b.totalAmount));
      mEntry.gstAmount = round2(mEntry.gstAmount + Number(b.gstAmount));
      mEntry.totalWithGst = round2(mEntry.totalWithGst + Number(b.totalWithGst));
      byMonth.set(mKey, mEntry);
    }

    const remittances = await db.select().from(gstRemittances).orderBy(desc(gstRemittances.depositedDate));
    const totalGstCollected = Array.from(byRate.values()).reduce((s, r) => round2(s + r.gstAmount), 0);
    const totalGstDeposited = remittances.reduce((s, r) => round2(s + Number(r.amountDeposited)), 0);

    res.json({
      byRate: Array.from(byRate.values()).sort((a, b) => a.gstPercentage - b.gstPercentage),
      byMonth: Array.from(byMonth.values()).sort((a, b) => b.month.localeCompare(a.month)),
      remittances: remittances.map((r) => ({
        ...r,
        gstPercentage: Number(r.gstPercentage),
        amountDeposited: Number(r.amountDeposited),
      })),
      totals: {
        totalGstCollected,
        totalGstDeposited,
        netGstLiabilityRemaining: Math.max(0, round2(totalGstCollected - totalGstDeposited)),
      },
    });
  } catch (error) {
    console.error('Error generating GST report:', error);
    res.status(500).json({ error: 'Failed to generate GST report.' });
  }
});

taxReportsRouter.get('/reports/vendor', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const vpRows = await db.select().from(vendorPayments);
    const paidByBooking = new Map<number, number>();
    for (const vp of vpRows) {
      paidByBooking.set(vp.bookingId, round2((paidByBooking.get(vp.bookingId) || 0) + Number(vp.amountPaid)));
    }

    const map = new Map<number, any>();
    for (const { booking: b, fin } of rows) {
      const paid = paidByBooking.get(b.id) || 0;
      const entry = map.get(b.vendorId) || {
        vendorId: b.vendorId,
        vendorName: b.vendorName,
        bookingCount: 0,
        baseAmount: 0,
        localNetPayable: 0,
        lineNetPayable: 0,
        grossVendorShare: 0,
        tdsAmount: 0,
        netVendorPayable: 0,
        amountPaid: 0,
        outstanding: 0,
      };
      entry.bookingCount += 1;
      entry.baseAmount = round2(entry.baseAmount + Number(b.totalAmount));
      entry.localNetPayable = round2(entry.localNetPayable + Number(fin?.localNetPayable || 0));
      entry.lineNetPayable = round2(entry.lineNetPayable + Number(fin?.lineNetPayable || 0));
      entry.grossVendorShare = round2(entry.grossVendorShare + Number(fin?.grossVendorShare || 0));
      entry.tdsAmount = round2(entry.tdsAmount + Number(fin?.tdsAmount || 0));
      entry.netVendorPayable = round2(entry.netVendorPayable + Number(fin?.netVendorPayable || 0));
      entry.amountPaid = round2(entry.amountPaid + paid);
      entry.outstanding = Math.max(0, round2(entry.netVendorPayable - entry.amountPaid));
      map.set(b.vendorId, entry);
    }

    res.json({ items: Array.from(map.values()).sort((a, b) => b.grossVendorShare - a.grossVendorShare) });
  } catch (error) {
    console.error('Error generating vendor report:', error);
    res.status(500).json({ error: 'Failed to generate vendor report.' });
  }
});

taxReportsRouter.get('/reports/tds', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const tdsRows = (await db.select().from(tdsRecords)) as any[];
    const tdsMap = new Map(tdsRows.map((t: any) => [t.bookingId, t]));

    const items = rows.map(({ booking: b, fin }: { booking: any; fin: any }) => {
      const tds = tdsMap.get(b.id) as any;
      return {
        bookingId: b.id,
        bookingNumber: b.bookingNumber,
        shiftingDate: b.shiftingDate,
        customerName: b.customerName,
        vendorName: b.vendorName,
        shiftingType: b.shiftingType,
        localShifting85: Number(fin?.localShifting85 || 0),
        localTds1: Number(fin?.localTds1 || 0),
        localNetPayable: Number(fin?.localNetPayable || 0),
        lineShifting80: Number(fin?.lineShifting80 || 0),
        lineTds1: Number(fin?.lineTds1 || 0),
        lineNetPayable: Number(fin?.lineNetPayable || 0),
        grossVendorShare: Number(fin?.grossVendorShare || 0),
        tdsPercentage: Number(tds?.tdsPercentage || fin?.tdsPctSnapshot || 1),
        tdsAmount: Number(fin?.tdsAmount || 0),
        netVendorPayable: Number(fin?.netVendorPayable || 0),
        financialYear: tds?.financialYear || '',
        paymentStatus: tds?.paymentStatus || 'Accrued',
      };
    });

    res.json({ items });
  } catch (error) {
    console.error('Error generating TDS report:', error);
    res.status(500).json({ error: 'Failed to generate TDS report.' });
  }
});

taxReportsRouter.get('/reports/packyatra-revenue', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const items = rows.map(({ booking: b, fin }) => {
      const insuranceAmount =
        b.insuranceAmount !== null && b.insuranceAmount !== undefined ? Number(b.insuranceAmount) : 0;
      const tdsAmount = Number(fin?.tdsAmount || 0);
      const basePackyatraRevenue = Number(fin?.packyatraRevenue || 0);
      return {
        bookingId: b.id,
        serialNo: b.serialNo,
        bookingNumber: b.bookingNumber,
        shiftingDate: b.shiftingDate,
        customerName: b.customerName,
        vendorName: b.vendorName,
        shiftingType: b.shiftingType,
        totalAmount: Number(b.totalAmount),
        packyatraRevenue15: Number(fin?.packyatraRevenue15 || 0),
        packyatraRevenue20: Number(fin?.packyatraRevenue20 || 0),
        insuranceAmount: Number.isFinite(insuranceAmount) ? insuranceAmount : 0,
        tdsAmount: Number.isFinite(tdsAmount) ? tdsAmount : 0,
        packyatraRevenue: round2(
          basePackyatraRevenue +
            (Number.isFinite(insuranceAmount) && insuranceAmount > 0 ? insuranceAmount : 0) +
            (Number.isFinite(tdsAmount) ? tdsAmount : 0),
        ),
      };
    });

    res.json({ items });
  } catch (error) {
    console.error('Error generating PackYatra revenue report:', error);
    res.status(500).json({ error: 'Failed to generate PackYatra revenue report.' });
  }
});

taxReportsRouter.get('/reports/token-collection', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const tpRows = await db.select().from(tokenPayments);
    const paidMap = new Map<number, number>();
    for (const tp of tpRows) {
      paidMap.set(tp.bookingId, round2((paidMap.get(tp.bookingId) || 0) + Number(tp.actualAmountReceived)));
    }

    const items = rows.map(({ booking: b }) => {
      const received = paidMap.get(b.id) || 0;
      const status = received > 0 ? 'Paid' : 'Pending';
      return {
        bookingId: b.id,
        bookingNumber: b.bookingNumber,
        shiftingDate: b.shiftingDate,
        customerName: b.customerName,
        totalAmount: Number(b.totalAmount),
        actualAmountReceived: received,
        paymentStatus: status,
      };
    });

    res.json({ items });
  } catch (error) {
    console.error('Error generating token collection report:', error);
    res.status(500).json({ error: 'Failed to generate token collection report.' });
  }
});

taxReportsRouter.get('/reports/vendor-payments', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const vpRows = await db.select().from(vendorPayments);
    const paidMap = new Map<number, number>();
    for (const vp of vpRows) {
      paidMap.set(vp.bookingId, round2((paidMap.get(vp.bookingId) || 0) + Number(vp.amountPaid)));
    }

    const items = rows.map(({ booking: b, fin }) => {
      const netPayable = Number(fin?.netVendorPayable || 0);
      const amountPaid = paidMap.get(b.id) || 0;
      const outstanding = Math.max(0, round2(netPayable - amountPaid));
      const paymentStatus = amountPaid <= 0 ? 'Pending' : amountPaid >= netPayable ? 'Paid' : 'Partially Paid';
      return {
        bookingId: b.id,
        bookingNumber: b.bookingNumber,
        shiftingDate: b.shiftingDate,
        customerName: b.customerName,
        vendorName: b.vendorName,
        shiftingType: b.shiftingType,
        localShifting85: Number(fin?.localShifting85 || 0),
        localTds1: Number(fin?.localTds1 || 0),
        localNetPayable: Number(fin?.localNetPayable || 0),
        lineShifting80: Number(fin?.lineShifting80 || 0),
        lineTds1: Number(fin?.lineTds1 || 0),
        lineNetPayable: Number(fin?.lineNetPayable || 0),
        grossVendorShare: Number(fin?.grossVendorShare || 0),
        tdsAmount: Number(fin?.tdsAmount || 0),
        netPayable,
        amountPaid,
        outstanding,
        paymentStatus,
      };
    });

    res.json({ items });
  } catch (error) {
    console.error('Error generating vendor payments report:', error);
    res.status(500).json({ error: 'Failed to generate vendor payment report.' });
  }
});

taxReportsRouter.get('/reports/shifting-type', async (req: AuthRequest, res) => {
  try {
    const rows = await fetchFilteredBookingRows(req.query as Record<string, unknown>);
    const items = rows.map(({ booking: b, fin }) => ({
      bookingId: b.id,
      serialNo: b.serialNo,
      bookingNumber: b.bookingNumber,
      shiftingDate: b.shiftingDate,
      customerName: b.customerName,
      shiftingFrom: b.shiftingFrom,
      shiftingTo: b.shiftingTo,
      shiftingType: b.shiftingType,
      vendorName: b.vendorName,
      totalAmount: Number(b.totalAmount),
      gstPercentage: Number(b.gstPercentage),
      gstAmount: Number(b.gstAmount),
      totalWithGst: Number(b.totalWithGst),
      localShifting85: Number(fin?.localShifting85 || 0),
      localTds1: Number(fin?.localTds1 || 0),
      localNetPayable: Number(fin?.localNetPayable || 0),
      lineShifting80: Number(fin?.lineShifting80 || 0),
      lineTds1: Number(fin?.lineTds1 || 0),
      lineNetPayable: Number(fin?.lineNetPayable || 0),
      grossVendorShare: Number(fin?.grossVendorShare || 0),
      tdsAmount: Number(fin?.tdsAmount || 0),
      netVendorPayable: Number(fin?.netVendorPayable || 0),
      packyatraRevenue: Number(fin?.packyatraRevenue || 0),
    }));

    res.json({ items });
  } catch (error) {
    console.error('Error generating shifting-type report:', error);
    res.status(500).json({ error: 'Failed to generate shifting-type report.' });
  }
});
