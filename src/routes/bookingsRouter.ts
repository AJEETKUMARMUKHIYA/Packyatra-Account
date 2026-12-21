import { Router } from 'express';
import { and, asc, desc, eq, gte, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  bookingFinancials,
  bookings,
  customers,
  otherExpenses,
  tdsRecords,
  tokenPayments,
  tokenRefunds,
  vendorPayments,
  vendors,
} from '../db/schema.ts';
import {
  getCalculationSettingsFromDb,
  getNextSerialAndBookingNumber,
  logAudit,
} from '../db/seedAndBootstrap.ts';
import { requirePermission, type AuthRequest } from '../middleware/auth.ts';
import {
  calculateBookingFinancials,
  round2,
  type ShiftingType,
} from '../services/calculationService.ts';
import { normalizeIncomingDate, resolveDateRange } from '../utils/dateRange.ts';

export const bookingsRouter = Router();

function parseOptionalAmount(raw: unknown): { value: string | null; error?: string } {
  if (raw === undefined || raw === null) return { value: null };
  const cleaned = String(raw).replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return { value: null };
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { value: null, error: 'Insurance Amount must be a valid non-negative amount.' };
  }
  return { value: round2(num).toFixed(2) };
}

function buildBookingFilters(query: Record<string, unknown>) {
  const conditions = [eq(bookings.isDeleted, false)];

  const search = typeof query.search === 'string' ? query.search.trim() : '';
  if (search) {
    const pattern = `%${search}%`;
    const searchCond = or(
      sql`LOWER(${bookings.customerName}) LIKE LOWER(${pattern})`,
      sql`LOWER(${bookings.bookingNumber}) LIKE LOWER(${pattern})`,
      sql`LOWER(${bookings.shiftingFrom}) LIKE LOWER(${pattern})`,
      sql`LOWER(${bookings.shiftingTo}) LIKE LOWER(${pattern})`,
      sql`LOWER(${bookings.vendorName}) LIKE LOWER(${pattern})`,
      sql`LOWER(${bookings.remarks}) LIKE LOWER(${pattern})`,
    );
    if (searchCond) conditions.push(searchCond);
  }

  const shiftingType = typeof query.shiftingType === 'string' ? query.shiftingType : '';
  if (shiftingType === 'Local' || shiftingType === 'Line') {
    conditions.push(eq(bookings.shiftingType, shiftingType));
  }

  if (query.gstPercentage !== undefined && query.gstPercentage !== '' && query.gstPercentage !== 'all') {
    const gstNum = Number(query.gstPercentage);
    if (Number.isFinite(gstNum)) {
      conditions.push(eq(bookings.gstPercentage, gstNum.toFixed(2)));
    }
  }

  if (query.vendorId !== undefined && query.vendorId !== '' && query.vendorId !== 'all') {
    const vId = Number(query.vendorId);
    if (Number.isInteger(vId) && vId > 0) {
      conditions.push(eq(bookings.vendorId, vId));
    }
  }

  const datePreset = typeof query.datePreset === 'string' ? query.datePreset : 'all';
  const fromDate = typeof query.fromDate === 'string' ? query.fromDate : undefined;
  const toDate = typeof query.toDate === 'string' ? query.toDate : undefined;
  const { startDate, endDate } = resolveDateRange(datePreset, fromDate, toDate);
  if (startDate) conditions.push(gte(bookings.shiftingDate, startDate));
  if (endDate) conditions.push(lte(bookings.shiftingDate, endDate));

  return and(...conditions);
}

