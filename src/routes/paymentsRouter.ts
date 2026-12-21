import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  bookingFinancials,
  bookings,
  tokenPayments,
  tokenRefunds,
  vendorPayments,
} from '../db/schema.ts';
import { logAudit } from '../db/seedAndBootstrap.ts';
import { requirePermission, type AuthRequest } from '../middleware/auth.ts';
import { round2 } from '../services/calculationService.ts';
import { normalizeIncomingDate } from '../utils/dateRange.ts';

export const paymentsRouter = Router();

// ==================== TOKEN PAYMENTS ====================

// GET /api/token-payments
paymentsRouter.get('/token-payments', async (_req: AuthRequest, res) => {
  try {
    const activeBookings = await db
      .select()
      .from(bookings)
      .where(eq(bookings.isDeleted, false))
      .orderBy(desc(bookings.shiftingDate));

    const allPayments = await db
      .select({
        payment: tokenPayments,
        bookingNumber: bookings.bookingNumber,
        customerName: bookings.customerName,
        shiftingDate: bookings.shiftingDate,
      })
      .from(tokenPayments)
      .innerJoin(bookings, eq(tokenPayments.bookingId, bookings.id))
      .where(eq(bookings.isDeleted, false))
      .orderBy(desc(tokenPayments.paymentDate), desc(tokenPayments.id));

    const allRefunds = await db
      .select({
        refund: tokenRefunds,
        bookingNumber: bookings.bookingNumber,
        customerName: bookings.customerName,
        shiftingDate: bookings.shiftingDate,
      })
      .from(tokenRefunds)
      .innerJoin(bookings, eq(tokenRefunds.bookingId, bookings.id))
      .where(eq(bookings.isDeleted, false))
      .orderBy(desc(tokenRefunds.refundDate), desc(tokenRefunds.id));

    const paidByBooking = new Map<number, number>();
    for (const row of allPayments) {
      const id = row.payment.bookingId;
      paidByBooking.set(id, round2((paidByBooking.get(id) || 0) + Number(row.payment.actualAmountReceived)));
    }

    const refundByBooking = new Map<number, number>();
    for (const row of allRefunds) {
      const id = row.refund.bookingId;
      refundByBooking.set(id, round2((refundByBooking.get(id) || 0) + Number(row.refund.refundAmount)));
    }

    const bookingSummaries = activeBookings.map((b) => {
      const received = paidByBooking.get(b.id) || 0;
      const refunded = refundByBooking.get(b.id) || 0;
      let status: 'Pending' | 'Paid' | 'Partially Refunded' | 'Refunded' = 'Pending';
      if (received <= 0 && refunded <= 0) {
        status = 'Pending';
      } else if (refunded > 0 && refunded >= received) {
        status = 'Refunded';
      } else if (refunded > 0) {
        status = 'Partially Refunded';
      } else {
        status = 'Paid';
      }

      return {
        bookingId: b.id,
        serialNo: b.serialNo,
        bookingNumber: b.bookingNumber,
        customerName: b.customerName,
        shiftingDate: b.shiftingDate,
        totalAmount: Number(b.totalAmount),
        actualTokenReceived: received,
        refundAmount: refunded,
        paymentStatus: status,
      };
    });

    const ledger = allPayments.map((r) => ({
      ...r.payment,
      actualAmountReceived: Number(r.payment.actualAmountReceived),
      bookingNumber: r.bookingNumber,
      customerName: r.customerName,
      shiftingDate: r.shiftingDate,
    }));

    const refundLedger = allRefunds.map((r) => ({
      ...r.refund,
      refundAmount: Number(r.refund.refundAmount),
      bookingNumber: r.bookingNumber,
      customerName: r.customerName,
      shiftingDate: r.shiftingDate,
    }));

    res.json({ bookingSummaries, ledger, refundLedger });
  } catch (error) {
    console.error('Error loading token payments:', error);
    res.status(500).json({ error: 'Failed to load token payment records.' });
  }
});

