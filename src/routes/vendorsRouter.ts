import { Router } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  bookingFinancials,
  bookings,
  tdsRecords,
  vendorPayments,
  vendors,
} from '../db/schema.ts';
import { logAudit } from '../db/seedAndBootstrap.ts';
import { requirePermission, type AuthRequest } from '../middleware/auth.ts';
import { round2 } from '../services/calculationService.ts';

export const vendorsRouter = Router();

// GET /api/vendors - List vendors with aggregated financials
vendorsRouter.get('/', async (_req: AuthRequest, res) => {
  try {
    const allVendors = await db.select().from(vendors).orderBy(asc(vendors.vendorName));
    const activeBookings = await db
      .select({
        booking: bookings,
        fin: bookingFinancials,
      })
      .from(bookings)
      .leftJoin(bookingFinancials, eq(bookings.id, bookingFinancials.bookingId))
      .where(eq(bookings.isDeleted, false));

    const allPayments = await db.select().from(vendorPayments);

    const statsMap = new Map<
      number,
      {
        bookingCount: number;
        totalBaseAmount: number;
        grossVendorShare: number;
        totalTds: number;
        localNetPayable: number;
        lineNetPayable: number;
        netPayable: number;
        totalPaid: number;
      }
    >();

    for (const { booking: b, fin } of activeBookings) {
      const s = statsMap.get(b.vendorId) || {
        bookingCount: 0,
        totalBaseAmount: 0,
        grossVendorShare: 0,
        totalTds: 0,
        localNetPayable: 0,
        lineNetPayable: 0,
        netPayable: 0,
        totalPaid: 0,
      };
      s.bookingCount += 1;
      s.totalBaseAmount = round2(s.totalBaseAmount + Number(b.totalAmount));
      s.grossVendorShare = round2(s.grossVendorShare + Number(fin?.grossVendorShare || 0));
      s.totalTds = round2(s.totalTds + Number(fin?.tdsAmount || 0));
      s.localNetPayable = round2(s.localNetPayable + Number(fin?.localNetPayable || 0));
      s.lineNetPayable = round2(s.lineNetPayable + Number(fin?.lineNetPayable || 0));
      s.netPayable = round2(s.netPayable + Number(fin?.netVendorPayable || 0));
      statsMap.set(b.vendorId, s);
    }

    for (const vp of allPayments) {
      const s = statsMap.get(vp.vendorId);
      if (s) {
        s.totalPaid = round2(s.totalPaid + Number(vp.amountPaid));
      }
    }

    const items = allVendors.map((v) => {
      const s = statsMap.get(v.id) || {
        bookingCount: 0,
        totalBaseAmount: 0,
        grossVendorShare: 0,
        totalTds: 0,
        localNetPayable: 0,
        lineNetPayable: 0,
        netPayable: 0,
        totalPaid: 0,
      };
      return {
        ...v,
        bookingCount: s.bookingCount,
        totalBaseAmount: s.totalBaseAmount,
        grossVendorShare: s.grossVendorShare,
        totalTds: s.totalTds,
        localNetPayable: s.localNetPayable,
        lineNetPayable: s.lineNetPayable,
        netPayable: s.netPayable,
        totalPaid: s.totalPaid,
        outstandingPayable: Math.max(0, round2(s.netPayable - s.totalPaid)),
      };
    });

    res.json({ items });
  } catch (error) {
    console.error('Error listing vendors:', error);
    res.status(500).json({ error: 'Failed to load vendors.' });
  }
});