// GET /api/bookings/summary - Dashboard KPIs & Charts strictly from DB
bookingsRouter.get('/summary', async (req: AuthRequest, res) => {
  try {
    const whereClause = buildBookingFilters(req.query as Record<string, unknown>);

    const rows = await db
      .select({
        booking: bookings,
        fin: bookingFinancials,
      })
      .from(bookings)
      .leftJoin(bookingFinancials, eq(bookings.id, bookingFinancials.bookingId))
      .where(whereClause)
      .orderBy(asc(bookings.shiftingDate), asc(bookings.serialNo));

    const allTokenRows = await db.select().from(tokenPayments);
    const allRefundRows = await db.select().from(tokenRefunds);
    const allVendorPaymentRows = await db.select().from(vendorPayments);

    const tokenPaidByBooking = new Map<number, number>();
    for (const tp of allTokenRows) {
      const prev = tokenPaidByBooking.get(tp.bookingId) || 0;
      tokenPaidByBooking.set(tp.bookingId, round2(prev + Number(tp.actualAmountReceived)));
    }

    const refundByBooking = new Map<number, number>();
    for (const tr of allRefundRows) {
      const prev = refundByBooking.get(tr.bookingId) || 0;
      refundByBooking.set(tr.bookingId, round2(prev + Number(tr.refundAmount)));
    }

    const vendorPaidByBooking = new Map<number, number>();
    for (const vp of allVendorPaymentRows) {
      const prev = vendorPaidByBooking.get(vp.bookingId) || 0;
      vendorPaidByBooking.set(vp.bookingId, round2(prev + Number(vp.amountPaid)));
    }

    let totalBaseRevenue = 0;
    let totalGstAmount = 0;
    let totalRevenueIncludingGst = 0;
    let actualTokenCollected = 0;
    let totalLocalShiftingAmount = 0;
    let totalLineShiftingAmount = 0;
    let totalLocalVendorShare = 0;
    let totalLineVendorShare = 0;
    let totalLocalTds = 0;
    let totalLineTds = 0;
    let totalLocalNetPayable = 0;
    let totalLineNetPayable = 0;
    let totalTds = 0;
    let totalPackYatraRevenue = 0;
    let localPackYatraRevenue = 0;
    let linePackYatraRevenue = 0;
    let totalInsuranceAmount = 0;
    let insuredBookingsCount = 0;
    let totalRefundAmount = 0;
    let refundedBookingsCount = 0;

    const monthlyMap = new Map<
      string,
      {
        month: string;
        baseRevenue: number;
        gstAmount: number;
        totalWithGst: number;
        localRevenue: number;
        lineRevenue: number;
        insuranceAmount: number;
        tdsAmount: number;
        packyatraTotal: number;
        localCount: number;
        lineCount: number;
        totalCount: number;
      }
    >();

    const gstMap = new Map<
      string,
      { rate: string; percentage: number; baseAmount: number; gstAmount: number; totalWithGst: number; count: number }
    >();

    const vendorMap = new Map<
      string,
      { vendorName: string; grossShare: number; tds: number; netPayable: number; amountPaid: number; outstanding: number }
    >();

    for (const { booking: b, fin } of rows) {
      const base = Number(b.totalAmount);
      const gst = Number(b.gstAmount);
      const withGst = Number(b.totalWithGst);
      const tokenCollected = tokenPaidByBooking.get(b.id) || 0;

      const localShare = Number(fin?.localShifting85 || 0);
      const localTds = Number(fin?.localTds1 || 0);
      const localNet = Number(fin?.localNetPayable || 0);
      const lineShare = Number(fin?.lineShifting80 || 0);
      const lineTds = Number(fin?.lineTds1 || 0);
      const lineNet = Number(fin?.lineNetPayable || 0);
      const py15 = Number(fin?.packyatraRevenue15 || 0);
      const py20 = Number(fin?.packyatraRevenue20 || 0);
      const tds = Number(fin?.tdsAmount || 0);
      const pyRev = Number(fin?.packyatraRevenue || 0);
      const netPayable = Number(fin?.netVendorPayable || 0);
      const grossShare = Number(fin?.grossVendorShare || 0);

      totalBaseRevenue = round2(totalBaseRevenue + base);
      totalGstAmount = round2(totalGstAmount + gst);
      totalRevenueIncludingGst = round2(totalRevenueIncludingGst + withGst);
      actualTokenCollected = round2(actualTokenCollected + tokenCollected);
      const refundAmt = refundByBooking.get(b.id) || 0;
      if (refundAmt > 0) {
        totalRefundAmount = round2(totalRefundAmount + refundAmt);
        refundedBookingsCount += 1;
      }
      const insuranceAmt =
        b.insuranceAmount !== null && b.insuranceAmount !== undefined ? Number(b.insuranceAmount) : 0;
      if (Number.isFinite(insuranceAmt) && insuranceAmt > 0) {
        totalInsuranceAmount = round2(totalInsuranceAmount + insuranceAmt);
        insuredBookingsCount += 1;
      }

      if (b.shiftingType === 'Local') {
        totalLocalShiftingAmount = round2(totalLocalShiftingAmount + base);
        totalLocalVendorShare = round2(totalLocalVendorShare + localShare);
        totalLocalTds = round2(totalLocalTds + localTds);
        totalLocalNetPayable = round2(totalLocalNetPayable + localNet);
        localPackYatraRevenue = round2(localPackYatraRevenue + py15);
      } else {
        totalLineShiftingAmount = round2(totalLineShiftingAmount + base);
        totalLineVendorShare = round2(totalLineVendorShare + lineShare);
        totalLineTds = round2(totalLineTds + lineTds);
        totalLineNetPayable = round2(totalLineNetPayable + lineNet);
        linePackYatraRevenue = round2(linePackYatraRevenue + py20);
      }

      totalTds = round2(totalTds + tds);
      totalPackYatraRevenue = round2(
        totalPackYatraRevenue + pyRev + (Number.isFinite(insuranceAmt) && insuranceAmt > 0 ? insuranceAmt : 0) + tds,
      );

      const monthKey = b.shiftingDate.slice(0, 7); // YYYY-MM
      const mEntry = monthlyMap.get(monthKey) || {
        month: monthKey,
        baseRevenue: 0,
        gstAmount: 0,
        totalWithGst: 0,
        localRevenue: 0,
        lineRevenue: 0,
        insuranceAmount: 0,
        tdsAmount: 0,
        packyatraTotal: 0,
        localCount: 0,
        lineCount: 0,
        totalCount: 0,
      };
      mEntry.baseRevenue = round2(mEntry.baseRevenue + base);
      mEntry.gstAmount = round2(mEntry.gstAmount + gst);
      mEntry.totalWithGst = round2(mEntry.totalWithGst + withGst);
      if (b.shiftingType === 'Local') {
        mEntry.localRevenue = round2(mEntry.localRevenue + py15);
        mEntry.localCount += 1;
      } else {
        mEntry.lineRevenue = round2(mEntry.lineRevenue + py20);
        mEntry.lineCount += 1;
      }
      const validIns = Number.isFinite(insuranceAmt) && insuranceAmt > 0 ? insuranceAmt : 0;
      mEntry.insuranceAmount = round2(mEntry.insuranceAmount + validIns);
      mEntry.tdsAmount = round2(mEntry.tdsAmount + tds);
      mEntry.packyatraTotal = round2(mEntry.packyatraTotal + pyRev + validIns + tds);
      mEntry.totalCount += 1;
      monthlyMap.set(monthKey, mEntry);

      const gstPctNum = Number(b.gstPercentage);
      const gstKey = `${gstPctNum}%`;
      const gEntry = gstMap.get(gstKey) || {
        rate: gstKey,
        percentage: gstPctNum,
        baseAmount: 0,
        gstAmount: 0,
        totalWithGst: 0,
        count: 0,
      };
      gEntry.baseAmount = round2(gEntry.baseAmount + base);
      gEntry.gstAmount = round2(gEntry.gstAmount + gst);
      gEntry.totalWithGst = round2(gEntry.totalWithGst + withGst);
      gEntry.count += 1;
      gstMap.set(gstKey, gEntry);

      const vPaid = vendorPaidByBooking.get(b.id) || 0;
      const vEntry = vendorMap.get(b.vendorName) || {
        vendorName: b.vendorName,
        grossShare: 0,
        tds: 0,
        netPayable: 0,
        amountPaid: 0,
        outstanding: 0,
      };
      vEntry.grossShare = round2(vEntry.grossShare + grossShare);
      vEntry.tds = round2(vEntry.tds + tds);
      vEntry.netPayable = round2(vEntry.netPayable + netPayable);
      vEntry.amountPaid = round2(vEntry.amountPaid + vPaid);
      vEntry.outstanding = Math.max(0, round2(vEntry.netPayable - vEntry.amountPaid));
      vendorMap.set(b.vendorName, vEntry);
    }

    const query = req.query as Record<string, unknown>;
    const datePreset = typeof query.datePreset === 'string' ? query.datePreset : 'all';
    const fromDate = typeof query.fromDate === 'string' ? query.fromDate : undefined;
    const toDate = typeof query.toDate === 'string' ? query.toDate : undefined;
    const { startDate, endDate } = resolveDateRange(datePreset, fromDate, toDate);
    const expenseConditions = [eq(otherExpenses.isDeleted, false)];
    if (startDate) expenseConditions.push(gte(otherExpenses.expenseDate, startDate));
    if (endDate) expenseConditions.push(lte(otherExpenses.expenseDate, endDate));
    const expenseRows = await db
      .select({ amount: otherExpenses.amount })
      .from(otherExpenses)
      .where(and(...expenseConditions));
    const totalOtherExpenses = expenseRows.reduce((s, r) => round2(s + Number(r.amount || 0)), 0);
    const otherExpensesCount = expenseRows.length;

    const monthlySeries = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));
    const gstSummary = Array.from(gstMap.values()).sort((a, b) => a.percentage - b.percentage);
    const vendorPaymentSummary = Array.from(vendorMap.values()).sort((a, b) => b.netPayable - a.netPayable);

    res.json({
      kpis: {
        totalBookings: rows.length,
        totalBaseRevenue,
        totalGstAmount,
        totalRevenueIncludingGst,
        actualTokenCollected,
        totalLocalShiftingAmount,
        totalLineShiftingAmount,
        totalLocalVendorShare,
        totalLineVendorShare,
        totalLocalTds,
        totalLineTds,
        totalLocalNetPayable,
        totalLineNetPayable,
        totalTds,
        totalPackYatraRevenue,
        localPackYatraRevenue,
        linePackYatraRevenue,
        totalInsuranceAmount,
        insuredBookingsCount,
        totalRefundAmount,
        refundedBookingsCount,
        totalOtherExpenses,
        otherExpensesCount,
      },
      charts: {
        monthlyRevenue: monthlySeries,
        localVsLineRevenue: [
          {
            name: 'Local Shifting (85/15)',
            baseRevenue: totalLocalShiftingAmount,
            vendorShare: totalLocalVendorShare,
            netPayable: totalLocalNetPayable,
            packyatraRevenue: localPackYatraRevenue,
            count: rows.filter((r) => r.booking.shiftingType === 'Local').length,
          },
          {
            name: 'Line Shifting (80/20)',
            baseRevenue: totalLineShiftingAmount,
            vendorShare: totalLineVendorShare,
            netPayable: totalLineNetPayable,
            packyatraRevenue: linePackYatraRevenue,
            count: rows.filter((r) => r.booking.shiftingType === 'Line').length,
          },
        ],
        gstSummary,
        vendorPaymentSummary,
        packyatraRevenueTrend: monthlySeries,
        monthlyBookingCount: monthlySeries,
      },
    });
  } catch (error) {
    console.error('Error computing dashboard summary:', error);
    res.status(500).json({ error: 'Failed to compute dashboard summary.' });
  }
});