// POST /api/token-payments
paymentsRouter.post('/token-payments', requirePermission('canManagePayments'), async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const bookingId = Number(body.bookingId);
    const actualAmountReceived = Number(body.actualAmountReceived);
    const paymentDate = normalizeIncomingDate(body.paymentDate);
    const paymentMode = String(body.paymentMode || '').trim();
    const transactionReference = String(body.transactionReference || '').trim();
    const remarks = String(body.remarks || '').trim();

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      res.status(400).json({ error: 'Valid Booking must be selected.' });
      return;
    }
    if (!Number.isFinite(actualAmountReceived) || actualAmountReceived <= 0) {
      res.status(400).json({ error: 'Actual Amount Received must be greater than zero.' });
      return;
    }
    if (!paymentDate) {
      res.status(400).json({ error: 'Valid Payment Date is required.' });
      return;
    }
    if (!paymentMode) {
      res.status(400).json({ error: 'Payment Mode is required.' });
      return;
    }

    const [booking] = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.isDeleted, false)));
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const actor = req.appUser!.email;
    const [created] = await db
      .insert(tokenPayments)
      .values({
        bookingId,
        actualAmountReceived: round2(actualAmountReceived).toFixed(2),
        paymentDate,
        paymentMode,
        transactionReference,
        remarks,
        createdBy: actor,
        modifiedBy: actor,
      })
      .returning();

    await logAudit({
      entityType: 'TokenPayment',
      entityId: created.id,
      action: 'CREATE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Recorded token receipt ₹${round2(actualAmountReceived)} for ${booking.bookingNumber}`,
    });

    res.status(201).json({ payment: created });
  } catch (error) {
    console.error('Error recording token payment:', error);
    res.status(500).json({ error: 'Failed to record token payment.' });
  }
});

// PUT /api/token-payments/:id
paymentsRouter.put('/token-payments/:id', requirePermission('canManagePayments'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid token payment ID.' });
      return;
    }

    const [existing] = await db.select().from(tokenPayments).where(eq(tokenPayments.id, id));
    if (!existing) {
      res.status(404).json({ error: 'Token payment record not found.' });
      return;
    }

    const body = req.body || {};
    const actualAmountReceived = Number(body.actualAmountReceived ?? existing.actualAmountReceived);
    const paymentDate = normalizeIncomingDate(body.paymentDate ?? existing.paymentDate);
    const paymentMode = String(body.paymentMode ?? existing.paymentMode).trim();
    const transactionReference = String(body.transactionReference ?? existing.transactionReference).trim();
    const remarks = String(body.remarks ?? existing.remarks).trim();

    if (!Number.isFinite(actualAmountReceived) || actualAmountReceived <= 0) {
      res.status(400).json({ error: 'Actual Amount Received must be greater than zero.' });
      return;
    }
    if (!paymentDate || !paymentMode) {
      res.status(400).json({ error: 'Valid Payment Date and Payment Mode are required.' });
      return;
    }

    const actor = req.appUser!.email;
    const [updated] = await db
      .update(tokenPayments)
      .set({
        actualAmountReceived: round2(actualAmountReceived).toFixed(2),
        paymentDate,
        paymentMode,
        transactionReference,
        remarks,
        modifiedDate: new Date(),
        modifiedBy: actor,
      })
      .where(eq(tokenPayments.id, id))
      .returning();

    await logAudit({
      entityType: 'TokenPayment',
      entityId: id,
      action: 'UPDATE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Updated token receipt #${id} to ₹${round2(actualAmountReceived)}`,
    });

    res.json({ payment: updated });
  } catch (error) {
    console.error('Error updating token payment:', error);
    res.status(500).json({ error: 'Failed to update token payment.' });
  }
});

// ==================== TOKEN REFUNDS ====================

