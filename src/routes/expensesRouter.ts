import { Router } from 'express';
import { and, desc, eq, gte, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { otherExpenses } from '../db/schema.ts';
import { logAudit } from '../db/seedAndBootstrap.ts';
import { requirePermission, type AuthRequest } from '../middleware/auth.ts';
import { round2 } from '../services/calculationService.ts';
import { normalizeIncomingDate, resolveDateRange } from '../utils/dateRange.ts';

export const expensesRouter = Router();

// GET /api/expenses - List and summarize other expenses
expensesRouter.get('/', async (req: AuthRequest, res) => {
  try {
    const query = req.query as Record<string, unknown>;
    const conditions = [eq(otherExpenses.isDeleted, false)];

    const search = typeof query.search === 'string' ? query.search.trim() : '';
    if (search) {
      const pattern = `%${search}%`;
      const cond = or(
        sql`LOWER(${otherExpenses.title}) LIKE LOWER(${pattern})`,
        sql`LOWER(${otherExpenses.category}) LIKE LOWER(${pattern})`,
        sql`LOWER(${otherExpenses.paidTo}) LIKE LOWER(${pattern})`,
        sql`LOWER(${otherExpenses.referenceNumber}) LIKE LOWER(${pattern})`,
        sql`LOWER(${otherExpenses.remarks}) LIKE LOWER(${pattern})`,
      );
      if (cond) conditions.push(cond);
    }

    const category = typeof query.category === 'string' ? query.category.trim() : '';
    if (category && category !== 'all') {
      conditions.push(sql`LOWER(${otherExpenses.category}) = LOWER(${category})`);
    }

    const datePreset = typeof query.datePreset === 'string' ? query.datePreset : 'all';
    const fromDate = typeof query.fromDate === 'string' ? query.fromDate : undefined;
    const toDate = typeof query.toDate === 'string' ? query.toDate : undefined;
    const { startDate, endDate } = resolveDateRange(datePreset, fromDate, toDate);
    if (startDate) conditions.push(gte(otherExpenses.expenseDate, startDate));
    if (endDate) conditions.push(lte(otherExpenses.expenseDate, endDate));

    const rows = await db
      .select()
      .from(otherExpenses)
      .where(and(...conditions))
      .orderBy(desc(otherExpenses.expenseDate), desc(otherExpenses.id));

    let totalExpenses = 0;
    const categoryTotals = new Map<string, number>();

    const items = rows.map((r) => {
      const amount = Number(r.amount);
      totalExpenses = round2(totalExpenses + (Number.isFinite(amount) ? amount : 0));
      categoryTotals.set(r.category, round2((categoryTotals.get(r.category) || 0) + (Number.isFinite(amount) ? amount : 0)));
      return {
        ...r,
        amount: Number.isFinite(amount) ? amount : 0,
      };
    });

    const byCategory = Array.from(categoryTotals.entries())
      .map(([name, total]) => ({ category: name, total }))
      .sort((a, b) => b.total - a.total);

    res.json({
      items,
      summary: {
        totalExpenses,
        totalCount: items.length,
        byCategory,
      },
    });
  } catch (error) {
    console.error('Error loading other expenses:', error);
    res.status(500).json({ error: 'Failed to load other expenses.' });
  }
});

// POST /api/expenses - Create an other expense entry
expensesRouter.post('/', requirePermission('canManagePayments'), async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const expenseDate = normalizeIncomingDate(body.expenseDate);
    const category = String(body.category || '').trim();
    const title = String(body.title || '').trim();
    const amount = Number(String(body.amount ?? '').replace(/[₹,\s]/g, ''));
    const paymentMode = String(body.paymentMode || '').trim();
    const paidTo = String(body.paidTo || '').trim();
    const referenceNumber = String(body.referenceNumber || '').trim();
    const remarks = String(body.remarks || '').trim();

    if (!expenseDate) {
      res.status(400).json({ error: 'Valid Expense Date is required.' });
      return;
    }
    if (!category) {
      res.status(400).json({ error: 'Expense Category is required.' });
      return;
    }
    if (!title) {
      res.status(400).json({ error: 'Expense Title / Description is required.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Amount must be greater than zero.' });
      return;
    }
    if (!paymentMode) {
      res.status(400).json({ error: 'Payment Mode is required.' });
      return;
    }

    const actor = req.appUser!.email;
    const [created] = await db
      .insert(otherExpenses)
      .values({
        expenseDate,
        category,
        title,
        amount: round2(amount).toFixed(2),
        paymentMode,
        paidTo,
        referenceNumber,
        remarks,
        isDeleted: false,
        createdBy: actor,
        modifiedBy: actor,
      })
      .returning();

    await logAudit({
      entityType: 'OtherExpense',
      entityId: created.id,
      action: 'CREATE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Recorded expense "${title}" (${category}) of ₹${round2(amount)}`,
    });

    res.status(201).json({
      expense: {
        ...created,
        amount: Number(created.amount),
      },
    });
  } catch (error) {
    console.error('Error creating expense:', error);
    res.status(500).json({ error: 'Failed to save expense entry.' });
  }
});