// GET /api/vendors/:id - Vendor details with bookings, TDS, and payment history
vendorsRouter.get('/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid vendor ID.' });
      return;
    }

    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, id));
    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }

    const vendorBookings = await db
      .select({
        booking: bookings,
        fin: bookingFinancials,
      })
      .from(bookings)
      .leftJoin(bookingFinancials, eq(bookings.id, bookingFinancials.bookingId))
      .where(and(eq(bookings.vendorId, id), eq(bookings.isDeleted, false)))
      .orderBy(desc(bookings.shiftingDate));

    const payments = await db
      .select({
        payment: vendorPayments,
        bookingNumber: bookings.bookingNumber,
        customerName: bookings.customerName,
      })
      .from(vendorPayments)
      .innerJoin(bookings, eq(vendorPayments.bookingId, bookings.id))
      .where(eq(vendorPayments.vendorId, id))
      .orderBy(desc(vendorPayments.paymentDate));

    const tds = await db
      .select({
        tds: tdsRecords,
        bookingNumber: bookings.bookingNumber,
        customerName: bookings.customerName,
        shiftingDate: bookings.shiftingDate,
      })
      .from(tdsRecords)
      .innerJoin(bookings, eq(tdsRecords.bookingId, bookings.id))
      .where(and(eq(tdsRecords.vendorId, id), eq(bookings.isDeleted, false)))
      .orderBy(desc(bookings.shiftingDate));

    res.json({
      vendor,
      bookings: vendorBookings.map(({ booking: b, fin }) => ({
        id: b.id,
        serialNo: b.serialNo,
        bookingNumber: b.bookingNumber,
        customerName: b.customerName,
        shiftingDate: b.shiftingDate,
        shiftingFrom: b.shiftingFrom,
        shiftingTo: b.shiftingTo,
        shiftingType: b.shiftingType,
        totalAmount: Number(b.totalAmount),
        localShifting85: Number(fin?.localShifting85 || 0),
        localTds1: Number(fin?.localTds1 || 0),
        localNetPayable: Number(fin?.localNetPayable || 0),
        lineShifting80: Number(fin?.lineShifting80 || 0),
        lineTds1: Number(fin?.lineTds1 || 0),
        lineNetPayable: Number(fin?.lineNetPayable || 0),
        grossVendorShare: Number(fin?.grossVendorShare || 0),
        tdsAmount: Number(fin?.tdsAmount || 0),
        netVendorPayable: Number(fin?.netVendorPayable || 0),
      })),
      payments: payments.map((p) => ({
        ...p.payment,
        grossVendorShare: Number(p.payment.grossVendorShare),
        tdsAmount: Number(p.payment.tdsAmount),
        netPayable: Number(p.payment.netPayable),
        amountPaid: Number(p.payment.amountPaid),
        bookingNumber: p.bookingNumber,
        customerName: p.customerName,
      })),
      tdsRecords: tds.map((t) => ({
        ...t.tds,
        grossVendorShare: Number(t.tds.grossVendorShare),
        tdsPercentage: Number(t.tds.tdsPercentage),
        tdsAmount: Number(t.tds.tdsAmount),
        bookingNumber: t.bookingNumber,
        customerName: t.customerName,
        shiftingDate: t.shiftingDate,
      })),
    });
  } catch (error) {
    console.error('Error fetching vendor details:', error);
    res.status(500).json({ error: 'Failed to load vendor details.' });
  }
});