// GET /api/bookings - Paginated, sorted, filtered Revenue MIS grid
bookingsRouter.get('/', async (req: AuthRequest, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(500, Math.max(1, Number(req.query.pageSize) || 25));
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'serialNo';
    const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';

    const whereClause = buildBookingFilters(req.query as Record<string, unknown>);

    const sortColumnMap: Record<string, any> = {
      serialNo: bookings.serialNo,
      bookingNumber: bookings.bookingNumber,
      customerName: bookings.customerName,
      shiftingDate: bookings.shiftingDate,
      gstPercentage: bookings.gstPercentage,
      shiftingType: bookings.shiftingType,
      totalAmount: bookings.totalAmount,
      gstAmount: bookings.gstAmount,
      totalWithGst: bookings.totalWithGst,
      vendorName: bookings.vendorName,
    };
    const sortColumn = sortColumnMap[sortBy] || bookings.serialNo;
    const orderExpr = sortDir === 'asc' ? asc(sortColumn) : desc(sortColumn);

    const allMatched = await db
      .select({
        booking: bookings,
        fin: bookingFinancials,
      })
      .from(bookings)
      .leftJoin(bookingFinancials, eq(bookings.id, bookingFinancials.bookingId))
      .where(whereClause)
      .orderBy(orderExpr);

    const totalCount = allMatched.length;
    const startIdx = (page - 1) * pageSize;
    const sliced = allMatched.slice(startIdx, startIdx + pageSize);

    const tokenRows = await db.select().from(tokenPayments);
    const vendorPayRows = await db.select().from(vendorPayments);

    const tokenMap = new Map<number, number>();
    for (const tp of tokenRows) {
      tokenMap.set(tp.bookingId, round2((tokenMap.get(tp.bookingId) || 0) + Number(tp.actualAmountReceived)));
    }
    const vpMap = new Map<number, number>();
    for (const vp of vendorPayRows) {
      vpMap.set(vp.bookingId, round2((vpMap.get(vp.bookingId) || 0) + Number(vp.amountPaid)));
    }

    const items = sliced.map(({ booking: b, fin }) => {
      const actualTokenReceived = tokenMap.get(b.id) || 0;
      const vendorPaid = vpMap.get(b.id) || 0;
      const netPayable = Number(fin?.netVendorPayable || 0);

      return {
        id: b.id,
        serialNo: b.serialNo,
        bookingNumber: b.bookingNumber,
        customerName: b.customerName,
        shiftingDate: b.shiftingDate,
        shiftingFrom: b.shiftingFrom,
        shiftingTo: b.shiftingTo,
        gstPercentage: Number(b.gstPercentage),
        shiftingType: b.shiftingType as ShiftingType,
        totalAmount: Number(b.totalAmount),
        gstAmount: Number(b.gstAmount),
        totalWithGst: Number(b.totalWithGst),
        insuranceAmount:
          b.insuranceAmount !== null && b.insuranceAmount !== undefined ? Number(b.insuranceAmount) : null,
        actualTokenReceived,
        vendorId: b.vendorId,
        vendorName: b.vendorName,
        localShifting85: Number(fin?.localShifting85 || 0),
        localTds1: Number(fin?.localTds1 || 0),
        localNetPayable: Number(fin?.localNetPayable || 0),
        lineShifting80: Number(fin?.lineShifting80 || 0),
        lineTds1: Number(fin?.lineTds1 || 0),
        lineNetPayable: Number(fin?.lineNetPayable || 0),
        packyatraRevenue15: Number(fin?.packyatraRevenue15 || 0),
        packyatraRevenue20: Number(fin?.packyatraRevenue20 || 0),
        grossVendorShare: Number(fin?.grossVendorShare || 0),
        tdsAmount: Number(fin?.tdsAmount || 0),
        netVendorPayable: netPayable,
        vendorAmountPaid: vendorPaid,
        vendorOutstanding: Math.max(0, round2(netPayable - vendorPaid)),
        packyatraRevenue: Number(fin?.packyatraRevenue || 0),
        remarks: b.remarks,
        createdDate: b.createdDate,
        modifiedDate: b.modifiedDate,
        createdBy: b.createdBy,
        modifiedBy: b.modifiedBy,
      };
    });

    res.json({
      items,
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  } catch (error) {
    console.error('Error fetching bookings:', error);
    res.status(500).json({ error: 'Failed to load bookings.' });
  }
});

// GET /api/bookings/:id
bookingsRouter.get('/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid booking ID.' });
      return;
    }

    const [row] = await db
      .select({
        booking: bookings,
        fin: bookingFinancials,
      })
      .from(bookings)
      .leftJoin(bookingFinancials, eq(bookings.id, bookingFinancials.bookingId))
      .where(and(eq(bookings.id, id), eq(bookings.isDeleted, false)));

    if (!row) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const tokens = await db
      .select()
      .from(tokenPayments)
      .where(eq(tokenPayments.bookingId, id))
      .orderBy(desc(tokenPayments.paymentDate));

    const vPayments = await db
      .select()
      .from(vendorPayments)
      .where(eq(vendorPayments.bookingId, id))
      .orderBy(desc(vendorPayments.paymentDate));

    const [tds] = await db.select().from(tdsRecords).where(eq(tdsRecords.bookingId, id));

    res.json({
      booking: {
        ...row.booking,
        gstPercentage: Number(row.booking.gstPercentage),
        totalAmount: Number(row.booking.totalAmount),
        gstAmount: Number(row.booking.gstAmount),
        totalWithGst: Number(row.booking.totalWithGst),
        insuranceAmount:
          row.booking.insuranceAmount !== null && row.booking.insuranceAmount !== undefined
            ? Number(row.booking.insuranceAmount)
            : null,
      },
      financials: row.fin
        ? {
            localShifting85: Number(row.fin.localShifting85),
            localTds1: Number(row.fin.localTds1),
            localNetPayable: Number(row.fin.localNetPayable),
            lineShifting80: Number(row.fin.lineShifting80),
            lineTds1: Number(row.fin.lineTds1),
            lineNetPayable: Number(row.fin.lineNetPayable),
            packyatraRevenue15: Number(row.fin.packyatraRevenue15),
            packyatraRevenue20: Number(row.fin.packyatraRevenue20),
            grossVendorShare: Number(row.fin.grossVendorShare),
            tdsAmount: Number(row.fin.tdsAmount),
            netVendorPayable: Number(row.fin.netVendorPayable),
            packyatraRevenue: Number(row.fin.packyatraRevenue),
          }
        : null,
      tokenPayments: tokens,
      vendorPayments: vPayments,
      tdsRecord: tds || null,
    });
  } catch (error) {
    console.error('Error fetching booking detail:', error);
    res.status(500).json({ error: 'Failed to load booking details.' });
  }
});