// POST /api/token-refunds
paymentsRouter.post('/token-refunds', requirePermission('canManagePayments'), async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const bookingId = Number(body.bookingId);
    const refundAmount = Number(body.refundAmount);
    const refundDate = normalizeIncomingDate(body.refundDate);
    const paymentMode = String(body.paymentMode || '').trim();
    const transactionReference = String(body.transactionReference || '').trim();
    const remarks = String(body.remarks || '').trim();

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      res.status(400).json({ error: 'Valid Booking must be selected.' });
      return;
    }
    if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
      res.status(400).json({ error: 'Refund Amount must be greater than zero.' });
      return;
    }
    if (!refundDate) {
      res.status(400).json({ error: 'Valid Refund Date is required.' });
      return;
    }
    if (!paymentMode) {
      res.status(400).json({ error: 'Payment Mode is required.' });
      return;
    }

    const [booking] = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.isDeleted, false)));
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const actor = req.appUser!.email;
    const [created] = await db
      .insert(tokenRefunds)
      .values({
        bookingId,
        refundAmount: round2(refundAmount).toFixed(2),
        refundDate,
        paymentMode,
        transactionReference,
        remarks,
        createdBy: actor,
        modifiedBy: actor,
      })
      .returning();

    await logAudit({
      entityType: 'TokenRefund',
      entityId: created.id,
      action: 'CREATE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Recorded refund ₹${round2(refundAmount)} for ${booking.bookingNumber}`,
    });

    res.status(201).json({ refund: created });
  } catch (error) {
    console.error('Error recording token refund:', error);
    res.status(500).json({ error: 'Failed to record refund.' });
  }
});

// ==================== VENDOR PAYMENTS ====================

// GET /api/vendor-payments
paymentsRouter.get('/vendor-payments', async (_req: AuthRequest, res) => {
  try {
    const activeBookings = await db
      .select({
        booking: bookings,
        fin: bookingFinancials,
      })
      .from(bookings)
      .leftJoin(bookingFinancials, eq(bookings.id, bookingFinancials.bookingId))
      .where(eq(bookings.isDeleted, false))
      .orderBy(desc(bookings.shiftingDate));

    const allPayments = await db
      .select({
        payment: vendorPayments,
        bookingNumber: bookings.bookingNumber,
        customerName: bookings.customerName,
        vendorName: bookings.vendorName,
        shiftingType: bookings.shiftingType,
        shiftingDate: bookings.shiftingDate,
      })
      .from(vendorPayments)
      .innerJoin(bookings, eq(vendorPayments.bookingId, bookings.id))
      .where(eq(bookings.isDeleted, false))
      .orderBy(desc(vendorPayments.paymentDate), desc(vendorPayments.id));

    const paidByBooking = new Map<number, number>();
    for (const row of allPayments) {
      const bId = row.payment.bookingId;
      paidByBooking.set(bId, round2((paidByBooking.get(bId) || 0) + Number(row.payment.amountPaid)));
    }

    const payableSummaries = activeBookings.map(({ booking: b, fin }) => {
      const grossVendorShare = Number(fin?.grossVendorShare || 0);
      const tdsAmount = Number(fin?.tdsAmount || 0);
      const netPayable = Number(fin?.netVendorPayable || 0);
      const totalPaid = paidByBooking.get(b.id) || 0;
      const outstanding = Math.max(0, round2(netPayable - totalPaid));
      const paymentStatus =
        totalPaid <= 0 ? 'Pending' : totalPaid >= netPayable ? 'Paid' : 'Partially Paid';

      return {
        bookingId: b.id,
        bookingNumber: b.bookingNumber,
        customerName: b.customerName,
        shiftingDate: b.shiftingDate,
        shiftingType: b.shiftingType,
        vendorId: b.vendorId,
        vendorName: b.vendorName,
        totalAmount: Number(b.totalAmount),
        localShifting85: Number(fin?.localShifting85 || 0),
        localTds1: Number(fin?.localTds1 || 0),
        localNetPayable: Number(fin?.localNetPayable || 0),
        lineShifting80: Number(fin?.lineShifting80 || 0),
        lineTds1: Number(fin?.lineTds1 || 0),
        lineNetPayable: Number(fin?.lineNetPayable || 0),
        grossVendorShare,
        tdsAmount,
        netPayable,
        amountPaid: totalPaid,
        outstanding,
        paymentStatus,
      };
    });

    const ledger = allPayments.map((r) => ({
      ...r.payment,
      grossVendorShare: Number(r.payment.grossVendorShare),
      tdsAmount: Number(r.payment.tdsAmount),
      netPayable: Number(r.payment.netPayable),
      amountPaid: Number(r.payment.amountPaid),
      bookingNumber: r.bookingNumber,
      customerName: r.customerName,
      vendorName: r.vendorName,
      shiftingType: r.shiftingType,
      shiftingDate: r.shiftingDate,
    }));

    res.json({ payableSummaries, ledger });
  } catch (error) {
    console.error('Error loading vendor payments:', error);
    res.status(500).json({ error: 'Failed to load vendor payments.' });
  }
});