// POST /api/vendors
vendorsRouter.post(
  '/',
  requirePermission('canEditBookings', 'canManagePayments'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body || {};
      const vendorName = String(body.vendorName || '').trim();
      if (!vendorName) {
        res.status(400).json({ error: 'Vendor Name is required.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(vendors)
        .where(eq(vendors.vendorName, vendorName));
      if (existing) {
        res.status(409).json({ error: `Vendor "${vendorName}" already exists.` });
        return;
      }

      const actor = req.appUser!.email;
      const [created] = await db
        .insert(vendors)
        .values({
          vendorName,
          contactPerson: String(body.contactPerson || '').trim(),
          mobileNumber: String(body.mobileNumber || '').trim(),
          emailAddress: String(body.emailAddress || '').trim(),
          address: String(body.address || '').trim(),
          gstNumber: String(body.gstNumber || '').trim().toUpperCase(),
          panNumber: String(body.panNumber || '').trim().toUpperCase(),
          bankAccountDetails: String(body.bankAccountDetails || '').trim(),
          ifscCode: String(body.ifscCode || '').trim().toUpperCase(),
          vendorType: ['Local', 'Line', 'Both'].includes(body.vendorType) ? body.vendorType : 'Both',
          status: body.status === 'Inactive' ? 'Inactive' : 'Active',
          createdBy: actor,
          modifiedBy: actor,
        })
        .returning();

      await logAudit({
        entityType: 'Vendor',
        entityId: created.id,
        action: 'CREATE',
        actorEmail: actor,
        actorRole: req.appUser!.roleName,
        details: `Created vendor ${created.vendorName}`,
      });

      res.status(201).json({ vendor: created });
    } catch (error) {
      console.error('Error creating vendor:', error);
      res.status(500).json({ error: 'Failed to create vendor.' });
    }
  },
);

// PUT /api/vendors/:id
vendorsRouter.put(
  '/:id',
  requirePermission('canEditBookings', 'canManagePayments'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid vendor ID.' });
        return;
      }

      const [existing] = await db.select().from(vendors).where(eq(vendors.id, id));
      if (!existing) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }

      const body = req.body || {};
      const vendorName = String(body.vendorName ?? existing.vendorName).trim();
      if (!vendorName) {
        res.status(400).json({ error: 'Vendor Name is required.' });
        return;
      }

      const actor = req.appUser!.email;
      const [updated] = await db
        .update(vendors)
        .set({
          vendorName,
          contactPerson: String(body.contactPerson ?? existing.contactPerson).trim(),
          mobileNumber: String(body.mobileNumber ?? existing.mobileNumber).trim(),
          emailAddress: String(body.emailAddress ?? existing.emailAddress).trim(),
          address: String(body.address ?? existing.address).trim(),
          gstNumber: String(body.gstNumber ?? existing.gstNumber).trim().toUpperCase(),
          panNumber: String(body.panNumber ?? existing.panNumber).trim().toUpperCase(),
          bankAccountDetails: String(body.bankAccountDetails ?? existing.bankAccountDetails).trim(),
          ifscCode: String(body.ifscCode ?? existing.ifscCode).trim().toUpperCase(),
          vendorType: ['Local', 'Line', 'Both'].includes(body.vendorType)
            ? body.vendorType
            : existing.vendorType,
          status: body.status === 'Inactive' ? 'Inactive' : 'Active',
          modifiedDate: new Date(),
          modifiedBy: actor,
        })
        .where(eq(vendors.id, id))
        .returning();

      // Keep denormalized vendorName in sync on bookings
      await db
        .update(bookings)
        .set({ vendorName: updated.vendorName })
        .where(eq(bookings.vendorId, id));

      await logAudit({
        entityType: 'Vendor',
        entityId: id,
        action: 'UPDATE',
        actorEmail: actor,
        actorRole: req.appUser!.roleName,
        details: `Updated vendor ${updated.vendorName}`,
      });

      res.json({ vendor: updated });
    } catch (error) {
      console.error('Error updating vendor:', error);
      res.status(500).json({ error: 'Failed to update vendor.' });
    }
  },
);

// DELETE /api/vendors/:id - Deactivates if bookings exist
vendorsRouter.delete('/:id', requirePermission('canDeleteBookings'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid vendor ID.' });
      return;
    }

    const linkedBookings = await db.select({ id: bookings.id }).from(bookings).where(eq(bookings.vendorId, id));
    const actor = req.appUser!.email;

    if (linkedBookings.length > 0) {
      await db
        .update(vendors)
        .set({ status: 'Inactive', modifiedDate: new Date(), modifiedBy: actor })
        .where(eq(vendors.id, id));
      await logAudit({
        entityType: 'Vendor',
        entityId: id,
        action: 'DEACTIVATE',
        actorEmail: actor,
        actorRole: req.appUser!.roleName,
        details: 'Deactivated vendor with existing booking history',
      });
      res.json({ message: 'Vendor marked Inactive because linked bookings exist.' });
      return;
    }

    await db.delete(vendors).where(eq(vendors.id, id));
    res.json({ message: 'Vendor deleted successfully.' });
  } catch (error) {
    console.error('Error deleting vendor:', error);
    res.status(500).json({ error: 'Failed to delete vendor.' });
  }
});