// POST /api/bookings - Create booking inside transaction
bookingsRouter.post('/', requirePermission('canEditBookings'), async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const customerName = String(body.customerName || '').trim();
    const shiftingDate = normalizeIncomingDate(body.shiftingDate);
    const shiftingFrom = String(body.shiftingFrom || '').trim();
    const shiftingTo = String(body.shiftingTo || '').trim();
    const shiftingType = String(body.shiftingType || '').trim() as ShiftingType;
    const gstPercentage = Number(body.gstPercentage);
    const totalAmount = Number(body.totalAmount);
    const vendorId = Number(body.vendorId);
    const remarks = String(body.remarks || '').trim();
    const parsedInsurance = parseOptionalAmount(body.insuranceAmount);
    if (parsedInsurance.error) {
      res.status(400).json({ error: parsedInsurance.error });
      return;
    }
    const insuranceAmount = parsedInsurance.value;

    if (!customerName) {
      res.status(400).json({ error: 'Customer Name is required.' });
      return;
    }
    if (!shiftingDate) {
      res.status(400).json({ error: 'Valid Shifting Date (YYYY-MM-DD or DD-MM-YYYY) is required.' });
      return;
    }
    if (!shiftingFrom || !shiftingTo) {
      res.status(400).json({ error: 'Shifting From and Shifting To locations are required.' });
      return;
    }
    if (!Number.isInteger(vendorId) || vendorId <= 0) {
      res.status(400).json({ error: 'A valid Vendor must be selected.' });
      return;
    }

    const [vendor] = (await db.select().from(vendors).where(eq(vendors.id, vendorId))) as any[];
    if (!vendor) {
      res.status(404).json({ error: 'Selected vendor does not exist.' });
      return;
    }

    const settings = await getCalculationSettingsFromDb();
    let calc;
    try {
      calc = calculateBookingFinancials(
        { totalAmount, gstPercentage, shiftingType, shiftingDate },
        settings,
      );
    } catch (calcErr: any) {
      res.status(400).json({ error: calcErr.message || 'Invalid financial parameters.' });
      return;
    }

    const actor = req.appUser!.email;
    const actorRole = req.appUser!.roleName;
    const { serialNo, bookingNumber } = await getNextSerialAndBookingNumber();

    const created = await db.transaction(async (tx) => {
      const [cust] = await tx
        .insert(customers)
        .values({
          name: customerName,
          city: shiftingFrom,
          createdBy: actor,
          modifiedBy: actor,
        })
        .returning();

      const [newBooking] = await tx
        .insert(bookings)
        .values({
          serialNo,
          bookingNumber,
          customerId: cust.id,
          customerName,
          shiftingDate,
          shiftingFrom,
          shiftingTo,
          gstPercentage: calc.gstPercentage.toFixed(2),
          shiftingType: calc.shiftingType,
          totalAmount: calc.baseAmount.toFixed(2),
          gstAmount: calc.gstAmount.toFixed(2),
          totalWithGst: calc.totalWithGst.toFixed(2),
          insuranceAmount,
          vendorId: vendor.id,
          vendorName: vendor.vendorName,
          remarks,
          isDeleted: false,
          createdBy: actor,
          modifiedBy: actor,
        })
        .returning();

      await tx.insert(bookingFinancials).values({
        bookingId: newBooking.id,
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
        createdBy: actor,
        modifiedBy: actor,
      });

      await tx.insert(tdsRecords).values({
        bookingId: newBooking.id,
        vendorId: vendor.id,
        shiftingType: calc.shiftingType,
        grossVendorShare: calc.grossVendorShare.toFixed(2),
        tdsPercentage: calc.tdsPercentage.toFixed(2),
        tdsAmount: calc.tdsAmount.toFixed(2),
        financialYear: calc.financialYear,
        paymentStatus: 'Accrued',
        createdBy: actor,
        modifiedBy: actor,
      });

      return newBooking;
    });

    await logAudit({
      entityType: 'Booking',
      entityId: created.id,
      action: 'CREATE',
      actorEmail: actor,
      actorRole,
      details: `Created booking ${created.bookingNumber} for ${customerName} (${shiftingType}, Base ₹${calc.baseAmount})`,
    });

    res.status(201).json({ booking: created, calculations: calc });
  } catch (error) {
    console.error('Error creating booking:', error);
    res.status(500).json({ error: 'Failed to save booking.' });
  }
});