// POST /api/vendor-payments
paymentsRouter.post('/vendor-payments', requirePermission('canManagePayments'), async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const bookingId = Number(body.bookingId);
    const amountPaid = Number(body.amountPaid);
    const isAuthorizedAdjustment = Boolean(body.isAuthorizedAdjustment);
    const paymentDate = normalizeIncomingDate(body.paymentDate);
    const paymentMode = String(body.paymentMode || '').trim();
    const transactionReference = String(body.transactionReference || '').trim();
    const remarks = String(body.remarks || '').trim();

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      res.status(400).json({ error: 'Valid Booking reference is required.' });
      return;
    }
    if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
      res.status(400).json({ error: 'Amount Paid must be greater than zero.' });
      return;
    }
    if (!paymentDate || !paymentMode) {
      res.status(400).json({ error: 'Payment Date and Payment Mode are required.' });
      return;
    }

    const [row] = await db
      .select({
        booking: bookings,
        fin: bookingFinancials,
      })
      .from(bookings)
      .leftJoin(bookingFinancials, eq(bookings.id, bookingFinancials.bookingId))
      .where(and(eq(bookings.id, bookingId), eq(bookings.isDeleted, false)));

    if (!row || !row.fin) {
      res.status(404).json({ error: 'Booking or financial breakdown not found.' });
      return;
    }

    const netPayable = Number(row.fin.netVendorPayable);
    const existingPayments = await db
      .select()
      .from(vendorPayments)
      .where(eq(vendorPayments.bookingId, bookingId));

    const alreadyPaid = existingPayments.reduce((sum, p) => round2(sum + Number(p.amountPaid)), 0);
    const remaining = Math.max(0, round2(netPayable - alreadyPaid));
    const roundedAmount = round2(amountPaid);

    if (roundedAmount > remaining && !isAuthorizedAdjustment) {
      res.status(400).json({
        error: `Payment of ₹${roundedAmount.toFixed(2)} exceeds remaining Net Vendor Payable of ₹${remaining.toFixed(2)}. Enable Authorized Adjustment with remarks if intentional.`,
      });
      return;
    }
    if (isAuthorizedAdjustment && !remarks) {
      res.status(400).json({ error: 'Remarks are mandatory when recording an Authorized Adjustment.' });
      return;
    }

    const newTotalPaid = round2(alreadyPaid + roundedAmount);
    const paymentStatus = newTotalPaid >= netPayable ? 'Paid' : 'Partially Paid';
    const actor = req.appUser!.email;

    const [created] = await db
      .insert(vendorPayments)
      .values({
        bookingId,
        vendorId: row.booking.vendorId,
        grossVendorShare: row.fin.grossVendorShare,
        tdsAmount: row.fin.tdsAmount,
        netPayable: row.fin.netVendorPayable,
        amountPaid: roundedAmount.toFixed(2),
        isAuthorizedAdjustment,
        paymentDate,
        paymentMode,
        transactionReference,
        paymentStatus,
        remarks,
        createdBy: actor,
        modifiedBy: actor,
      })
      .returning();

    await logAudit({
      entityType: 'VendorPayment',
      entityId: created.id,
      action: 'CREATE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Paid ₹${roundedAmount} to ${row.booking.vendorName} for ${row.booking.bookingNumber} (${paymentStatus})`,
    });

    res.status(201).json({ payment: created });
  } catch (error) {
    console.error('Error recording vendor payment:', error);
    res.status(500).json({ error: 'Failed to record vendor payment.' });
  }
});