// PUT /api/expenses/:id - Update an other expense entry
expensesRouter.put('/:id', requirePermission('canManagePayments'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid expense ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(otherExpenses)
      .where(and(eq(otherExpenses.id, id), eq(otherExpenses.isDeleted, false)));

    if (!existing) {
      res.status(404).json({ error: 'Expense entry not found.' });
      return;
    }

    const body = req.body || {};
    const expenseDate = normalizeIncomingDate(body.expenseDate ?? existing.expenseDate);
    const category = String(body.category ?? existing.category).trim();
    const title = String(body.title ?? existing.title).trim();
    const amount = Number(String(body.amount ?? existing.amount).replace(/[₹,\s]/g, ''));
    const paymentMode = String(body.paymentMode ?? existing.paymentMode).trim();
    const paidTo = String(body.paidTo ?? existing.paidTo).trim();
    const referenceNumber = String(body.referenceNumber ?? existing.referenceNumber).trim();
    const remarks = String(body.remarks ?? existing.remarks).trim();

    if (!expenseDate || !category || !title || !paymentMode) {
      res.status(400).json({ error: 'Date, Category, Description, and Payment Mode are required.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Amount must be greater than zero.' });
      return;
    }

    const actor = req.appUser!.email;
    const [updated] = await db
      .update(otherExpenses)
      .set({
        expenseDate,
        category,
        title,
        amount: round2(amount).toFixed(2),
        paymentMode,
        paidTo,
        referenceNumber,
        remarks,
        modifiedDate: new Date(),
        modifiedBy: actor,
      })
      .where(eq(otherExpenses.id, id))
      .returning();

    await logAudit({
      entityType: 'OtherExpense',
      entityId: id,
      action: 'UPDATE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Updated expense #${id} "${title}" (${category}) to ₹${round2(amount)}`,
    });

    res.json({
      expense: {
        ...updated,
        amount: Number(updated.amount),
      },
    });
  } catch (error) {
    console.error('Error updating expense:', error);
    res.status(500).json({ error: 'Failed to update expense entry.' });
  }
});

// DELETE /api/expenses/:id - Soft delete an other expense entry
expensesRouter.delete('/:id', requirePermission('canManagePayments'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid expense ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(otherExpenses)
      .where(and(eq(otherExpenses.id, id), eq(otherExpenses.isDeleted, false)));

    if (!existing) {
      res.status(404).json({ error: 'Expense entry not found.' });
      return;
    }

    const actor = req.appUser!.email;
    await db
      .update(otherExpenses)
      .set({
        isDeleted: true,
        modifiedDate: new Date(),
        modifiedBy: actor,
      })
      .where(eq(otherExpenses.id, id));

    await logAudit({
      entityType: 'OtherExpense',
      entityId: id,
      action: 'SOFT_DELETE',
      actorEmail: actor,
      actorRole: req.appUser!.roleName,
      details: `Soft deleted expense "${existing.title}" (${existing.category}, ₹${existing.amount})`,
    });

    res.json({ message: 'Expense entry deleted successfully.', id });
  } catch (error) {
    console.error('Error deleting expense:', error);
    res.status(500).json({ error: 'Failed to delete expense entry.' });
  }
});