// PUT /api/bookings/:id - Update & recalculate booking inside transaction
bookingsRouter.put('/:id', requirePermission('canEditBookings'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid booking ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.isDeleted, false)));

    if (!existing) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const body = req.body || {};
    const customerName = String(body.customerName ?? existing.customerName).trim();
    const shiftingDate = normalizeIncomingDate(body.shiftingDate ?? existing.shiftingDate);
    const shiftingFrom = String(body.shiftingFrom ?? existing.shiftingFrom).trim();
    const shiftingTo = String(body.shiftingTo ?? existing.shiftingTo).trim();
    const shiftingType = String(body.shiftingType ?? existing.shiftingType).trim() as ShiftingType;
    const gstPercentage = Number(body.gstPercentage ?? existing.gstPercentage);
    const totalAmount = Number(body.totalAmount ?? existing.totalAmount);
    const vendorId = Number(body.vendorId ?? existing.vendorId);
    const remarks = String(body.remarks ?? existing.remarks).trim();
    const parsedInsurance: { value: string | null; error?: string } =
      body.insuranceAmount !== undefined
        ? parseOptionalAmount(body.insuranceAmount)
        : { value: existing.insuranceAmount ?? null };
    if (parsedInsurance.error) {
      res.status(400).json({ error: parsedInsurance.error });
      return;
    }
    const insuranceAmount = parsedInsurance.value;

    if (!customerName || !shiftingDate || !shiftingFrom || !shiftingTo) {
      res.status(400).json({ error: 'Customer name, shifting date, origin, and destination are required.' });
      return;
    }

    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, vendorId));
    if (!vendor) {
      res.status(404).json({ error: 'Selected vendor not found.' });
      return;
    }

    const settings = await getCalculationSettingsFromDb();
    let calc;
    try {
      calc = calculateBookingFinancials(
        { totalAmount, gstPercentage, shiftingType, shiftingDate },
        settings,
      );
    } catch (calcErr: any) {
      res.status(400).json({ error: calcErr.message || 'Invalid calculation inputs.' });
      return;
    }

    const actor = req.appUser!.email;
    const actorRole = req.appUser!.roleName;

    const updated = await db.transaction(async (tx) => {
      const [updBooking] = await tx
        .update(bookings)
        .set({
          customerName,
          shiftingDate,
          shiftingFrom,
          shiftingTo,
          gstPercentage: calc.gstPercentage.toFixed(2),
          shiftingType: calc.shiftingType,
          totalAmount: calc.baseAmount.toFixed(2),
          gstAmount: calc.gstAmount.toFixed(2),
          totalWithGst: calc.totalWithGst.toFixed(2),
          insuranceAmount,
          vendorId: vendor.id,
          vendorName: vendor.vendorName,
          remarks,
          modifiedDate: new Date(),
          modifiedBy: actor,
        })
        .where(eq(bookings.id, id))
        .returning();

      await tx
        .update(bookingFinancials)
        .set({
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
          modifiedDate: new Date(),
          modifiedBy: actor,
        })
        .where(eq(bookingFinancials.bookingId, id));

      await tx
        .update(tdsRecords)
        .set({
          vendorId: vendor.id,
          shiftingType: calc.shiftingType,
          grossVendorShare: calc.grossVendorShare.toFixed(2),
          tdsPercentage: calc.tdsPercentage.toFixed(2),
          tdsAmount: calc.tdsAmount.toFixed(2),
          financialYear: calc.financialYear,
          modifiedDate: new Date(),
          modifiedBy: actor,
        })
        .where(eq(tdsRecords.bookingId, id));

      return updBooking;
    });

    await logAudit({
      entityType: 'Booking',
      entityId: id,
      action: 'UPDATE',
      actorEmail: actor,
      actorRole,
      details: `Updated booking ${existing.bookingNumber} (Base ₹${calc.baseAmount}, ${shiftingType}, GST ${calc.gstPercentage}%)`,
    });

    res.json({ booking: updated, calculations: calc });
  } catch (error) {
    console.error('Error updating booking:', error);
    res.status(500).json({ error: 'Failed to update booking.' });
  }
});

