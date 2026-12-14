import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatDateDDMMYYYY, formatINR, todayIsoDate } from '../utils/formatters.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

interface PayableSummary {
  bookingId: number;
  bookingNumber: string;
  customerName: string;
  shiftingDate: string;
  shiftingType: string;
  vendorId: number;
  vendorName: string;
  totalAmount: number;
  localShifting85: number;
  localTds1: number;
  localNetPayable: number;
  lineShifting80: number;
  lineTds1: number;
  lineNetPayable: number;
  grossVendorShare: number;
  tdsAmount: number;
  netPayable: number;
  amountPaid: number;
  outstanding: number;
  paymentStatus: 'Pending' | 'Partially Paid' | 'Paid';
}

interface VendorPaymentLedger {
  id: number;
  bookingNumber: string;
  customerName: string;
  vendorName: string;
  shiftingType: string;
  grossVendorShare: number;
  tdsAmount: number;
  netPayable: number;
  amountPaid: number;
  isAuthorizedAdjustment: boolean;
  paymentDate: string;
  paymentMode: string;
  transactionReference: string;
  paymentStatus: string;
  remarks: string;
}

export const VendorPaymentsPage: React.FC = () => {
  const { canManagePayments } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState(0);
  const [summaries, setSummaries] = useState<PayableSummary[]>([]);
  const [ledger, setLedger] = useState<VendorPaymentLedger[]>([]);
  const [loading, setLoading] = useState(true);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [selected, setSelected] = useState<PayableSummary | null>(null);
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [paymentMode, setPaymentMode] = useState('NEFT');
  const [txnRef, setTxnRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [isAuthorizedAdjustment, setIsAuthorizedAdjustment] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/vendor-payments');
      setSummaries(res.data.payableSummaries || []);
      setLedger(res.data.ledger || []);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load vendor payments.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openPayModal = (row: PayableSummary) => {
    setSelected(row);
    setAmountPaid(row.outstanding > 0 ? String(row.outstanding) : '');
    setPaymentDate(todayIsoDate());
    setPaymentMode('NEFT');
    setTxnRef('');
    setRemarks('');
    setIsAuthorizedAdjustment(false);
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/vendor-payments', {
        bookingId: selected.bookingId,
        amountPaid: Number(amountPaid),
        paymentDate,
        paymentMode,
        transactionReference: txnRef,
        remarks,
        isAuthorizedAdjustment,
      });
      showToast(`Vendor payment recorded for ${selected.vendorName}.`, 'success');
      setDialogOpen(false);
      loadData();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to record vendor payment.'));
    } finally {
      setSaving(false);
    }
  };

  const totalNetPayable = summaries.reduce((s, r) => s + r.netPayable, 0);
  const totalPaid = summaries.reduce((s, r) => s + r.amountPaid, 0);
  const totalOutstanding = summaries.reduce((s, r) => s + r.outstanding, 0);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Total Net Vendor Payable (After 1% TDS)
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5 }}>
              {formatINR(totalNetPayable)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Total Paid to Vendors
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, color: '#16A34A', mt: 0.5 }}>
              {formatINR(totalPaid)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Total Outstanding Vendor Balance
            </Typography>
            <Typography
              variant="h6"
              className="font-mono-num"
              sx={{ fontWeight: 700, color: totalOutstanding > 0 ? '#D97706' : '#16A34A', mt: 0.5 }}
            >
              {formatINR(totalOutstanding)}
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Paper sx={{ overflow: 'hidden' }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: '1px solid #E2E8F0', px: 2 }}>
          <Tab label="Booking-Wise Vendor Payables" />
          <Tab label="Disbursement History" />
        </Tabs>

        {tab === 0 ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Booking Ref</TableCell>
                  <TableCell>Vendor Name</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell align="right">Gross Share</TableCell>
                  <TableCell align="right">TDS (1%)</TableCell>
                  <TableCell align="right">Local (85% - 1% TDS)</TableCell>
                  <TableCell align="right">Line (80% - 1% TDS)</TableCell>
                  <TableCell align="right">Net Payable</TableCell>
                  <TableCell align="right">Paid</TableCell>
                  <TableCell align="right">Outstanding</TableCell>
                  <TableCell>Status</TableCell>
                  {canManagePayments && <TableCell align="right">Action</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={13}><Skeleton height={22} /></TableCell>
                    </TableRow>
                  ))
                ) : (
                  summaries.map((r) => (
                    <TableRow key={r.bookingId} hover>
                      <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{r.bookingNumber}</TableCell>
                      <TableCell sx={{ fontWeight: 500 }}>{r.vendorName}</TableCell>
                      <TableCell>{r.customerName}</TableCell>
                      <TableCell>{r.shiftingType}</TableCell>
                      <TableCell align="right" className="font-mono-num">{formatINR(r.grossVendorShare)}</TableCell>
                      <TableCell align="right" className="font-mono-num">{formatINR(r.tdsAmount)}</TableCell>
                      <TableCell align="right" className="font-mono-num">
                        {r.shiftingType === 'Local' ? formatINR(r.localNetPayable) : '—'}
                      </TableCell>
                      <TableCell align="right" className="font-mono-num">
                        {r.shiftingType === 'Line' ? formatINR(r.lineNetPayable) : '—'}
                      </TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>{formatINR(r.netPayable)}</TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ color: '#16A34A' }}>{formatINR(r.amountPaid)}</TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ color: r.outstanding > 0 ? '#D97706' : '#64748B', fontWeight: 600 }}>
                        {formatINR(r.outstanding)}
                      </TableCell>
                      <TableCell
                        sx={{
                          fontWeight: 600,
                          color: r.paymentStatus === 'Paid' ? '#16A34A' : r.paymentStatus === 'Partially Paid' ? '#D97706' : '#DC2626',
                        }}
                      >
                        {r.paymentStatus}
                      </TableCell>
                      {canManagePayments && (
                        <TableCell align="right">
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<AccountBalanceWalletOutlinedIcon fontSize="small" />}
                            onClick={() => openPayModal(r)}
                          >
                            Pay Vendor
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Booking Ref</TableCell>
                  <TableCell>Vendor Name</TableCell>
                  <TableCell>Payment Date</TableCell>
                  <TableCell>Mode</TableCell>
                  <TableCell>Reference</TableCell>
                  <TableCell align="right">Amount Paid</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Remarks</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {ledger.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">No vendor disbursements recorded yet.</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  ledger.map((l) => (
                    <TableRow key={l.id} hover>
                      <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{l.bookingNumber}</TableCell>
                      <TableCell>{l.vendorName}</TableCell>
                      <TableCell className="font-mono-num">{formatDateDDMMYYYY(l.paymentDate)}</TableCell>
                      <TableCell>{l.paymentMode}</TableCell>
                      <TableCell className="font-mono-num">{l.transactionReference || '—'}</TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600, color: '#16A34A' }}>
                        {formatINR(l.amountPaid)}
                      </TableCell>
                      <TableCell>{l.paymentStatus}</TableCell>
                      <TableCell>{l.remarks || '—'}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>
          Record Vendor Payment · {selected?.bookingNumber}
        </DialogTitle>
        <form onSubmit={handleSavePayment}>
          <DialogContent dividers>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            {selected && (
              <Box sx={{ mb: 2, p: 1.5, bgcolor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{selected.vendorName}</Typography>
                <Typography variant="caption" color="text.secondary">
                  Gross Share: {formatINR(selected.grossVendorShare)} · TDS (1%): {formatINR(selected.tdsAmount)} · Net Payable: {formatINR(selected.netPayable)} · Outstanding: {formatINR(selected.outstanding)}
                </Typography>
              </Box>
            )}
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Amount Paid (₹)"
                  type="number"
                  slotProps={{ htmlInput: { min: 1, step: '0.01' } }}
                  fullWidth
                  size="small"
                  required
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Payment Date"
                  type="date"
                  fullWidth
                  size="small"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Payment Mode</InputLabel>
                  <Select label="Payment Mode" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                    <MenuItem value="NEFT">NEFT</MenuItem>
                    <MenuItem value="RTGS">RTGS</MenuItem>
                    <MenuItem value="IMPS">IMPS</MenuItem>
                    <MenuItem value="UPI">UPI</MenuItem>
                    <MenuItem value="Cheque">Cheque</MenuItem>
                    <MenuItem value="Cash">Cash</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Transaction Reference / UTR"
                  fullWidth
                  size="small"
                  value={txnRef}
                  onChange={(e) => setTxnRef(e.target.value)}
                />
              </Grid>
              <Grid size={12}>
                <TextField
                  label="Remarks"
                  fullWidth
                  size="small"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </Grid>
              <Grid size={12}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={isAuthorizedAdjustment}
                      onChange={(e) => setIsAuthorizedAdjustment(e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="caption" color="text.secondary">
                      Authorized Adjustment (required only if exceeding remaining Net Vendor Payable)
                    </Typography>
                  }
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} color="inherit">Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Recording...' : 'Record Payment'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
};
