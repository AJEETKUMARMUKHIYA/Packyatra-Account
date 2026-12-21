import React, { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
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
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import SearchIcon from '@mui/icons-material/Search';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatDateDDMMYYYY, formatINR, todayIsoDate } from '../utils/formatters.ts';
import { type MisBookingRow } from '../utils/exportUtils.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';

interface BookingFormValues {
  customerName: string;
  shiftingDate: string;
  shiftingFrom: string;
  shiftingTo: string;
  gstPercentage: number;
  shiftingType: 'Local' | 'Line';
  totalAmount: string;
  insuranceAmount: string;
  vendorId: string;
  remarks: string;
}

interface PreviewResult {
  baseAmount: number;
  gstPercentage: number;
  gstAmount: number;
  totalWithGst: number;
  shiftingType: 'Local' | 'Line';
  localShifting85: number;
  localTds1: number;
  localNetPayable: number;
  lineShifting80: number;
  lineTds1: number;
  lineNetPayable: number;
  grossVendorShare: number;
  tdsPercentage: number;
  tdsAmount: number;
  netVendorPayable: number;
  packyatraRevenue: number;
  vendorSharePctApplied: number;
  packyatraPctApplied: number;
}

interface VendorOption {
  id: number;
  vendorName: string;
  status: string;
}