// DELETE /api/bookings/:id - Soft delete
bookingsRouter.delete('/:id', requirePermission('canDeleteBookings'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid booking ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.isDeleted, false)));

    if (!existing) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const actor = req.appUser!.email;
    await db
      .update(bookings)
      .set({
        isDeleted: true,
        modifiedDate: new Date(),
        modifiedBy: actor,
      })
      .where(eq(bookings.id, id));

    await logAudit({
      entityType: 'Booking',
      entityId: id,
      action: 'SOFT_DELETE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Soft deleted booking ${existing.bookingNumber} (${existing.customerName})`,
    });

    res.json({ message: 'Booking deleted successfully.', id });
  } catch (error) {
    console.error('Error deleting booking:', error);
    res.status(500).json({ error: 'Failed to delete booking.' });
  }
});

// POST /api/bookings/import - Validate & import Excel MIS rows with backend recalculation
bookingsRouter.post(
  '/import',
  requirePermission('canEditBookings', 'canManagePayments'),
  async (req: AuthRequest, res) => {
    try {
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      const autoCreateVendors = Boolean(req.body?.autoCreateVendors);

      if (rows.length === 0) {
        res.status(400).json({ error: 'No rows supplied for import.' });
        return;
      }
      if (rows.length > 1000) {
        res.status(400).json({ error: 'Maximum 1,000 rows per import batch.' });
        return;
      }

      const settings = await getCalculationSettingsFromDb();
      const existingVendors = (await db.select().from(vendors)) as any[];
      const vendorByName = new Map(
        existingVendors.map((v: any) => [v.vendorName.trim().toLowerCase(), v]),
      );

      const existingBookings = await db
        .select({
          customerName: bookings.customerName,
          shiftingDate: bookings.shiftingDate,
          shiftingFrom: bookings.shiftingFrom,
          shiftingTo: bookings.shiftingTo,
          totalAmount: bookings.totalAmount,
        })
        .from(bookings)
        .where(eq(bookings.isDeleted, false));

      const dedupSet = new Set(
        existingBookings.map(
          (b) =>
            `${b.customerName.trim().toLowerCase()}|${b.shiftingDate}|${b.shiftingFrom.trim().toLowerCase()}|${b.shiftingTo.trim().toLowerCase()}|${Number(b.totalAmount).toFixed(2)}`,
        ),
      );

      const maxSerialRes = await db
        .select({ maxSerial: sql<number>`COALESCE(MAX(${bookings.serialNo}), 0)` })
        .from(bookings);
      let nextSerial = Number(maxSerialRes[0]?.maxSerial || 0);

      const actor = req.appUser!.email;
      const errors: Array<{ rowNumber: number; customerName: string; reason: string; rawRow: unknown }> = [];
      let importedCount = 0;

      for (let i = 0; i < rows.length; i++) {
        const raw = rows[i] || {};
        const rowNumber = Number(raw.rowNumber || i + 2);
        const customerName = String(raw.customerName || '').trim();
        const shiftingDate = normalizeIncomingDate(raw.shiftingDate);
        const shiftingFrom = String(raw.shiftingFrom || '').trim();
        const shiftingTo = String(raw.shiftingTo || '').trim();
        const gstRaw = String(raw.gstPercentage ?? '').replace('%', '').trim();
        const gstPercentage = Number(gstRaw);
        const rawType = String(raw.shiftingType || '').trim().toLowerCase();
        const shiftingType: ShiftingType | '' =
          rawType === 'local' ? 'Local' : rawType === 'line' ? 'Line' : '';
        const totalAmount = Number(String(raw.totalAmount ?? '').replace(/[₹,\s]/g, ''));
        const vendorNameInput = String(raw.vendorName || '').trim();
        const remarks = String(raw.remarks || '').trim();
        const parsedInsurance = parseOptionalAmount(raw.insuranceAmount);

        const rowIssues: string[] = [];
        if (!customerName) rowIssues.push('Missing Customer Name');
        if (!shiftingDate) rowIssues.push('Invalid or missing Shifting Date');
        if (!shiftingFrom) rowIssues.push('Missing Shifting From');
        if (!shiftingTo) rowIssues.push('Missing Shifting To');
        if (!shiftingType) rowIssues.push('Shifting Type must be Local or Line');
        if (!Number.isFinite(gstPercentage) || !settings.allowedGstRates.includes(gstPercentage)) {
          rowIssues.push(`GST % must be one of ${settings.allowedGstRates.join(', ')}`);
        }
        if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
          rowIssues.push('Total Amount must be greater than 0');
        }
        if (parsedInsurance.error) {
          rowIssues.push(parsedInsurance.error);
        }
        if (!vendorNameInput) {
          rowIssues.push('Missing Vendor Name');
        }

        if (rowIssues.length > 0) {
          errors.push({
            rowNumber,
            customerName: customerName || '(Blank)',
            reason: rowIssues.join('; '),
            rawRow: raw,
          });
          continue;
        }

        const dedupKey = `${customerName.toLowerCase()}|${shiftingDate}|${shiftingFrom.toLowerCase()}|${shiftingTo.toLowerCase()}|${round2(totalAmount).toFixed(2)}`;
        if (dedupSet.has(dedupKey)) {
          errors.push({
            rowNumber,
            customerName,
            reason: 'Duplicate booking detected (matching Customer, Date, Route, and Base Amount)',
            rawRow: raw,
          });
          continue;
        }

        let vendor = vendorByName.get(vendorNameInput.toLowerCase());
        if (!vendor) {
          if (autoCreateVendors) {
            const [createdVendor] = await db
              .insert(vendors)
              .values({
                vendorName: vendorNameInput,
                vendorType: shiftingType === 'Local' ? 'Local' : 'Line',
                status: 'Active',
                createdBy: actor,
                modifiedBy: actor,
              })
              .returning();
            vendor = createdVendor;
            vendorByName.set(vendorNameInput.toLowerCase(), vendor);
          } else {
            errors.push({
              rowNumber,
              customerName,
              reason: `Vendor "${vendorNameInput}" does not exist in Vendor Master`,
              rawRow: raw,
            });
            continue;
          }
        }

        const calc = calculateBookingFinancials(
          {
            totalAmount,
            gstPercentage,
            shiftingType: shiftingType as ShiftingType,
            shiftingDate: shiftingDate!,
          },
          settings,
        );

        nextSerial += 1;
        const bookingNumber = `PY-${new Date().getFullYear()}-${String(nextSerial).padStart(4, '0')}`;

        await db.transaction(async (tx) => {
          const [cust] = (await tx
            .insert(customers)
            .values({
              name: customerName,
              city: shiftingFrom,
              createdBy: actor,
              modifiedBy: actor,
            })
            .returning()) as any[];

          const [createdBooking] = (await tx
            .insert(bookings)
            .values({
              serialNo: nextSerial,
              bookingNumber,
              customerId: cust?.id,
              customerName,
              shiftingDate: shiftingDate!,
              shiftingFrom,
              shiftingTo,
              gstPercentage: calc.gstPercentage.toFixed(2),
              shiftingType: calc.shiftingType,
              totalAmount: calc.baseAmount.toFixed(2),
              gstAmount: calc.gstAmount.toFixed(2),
              totalWithGst: calc.totalWithGst.toFixed(2),
              insuranceAmount: parsedInsurance.value,
              vendorId: vendor!.id,
              vendorName: vendor!.vendorName,
              remarks,
              isDeleted: false,
              createdBy: actor,
              modifiedBy: actor,
            })
            .returning()) as any[];

          await tx.insert(bookingFinancials).values({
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
            createdBy: actor,
            modifiedBy: actor,
          });

          await tx.insert(tdsRecords).values({
            bookingId: createdBooking.id,
            vendorId: vendor!.id,
            shiftingType: calc.shiftingType,
            grossVendorShare: calc.grossVendorShare.toFixed(2),
            tdsPercentage: calc.tdsPercentage.toFixed(2),
            tdsAmount: calc.tdsAmount.toFixed(2),
            financialYear: calc.financialYear,
            paymentStatus: 'Accrued',
            createdBy: actor,
            modifiedBy: actor,
          });
        });

        dedupSet.add(dedupKey);
        importedCount += 1;
      }

      await logAudit({
        entityType: 'ExcelImport',
        entityId: Date.now(),
        action: 'IMPORT',
        actorEmail: actor,
        actorRole: req.appUser!.roleName,
        details: `Imported ${importedCount} bookings, rejected ${errors.length} invalid/duplicate rows`,
      });

      res.json({
        importedCount,
        errorCount: errors.length,
        errors,
      });
    } catch (error) {
      console.error('Excel import error:', error);
      res.status(500).json({ error: 'Failed to process Excel import.' });
    }
  },
);
