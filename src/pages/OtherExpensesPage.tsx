import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { api, extractErrorMessage } from '../lib/api.ts';
import { exportGenericToExcel } from '../utils/exportUtils.ts';
import { formatDateDDMMYYYY, formatINR, todayIsoDate } from '../utils/formatters.ts';

const EXPENSE_CATEGORIES = [
  'Fuel',
  'Labour',
  'Packing Material',
  'Toll & Parking',
  'Vehicle Repair',
  'Office Expense',
  'Rent',
  'Salary',
  'Marketing',
  'Utilities',
  'Miscellaneous',
];

const PAYMENT_MODES = ['UPI', 'NEFT', 'IMPS', 'RTGS', 'Cash', 'Cheque', 'Card'];

interface OtherExpenseItem {
  id: number;
  expenseDate: string;
  category: string;
  title: string;
  amount: number;
  paymentMode: string;
  paidTo: string;
  referenceNumber: string;
  remarks: string;
  createdBy?: string | null;
  modifiedBy?: string | null;
}

interface ExpensesResponse {
  items: OtherExpenseItem[];
  summary: {
    totalExpenses: number;
    totalCount: number;
    byCategory: Array<{ category: string; total: number }>;
  };
}

interface ExpenseFormState {
  expenseDate: string;
  category: string;
  title: string;
  amount: string;
  paymentMode: string;
  paidTo: string;
  referenceNumber: string;
  remarks: string;
}

const createEmptyForm = (): ExpenseFormState => ({
  expenseDate: todayIsoDate(),
  category: 'Miscellaneous',
  title: '',
  amount: '',
  paymentMode: 'UPI',
  paidTo: '',
  referenceNumber: '',
  remarks: '',
});