export const BookingManagementPage: React.FC = () => {
  const { canEditBookings, canDeleteBookings } = useAuth();
  const { showToast } = useToast();

  const [rows, setRows] = useState<MisBookingRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [allowedGstRates, setAllowedGstRates] = useState<number[]>([0, 5, 10, 18]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(15);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [viewBooking, setViewBooking] = useState<MisBookingRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MisBookingRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { control, handleSubmit, reset, watch } = useForm<BookingFormValues>({
    defaultValues: {
      customerName: '',
      shiftingDate: todayIsoDate(),
      shiftingFrom: '',
      shiftingTo: '',
      gstPercentage: 0,
      shiftingType: 'Local',
      totalAmount: '',
      insuranceAmount: '',
      vendorId: '',
      remarks: '',
    },
  });

  const watchedAmount = watch('totalAmount');
  const watchedGst = watch('gstPercentage');
  const watchedType = watch('shiftingType');
  const watchedDate = watch('shiftingDate');

  const loadBookings = async () => {
    setLoading(true);
    try {
      const res = await api.get('/bookings', {
        params: { page: page + 1, pageSize, search: search || undefined, sortBy: 'serialNo', sortDir: 'desc' },
      });
      setRows(res.data.items || []);
      setTotalCount(res.data.totalCount || 0);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load bookings.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([api.get('/vendors'), api.get('/calculations/settings')])
      .then(([vRes, sRes]) => {
        setVendors((vRes.data.items || []).filter((v: VendorOption) => v.status === 'Active'));
        const rates = sRes.data?.structured?.allowedGstRates;
        if (Array.isArray(rates) && rates.length > 0) setAllowedGstRates(rates);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadBookings, 180);
    return () => clearTimeout(timer);
  }, [page, pageSize, search]);

  // Real-time Backend Calculation Preview
  useEffect(() => {
    if (!formOpen) return;
    const numericAmt = Number(watchedAmount);
    if (!watchedAmount || !Number.isFinite(numericAmt) || numericAmt <= 0) {
      setPreview(null);
      setPreviewError(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setPreviewError(null);
        const res = await api.post<PreviewResult>('/calculations/preview', {
          totalAmount: numericAmt,
          gstPercentage: watchedGst,
          shiftingType: watchedType,
          shiftingDate: watchedDate,
        });
        setPreview(res.data);
      } catch (err) {
        setPreview(null);
        setPreviewError(extractErrorMessage(err, 'Calculation preview unavailable.'));
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [formOpen, watchedAmount, watchedGst, watchedType, watchedDate]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormError(null);
    setPreview(null);
    reset({
      customerName: '',
      shiftingDate: todayIsoDate(),
      shiftingFrom: '',
      shiftingTo: '',
      gstPercentage: allowedGstRates.includes(0) ? 0 : allowedGstRates[0],
      shiftingType: 'Local',
      totalAmount: '',
      insuranceAmount: '',
      vendorId: vendors[0] ? String(vendors[0].id) : '',
      remarks: '',
    });
    setFormOpen(true);
  };

  const openEditModal = (row: MisBookingRow) => {
    setEditingId(row.id);
    setFormError(null);
    reset({
      customerName: row.customerName,
      shiftingDate: row.shiftingDate,
      shiftingFrom: row.shiftingFrom,
      shiftingTo: row.shiftingTo,
      gstPercentage: row.gstPercentage,
      shiftingType: row.shiftingType,
      totalAmount: String(row.totalAmount),
      insuranceAmount:
        row.insuranceAmount !== null && row.insuranceAmount !== undefined ? String(row.insuranceAmount) : '',
      vendorId: String(row.vendorId),
      remarks: row.remarks || '',
    });
    setFormOpen(true);
  };

  const onSubmit = async (values: BookingFormValues) => {
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        customerName: values.customerName,
        shiftingDate: values.shiftingDate,
        shiftingFrom: values.shiftingFrom,
        shiftingTo: values.shiftingTo,
        gstPercentage: Number(values.gstPercentage),
        shiftingType: values.shiftingType,
        totalAmount: Number(values.totalAmount),
        insuranceAmount: values.insuranceAmount.trim() === '' ? null : values.insuranceAmount.trim(),
        vendorId: Number(values.vendorId),
        remarks: values.remarks,
      };
      if (editingId) {
        await api.put(`/bookings/${editingId}`, payload);
        showToast('Booking updated and recalculated successfully.', 'success');
      } else {
        await api.post('/bookings', payload);
        showToast('Booking created successfully.', 'success');
      }
      setFormOpen(false);
      loadBookings();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to save booking.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/bookings/${deleteTarget.id}`);
      showToast(`Booking ${deleteTarget.bookingNumber} deleted.`, 'success');
      setDeleteTarget(null);
      loadBookings();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete booking.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Paper sx={{ p: 2, display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'space-between', alignItems: 'center' }}>
        <TextField
          size="small"
          placeholder="Search by booking no, customer, route, or vendor..."
          value={search}
          onChange={(e) => {
            setPage(0);
            setSearch(e.target.value);
          }}
          slotProps={{
            input: {
              startAdornment: <SearchIcon fontSize="small" sx={{ mr: 0.75, color: '#64748B' }} />,
            },
          }}
          sx={{ minWidth: { xs: '100%', sm: 320 } }}
        />

        {canEditBookings && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreateModal}>
            New Booking
          </Button>
        )}
      </Paper>

      <Paper sx={{ overflow: 'hidden' }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Sl No</TableCell>
                <TableCell>Booking Ref</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>Shifting Date</TableCell>
                <TableCell>Route</TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Vendor</TableCell>
                <TableCell align="right">Base Amount</TableCell>
                <TableCell align="right">GST</TableCell>
                <TableCell align="right">Total + GST</TableCell>
                <TableCell align="right">Insurance</TableCell>
                <TableCell align="right">Local (85% - 1% TDS)</TableCell>
                <TableCell align="right">Line (80% - 1% TDS)</TableCell>
                <TableCell align="right">PackYatra Rev</TableCell>
                <TableCell align="center">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 15 }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton height={20} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={15} align="center" sx={{ py: 5 }}>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                      No bookings found.
                    </Typography>
                    {canEditBookings && (
                      <Button variant="outlined" size="small" onClick={openCreateModal}>
                        Create First Booking
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id} hover>
                    <TableCell className="font-mono-num">{r.serialNo}</TableCell>
                    <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>
                      {r.bookingNumber}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 500 }}>{r.customerName}</TableCell>
                    <TableCell className="font-mono-num" sx={{ whiteSpace: 'nowrap' }}>
                      {formatDateDDMMYYYY(r.shiftingDate)}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.78rem', color: 'text.secondary' }}>
                      {r.shiftingFrom} → {r.shiftingTo}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, color: r.shiftingType === 'Local' ? '#1D4ED8' : '#0284C7' }}>
                      {r.shiftingType}
                    </TableCell>
                    <TableCell>{r.vendorName}</TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {formatINR(r.totalAmount)}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {formatINR(r.gstAmount)} ({r.gstPercentage}%)
                    </TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>
                      {formatINR(r.totalWithGst)}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.insuranceAmount !== null && r.insuranceAmount !== undefined ? formatINR(r.insuranceAmount) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Local' ? formatINR(r.localNetPayable) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Line' ? formatINR(r.lineNetPayable) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ color: '#16A34A', fontWeight: 600 }}>
                      {formatINR(r.packyatraRevenue)}
                    </TableCell>
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title="View Details">
                        <IconButton size="small" onClick={() => setViewBooking(r)}>
                          <VisibilityOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {canEditBookings && (
                        <Tooltip title="Edit Booking">
                          <IconButton size="small" color="primary" onClick={() => openEditModal(r)}>
                            <EditOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                      {canDeleteBookings && (
                        <Tooltip title="Delete Booking">
                          <IconButton size="small" color="error" onClick={() => setDeleteTarget(r)}>
                            <DeleteOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={totalCount}
          page={page}
          onPageChange={(_, p) => setPage(p)}
          rowsPerPage={pageSize}
          onRowsPerPageChange={(e) => {
            setPageSize(Number(e.target.value));
            setPage(0);
          }}
        />
      </Paper>

      {/* Create / Edit Booking Dialog with Real-Time Backend Calculation Preview */}
      <Dialog open={formOpen} onClose={saving ? undefined : () => setFormOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>
          {editingId ? 'Edit Booking & Recalculate Financials' : 'New Booking Entry'}
        </DialogTitle>
        <form onSubmit={handleSubmit(onSubmit)}>
          <DialogContent dividers>
            {formError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {formError}
              </Alert>
            )}

            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="customerName"
                  control={control}
                  rules={{ required: 'Customer Name is required' }}
                  render={({ field, fieldState }) => (
                    <TextField
                      {...field}
                      label="Customer Name"
                      fullWidth
                      size="small"
                      error={Boolean(fieldState.error)}
                      helperText={fieldState.error?.message}
                    />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="shiftingDate"
                  control={control}
                  rules={{ required: 'Shifting Date is required' }}
                  render={({ field, fieldState }) => (
                    <TextField
                      {...field}
                      label="Shifting Date"
                      type="date"
                      fullWidth
                      size="small"
                      slotProps={{ inputLabel: { shrink: true } }}
                      error={Boolean(fieldState.error)}
                      helperText={fieldState.error?.message}
                    />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="shiftingFrom"
                  control={control}
                  rules={{ required: 'Origin is required' }}
                  render={({ field, fieldState }) => (
                    <TextField
                      {...field}
                      label="Shifting From"
                      fullWidth
                      size="small"
                      error={Boolean(fieldState.error)}
                      helperText={fieldState.error?.message}
                    />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="shiftingTo"
                  control={control}
                  rules={{ required: 'Destination is required' }}
                  render={({ field, fieldState }) => (
                    <TextField
                      {...field}
                      label="Shifting To"
                      fullWidth
                      size="small"
                      error={Boolean(fieldState.error)}
                      helperText={fieldState.error?.message}
                    />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <Controller
                  name="shiftingType"
                  control={control}
                  render={({ field }) => (
                    <FormControl fullWidth size="small">
                      <InputLabel>Shifting Type</InputLabel>
                      <Select {...field} label="Shifting Type">
                        <MenuItem value="Local">Local (85% Vendor / 15% PackYatra)</MenuItem>
                        <MenuItem value="Line">Line (80% Vendor / 20% PackYatra)</MenuItem>
                      </Select>
                    </FormControl>
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <Controller
                  name="gstPercentage"
                  control={control}
                  render={({ field }) => (
                    <FormControl fullWidth size="small">
                      <InputLabel>GST Percentage</InputLabel>
                      <Select {...field} label="GST Percentage">
                        {allowedGstRates.map((rate) => (
                          <MenuItem key={rate} value={rate}>
                            {rate}%
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <Controller
                  name="totalAmount"
                  control={control}
                  rules={{
                    required: 'Total Amount is required',
                    validate: (v) => (Number(v) > 0 ? true : 'Amount must be greater than 0'),
                  }}
                  render={({ field, fieldState }) => (
                    <TextField
                      {...field}
                      label="Total Amount (Base ₹)"
                      type="number"
                      slotProps={{ htmlInput: { min: 1, step: '0.01' } }}
                      fullWidth
                      size="small"
                      error={Boolean(fieldState.error)}
                      helperText={fieldState.error?.message}
                    />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <Controller
                  name="vendorId"
                  control={control}
                  rules={{ required: 'Vendor is required' }}
                  render={({ field, fieldState }) => (
                    <FormControl fullWidth size="small" error={Boolean(fieldState.error)}>
                      <InputLabel>Vendor Name</InputLabel>
                      <Select {...field} label="Vendor Name">
                        {vendors.map((v) => (
                          <MenuItem key={v.id} value={String(v.id)}>
                            {v.vendorName}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <Controller
                  name="insuranceAmount"
                  control={control}
                  rules={{
                    validate: (v) => {
                      const cleaned = String(v ?? '').replace(/[₹,\s]/g, '').trim();
                      if (!cleaned) return true;
                      const num = Number(cleaned);
                      return Number.isFinite(num) && num >= 0
                        ? true
                        : 'Enter a valid non-negative amount';
                    },
                  }}
                  render={({ field, fieldState }) => (
                    <TextField
                      {...field}
                      label="Insurance Amount (Optional)"
                      placeholder="e.g. 1500"
                      type="text"
                      slotProps={{ htmlInput: { inputMode: 'decimal' } }}
                      fullWidth
                      size="small"
                      error={Boolean(fieldState.error)}
                      helperText={fieldState.error?.message}
                    />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <Controller
                  name="remarks"
                  control={control}
                  render={({ field }) => (
                    <TextField {...field} label="Remarks" fullWidth size="small" />
                  )}
                />
              </Grid>
            </Grid>

            {/* Backend Calculation Preview */}
            <Box sx={{ mt: 3, p: 2, bgcolor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 1.5 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, color: '#0F172A', mb: 1.25 }}>
                Server-Verified Financial Calculation Preview
              </Typography>
              {previewError && <Alert severity="warning">{previewError}</Alert>}
              {preview ? (
                <Grid container spacing={1.5}>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Typography variant="caption" color="text.secondary">Base Amount</Typography>
                    <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 600 }}>
                      {formatINR(preview.baseAmount)}
                    </Typography>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 4 }}>
                    <Typography variant="caption" color="text.secondary">
                      GST Amount ({preview.gstPercentage}%)
                    </Typography>
                    <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 600 }}>
                      {formatINR(preview.gstAmount)}
                    </Typography>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 4 }}>
                    <Typography variant="caption" color="text.secondary">Total Including GST</Typography>
                    <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 700, color: '#1D4ED8' }}>
                      {formatINR(preview.totalWithGst)}
                    </Typography>
                  </Grid>

                  <Grid size={12}>
                    <Divider sx={{ my: 0.5 }} />
                  </Grid>

                  <Grid size={{ xs: 6, sm: 3 }}>
                    <Typography variant="caption" color="text.secondary">
                      Vendor Share ({preview.vendorSharePctApplied}%)
                    </Typography>
                    <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 600 }}>
                      {formatINR(preview.grossVendorShare)}
                    </Typography>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 3 }}>
                    <Typography variant="caption" color="text.secondary">
                      Vendor TDS ({preview.tdsPercentage}%)
                    </Typography>
                    <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 600, color: '#DC2626' }}>
                      {formatINR(preview.tdsAmount)}
                    </Typography>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 3 }}>
                    <Typography variant="caption" color="text.secondary">
                      {preview.shiftingType === 'Local'
                        ? 'Local Shifting (85%) - 1% TDS of 85%'
                        : 'Line Shifting (80%) - 1% TDS of 80%'}
                    </Typography>
                    <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 700 }}>
                      {formatINR(preview.shiftingType === 'Local' ? preview.localNetPayable : preview.lineNetPayable)}
                    </Typography>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 3 }}>
                    <Typography variant="caption" color="text.secondary">
                      PackYatra Revenue ({preview.packyatraPctApplied}%)
                    </Typography>
                    <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 700, color: '#16A34A' }}>
                      {formatINR(preview.packyatraRevenue)}
                    </Typography>
                  </Grid>
                </Grid>
              ) : (
                <Typography variant="caption" color="text.secondary">
                  Enter a valid Base Total Amount above to view live server-calculated GST, Vendor Share, TDS, and PackYatra Revenue.
                </Typography>
              )}
            </Box>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setFormOpen(false)} disabled={saving} color="inherit">
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update Booking' : 'Save Booking'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* View Booking Breakdown Modal */}
      <Dialog open={Boolean(viewBooking)} onClose={() => setViewBooking(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>
          Booking Details · {viewBooking?.bookingNumber}
        </DialogTitle>
        {viewBooking && (
          <DialogContent dividers>
            <Grid container spacing={1.5}>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Customer Name</Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{viewBooking.customerName}</Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Shifting Date</Typography>
                <Typography variant="body2" className="font-mono-num">{formatDateDDMMYYYY(viewBooking.shiftingDate)}</Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Shifting From</Typography>
                <Typography variant="body2">{viewBooking.shiftingFrom}</Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Shifting To</Typography>
                <Typography variant="body2">{viewBooking.shiftingTo}</Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Vendor</Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{viewBooking.vendorName}</Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Shifting Type</Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{viewBooking.shiftingType}</Typography>
              </Grid>
              <Grid size={12}><Divider /></Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Base Amount</Typography>
                <Typography variant="body2" className="font-mono-num">{formatINR(viewBooking.totalAmount)}</Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">GST ({viewBooking.gstPercentage}%)</Typography>
                <Typography variant="body2" className="font-mono-num">{formatINR(viewBooking.gstAmount)}</Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Total + GST</Typography>
                <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 700 }}>{formatINR(viewBooking.totalWithGst)}</Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Actual Token Collected</Typography>
                <Typography variant="body2" className="font-mono-num">
                  {formatINR(viewBooking.actualTokenReceived)}
                </Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Gross Vendor Share / TDS (1%)</Typography>
                <Typography variant="body2" className="font-mono-num">
                  {formatINR(viewBooking.grossVendorShare)} / {formatINR(viewBooking.tdsAmount)}
                </Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">
                  {viewBooking.shiftingType === 'Local'
                    ? 'Local Shifting (85%) - 1% TDS of 85%'
                    : 'Line Shifting (80%) - 1% TDS of 80%'}
                </Typography>
                <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 600 }}>
                  {formatINR(viewBooking.shiftingType === 'Local' ? viewBooking.localNetPayable : viewBooking.lineNetPayable)}
                  {' / Paid: '}
                  {formatINR(viewBooking.vendorAmountPaid)}
                </Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">PackYatra Revenue</Typography>
                <Typography variant="body2" className="font-mono-num" sx={{ fontWeight: 700, color: '#16A34A' }}>
                  {formatINR(viewBooking.packyatraRevenue)}
                </Typography>
              </Grid>
              <Grid size={6}>
                <Typography variant="caption" color="text.secondary">Insurance Amount</Typography>
                <Typography variant="body2" className="font-mono-num">
                  {viewBooking.insuranceAmount !== null && viewBooking.insuranceAmount !== undefined
                    ? formatINR(viewBooking.insuranceAmount)
                    : '—'}
                </Typography>
              </Grid>
              {viewBooking.remarks && (
                <Grid size={12}>
                  <Typography variant="caption" color="text.secondary">Remarks</Typography>
                  <Typography variant="body2">{viewBooking.remarks}</Typography>
                </Grid>
              )}
            </Grid>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setViewBooking(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Booking"
        description={`Are you sure you want to delete booking ${deleteTarget?.bookingNumber} for ${deleteTarget?.customerName}? This performs a soft delete preserving audit history.`}
        confirmLabel="Delete Booking"
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </Box>
  );
};