// PUT /api/vendor-payments/:id
paymentsRouter.put('/vendor-payments/:id', requirePermission('canManagePayments'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid vendor payment ID.' });
      return;
    }

    const [existing] = await db.select().from(vendorPayments).where(eq(vendorPayments.id, id));
    if (!existing) {
      res.status(404).json({ error: 'Vendor payment record not found.' });
      return;
    }

    const body = req.body || {};
    const amountPaid = Number(body.amountPaid ?? existing.amountPaid);
    const isAuthorizedAdjustment =
      body.isAuthorizedAdjustment !== undefined
        ? Boolean(body.isAuthorizedAdjustment)
        : existing.isAuthorizedAdjustment;
    const paymentDate = normalizeIncomingDate(body.paymentDate ?? existing.paymentDate);
    const paymentMode = String(body.paymentMode ?? existing.paymentMode).trim();
    const transactionReference = String(body.transactionReference ?? existing.transactionReference).trim();
    const remarks = String(body.remarks ?? existing.remarks).trim();

    if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
      res.status(400).json({ error: 'Amount Paid must be greater than zero.' });
      return;
    }
    if (!paymentDate || !paymentMode) {
      res.status(400).json({ error: 'Payment Date and Payment Mode are required.' });
      return;
    }

    const otherPayments = await db
      .select()
      .from(vendorPayments)
      .where(eq(vendorPayments.bookingId, existing.bookingId));

    const otherPaid = otherPayments
      .filter((p) => p.id !== id)
      .reduce((sum, p) => round2(sum + Number(p.amountPaid)), 0);
    const netPayable = Number(existing.netPayable);
    const remaining = Math.max(0, round2(netPayable - otherPaid));
    const roundedAmount = round2(amountPaid);

    if (roundedAmount > remaining && !isAuthorizedAdjustment) {
      res.status(400).json({
        error: `Updated amount ₹${roundedAmount.toFixed(2)} exceeds remaining Net Payable ₹${remaining.toFixed(2)}.`,
      });
      return;
    }

    const newTotalPaid = round2(otherPaid + roundedAmount);
    const paymentStatus = newTotalPaid >= netPayable ? 'Paid' : 'Partially Paid';
    const actor = req.appUser!.email;

    const [updated] = await db
      .update(vendorPayments)
      .set({
        amountPaid: roundedAmount.toFixed(2),
        isAuthorizedAdjustment,
        paymentDate,
        paymentMode,
        transactionReference,
        paymentStatus,
        remarks,
        modifiedDate: new Date(),
        modifiedBy: actor,
      })
      .where(eq(vendorPayments.id, id))
      .returning();

    await logAudit({
      entityType: 'VendorPayment',
      entityId: id,
      action: 'UPDATE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Updated vendor payment #${id} to ₹${roundedAmount} (${paymentStatus})`,
    });

    res.json({ payment: updated });
  } catch (error) {
    console.error('Error updating vendor payment:', error);
    res.status(500).json({ error: 'Failed to update vendor payment.' });
  }
});