export const OtherExpensesPage: React.FC = () => {
  const { canManagePayments } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<OtherExpenseItem[]>([]);
  const [summary, setSummary] = useState<ExpensesResponse['summary']>({
    totalExpenses: 0,
    totalCount: 0,
    byCategory: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Add/Edit Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<OtherExpenseItem | null>(null);
  const [form, setForm] = useState<ExpenseFormState>(createEmptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete Confirm
  const [deletingItem, setDeletingItem] = useState<OtherExpenseItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = {};
      if (search.trim()) params.search = search.trim();
      if (categoryFilter && categoryFilter !== 'all') params.category = categoryFilter;
      if (fromDate || toDate) {
        params.datePreset = 'custom';
        if (fromDate) params.fromDate = fromDate;
        if (toDate) params.toDate = toDate;
      }
      const res = await api.get<ExpensesResponse>('/expenses', { params });
      setItems(Array.isArray(res.data?.items) ? res.data.items : []);
      setSummary(
        res.data?.summary || {
          totalExpenses: 0,
          totalCount: 0,
          byCategory: [],
        },
      );
    } catch (err) {
      setItems([]);
      setError(extractErrorMessage(err, 'Failed to load other expenses.'));
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, fromDate, toDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadExpenses();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadExpenses]);

  const openAddDialog = () => {
    setEditingItem(null);
    setForm(createEmptyForm());
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditDialog = (item: OtherExpenseItem) => {
    setEditingItem(item);
    setForm({
      expenseDate: item.expenseDate || todayIsoDate(),
      category: item.category || 'Miscellaneous',
      title: item.title || '',
      amount: String(item.amount ?? ''),
      paymentMode: item.paymentMode || 'UPI',
      paidTo: item.paidTo || '',
      referenceNumber: item.referenceNumber || '',
      remarks: item.remarks || '',
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedAmount = Number(String(form.amount).replace(/[₹,\s]/g, ''));
    if (!form.expenseDate) {
      setFormError('Expense Date is required.');
      return;
    }
    if (!form.category) {
      setFormError('Expense Category is required.');
      return;
    }
    if (!form.title.trim()) {
      setFormError('Title / Description is required.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Amount must be greater than zero.');
      return;
    }
    if (!form.paymentMode) {
      setFormError('Payment Mode is required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        expenseDate: form.expenseDate,
        category: form.category,
        title: form.title.trim(),
        amount: parsedAmount,
        paymentMode: form.paymentMode,
        paidTo: form.paidTo.trim(),
        referenceNumber: form.referenceNumber.trim(),
        remarks: form.remarks.trim(),
      };

      if (editingItem) {
        await api.put(`/expenses/${editingItem.id}`, payload);
        showToast('Expense entry updated successfully.', 'success');
      } else {
        await api.post('/expenses', payload);
        showToast('Expense entry recorded successfully.', 'success');
      }
      setDialogOpen(false);
      await loadExpenses();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to save expense entry.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setDeleting(true);
    try {
      await api.delete(`/expenses/${deletingItem.id}`);
      showToast('Expense entry deleted successfully.', 'success');
      setDeletingItem(null);
      await loadExpenses();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete expense entry.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportExcel = () => {
    if (items.length === 0) {
      showToast('No expense entries available to export.', 'warning');
      return;
    }
    const rows = items.map((item, idx) => ({
      'Sl No': idx + 1,
      Date: formatDateDDMMYYYY(item.expenseDate),
      Category: item.category,
      'Title / Description': item.title,
      'Paid To': item.paidTo || '',
      'Payment Mode': item.paymentMode,
      'Reference Number': item.referenceNumber || '',
      'Amount (INR)': item.amount,
      Remarks: item.remarks || '',
    }));
    exportGenericToExcel(rows, 'Other Expenses', `PackYatra_Other_Expenses_${todayIsoDate()}.xlsx`);
    showToast('Other expenses exported to Excel.', 'success');
  };

  const hasActiveFilters = Boolean(search.trim() || categoryFilter !== 'all' || fromDate || toDate);
  const topCategory = summary.byCategory[0] || null;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {/* Summary KPI Strip */}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25, height: '100%' }}>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, display: 'block' }}>
              Total Other Expenses
            </Typography>
            {loading ? (
              <Skeleton width="65%" height={32} sx={{ mt: 0.75 }} />
            ) : (
              <Typography
                variant="h6"
                className="font-mono-num"
                sx={{ color: '#D97706', fontWeight: 700, mt: 0.75, fontSize: '1.35rem' }}
              >
                {formatINR(summary.totalExpenses)}
              </Typography>
            )}
            <Typography variant="caption" sx={{ color: '#64748B', display: 'block', mt: 0.5 }}>
              Non-booking operating expenses
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25, height: '100%' }}>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, display: 'block' }}>
              Total Entries
            </Typography>
            {loading ? (
              <Skeleton width="45%" height={32} sx={{ mt: 0.75 }} />
            ) : (
              <Typography
                variant="h6"
                className="font-mono-num"
                sx={{ color: '#0F172A', fontWeight: 700, mt: 0.75, fontSize: '1.35rem' }}
              >
                {summary.totalCount}
              </Typography>
            )}
            <Typography variant="caption" sx={{ color: '#64748B', display: 'block', mt: 0.5 }}>
              Matching current filters
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25, height: '100%' }}>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, display: 'block' }}>
              Top Category
            </Typography>
            {loading ? (
              <Skeleton width="60%" height={32} sx={{ mt: 0.75 }} />
            ) : topCategory ? (
              <>
                <Typography
                  variant="h6"
                  sx={{ color: '#1D4ED8', fontWeight: 700, mt: 0.75, fontSize: '1.2rem' }}
                >
                  {topCategory.category}
                </Typography>
                <Typography variant="caption" className="font-mono-num" sx={{ color: '#64748B', display: 'block', mt: 0.5 }}>
                  {formatINR(topCategory.total)} spent
                </Typography>
              </>
            ) : (
              <>
                <Typography variant="h6" sx={{ color: '#64748B', fontWeight: 600, mt: 0.75, fontSize: '1.1rem' }}>
                  —
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748B', display: 'block', mt: 0.5 }}>
                  No expenses logged yet
                </Typography>
              </>
            )}
          </Paper>
        </Grid>
      </Grid>

      {/* Filter & Action Bar */}
      <Paper sx={{ p: 2 }}>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
          }}
        >
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.25, flex: 1 }}>
            <TextField
              size="small"
              label="Search expenses"
              placeholder="Title, paid to, ref, remarks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ minWidth: 210 }}
            />

            <FormControl size="small" sx={{ minWidth: 175 }}>
              <InputLabel id="expense-category-filter-label">Category</InputLabel>
              <Select
                labelId="expense-category-filter-label"
                label="Category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <MenuItem value="all">All Categories</MenuItem>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <MenuItem key={cat} value={cat}>
                    {cat}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              size="small"
              type="date"
              label="From Date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />

            <TextField
              size="small"
              type="date"
              label="To Date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />

            {hasActiveFilters && (
              <Button
                size="small"
                color="inherit"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                  setFromDate('');
                  setToDate('');
                }}
              >
                Clear
              </Button>
            )}
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<DownloadOutlinedIcon fontSize="small" />}
              onClick={handleExportExcel}
            >
              Export Excel
            </Button>
            {canManagePayments && (
              <Button
                size="small"
                variant="contained"
                startIcon={<AddIcon fontSize="small" />}
                onClick={openAddDialog}
              >
                Add Expense
              </Button>
            )}
          </Box>
        </Box>
      </Paper>

      {error && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={loadExpenses}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {/* Expenses Ledger Table */}
      <Paper sx={{ overflow: 'hidden' }}>
        <TableContainer>
          <Table size="small" sx={{ minWidth: 960 }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                <TableCell sx={{ fontWeight: 600 }}>Date</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>Category</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>Title / Description</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>Paid To</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>Mode</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>Reference</TableCell>
                <TableCell align="right" sx={{ fontWeight: 600 }}>
                  Amount
                </TableCell>
                <TableCell sx={{ fontWeight: 600 }}>Remarks</TableCell>
                {canManagePayments && (
                  <TableCell align="right" sx={{ fontWeight: 600 }}>
                    Actions
                  </TableCell>
                )}
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: canManagePayments ? 9 : 8 }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton height={22} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canManagePayments ? 9 : 8} align="center" sx={{ py: 5 }}>
                    <Typography variant="body2" sx={{ color: '#64748B' }}>
                      {hasActiveFilters
                        ? 'No expense entries match your selected filters.'
                        : 'No other expenses recorded yet.'}
                    </Typography>
                    {canManagePayments && !hasActiveFilters && (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<AddIcon fontSize="small" />}
                        onClick={openAddDialog}
                        sx={{ mt: 1.5 }}
                      >
                        Record First Expense
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {formatDateDDMMYYYY(item.expenseDate)}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Chip
                        size="small"
                        label={item.category}
                        sx={{
                          bgcolor: '#FEF3C7',
                          color: '#92400E',
                          fontWeight: 600,
                          fontSize: '0.72rem',
                          borderRadius: 1,
                        }}
                      />
                    </TableCell>
                    <TableCell sx={{ fontWeight: 500, color: '#0F172A' }}>{item.title}</TableCell>
                    <TableCell sx={{ color: '#334155' }}>{item.paidTo || '—'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{item.paymentMode}</TableCell>
                    <TableCell className="font-mono-num" sx={{ color: '#475569', fontSize: '0.8rem' }}>
                      {item.referenceNumber || '—'}
                    </TableCell>
                    <TableCell
                      align="right"
                      className="font-mono-num"
                      sx={{ fontWeight: 700, color: '#D97706', whiteSpace: 'nowrap' }}
                    >
                      {formatINR(item.amount)}
                    </TableCell>
                    <TableCell sx={{ color: '#475569', maxWidth: 220 }}>
                      {item.remarks || '—'}
                    </TableCell>
                    {canManagePayments && (
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Tooltip title="Edit Expense">
                          <IconButton
                            size="small"
                            onClick={() => openEditDialog(item)}
                            aria-label="Edit expense"
                            sx={{ color: '#1D4ED8' }}
                          >
                            <EditOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Expense">
                          <IconButton
                            size="small"
                            onClick={() => setDeletingItem(item)}
                            aria-label="Delete expense"
                            sx={{ color: '#DC2626' }}
                          >
                            <DeleteOutlineOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Add / Edit Expense Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={saving ? undefined : () => setDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <Box component="form" onSubmit={handleSave}>
          <DialogTitle sx={{ fontWeight: 700 }}>
            {editingItem ? 'Edit Other Expense Entry' : 'Add Other Expense Entry'}
          </DialogTitle>
          <DialogContent sx={{ pt: 1 }}>
            {formError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {formError}
              </Alert>
            )}
            <Grid container spacing={2} sx={{ mt: 0.25 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Expense Date"
                  type="date"
                  size="small"
                  fullWidth
                  required
                  value={form.expenseDate}
                  onChange={(e) => setForm((f) => ({ ...f, expenseDate: e.target.value }))}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl size="small" fullWidth required>
                  <InputLabel id="expense-form-category-label">Category</InputLabel>
                  <Select
                    labelId="expense-form-category-label"
                    label="Category"
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <MenuItem key={cat} value={cat}>
                        {cat}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 12 }}>
                <TextField
                  label="Title / Description"
                  size="small"
                  fullWidth
                  required
                  placeholder="e.g., Diesel refill, bubble wrap rolls, office electricity"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Amount (₹)"
                  type="number"
                  size="small"
                  fullWidth
                  required
                  slotProps={{ htmlInput: { min: 0.01, step: '0.01' } }}
                  value={form.amount}
                  onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl size="small" fullWidth required>
                  <InputLabel id="expense-form-mode-label">Payment Mode</InputLabel>
                  <Select
                    labelId="expense-form-mode-label"
                    label="Payment Mode"
                    value={form.paymentMode}
                    onChange={(e) => setForm((f) => ({ ...f, paymentMode: e.target.value }))}
                  >
                    {PAYMENT_MODES.map((mode) => (
                      <MenuItem key={mode} value={mode}>
                        {mode}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Paid To (Optional)"
                  size="small"
                  fullWidth
                  placeholder="Person, shop, or payee name"
                  value={form.paidTo}
                  onChange={(e) => setForm((f) => ({ ...f, paidTo: e.target.value }))}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Reference Number (Optional)"
                  size="small"
                  fullWidth
                  placeholder="UTR / bill / receipt no."
                  value={form.referenceNumber}
                  onChange={(e) => setForm((f) => ({ ...f, referenceNumber: e.target.value }))}
                />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <TextField
                  label="Remarks (Optional)"
                  size="small"
                  fullWidth
                  multiline
                  minRows={2}
                  value={form.remarks}
                  onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving} color="inherit">
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving...' : editingItem ? 'Update Expense' : 'Save Expense'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingItem)}
        title="Delete Expense Entry"
        description={
          deletingItem
            ? `Are you sure you want to delete "${deletingItem.title}" (${formatINR(deletingItem.amount)})? This action will remove it from active totals and dashboard KPIs.`
            : ''
        }
        confirmLabel="Delete"
        confirmColor="error"
        loading={deleting}
        onClose={() => setDeletingItem(null)}
        onConfirm={handleConfirmDelete}
      />
    </Box>
  );
};
