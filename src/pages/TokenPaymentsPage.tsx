import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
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
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import ReplayOutlinedIcon from '@mui/icons-material/ReplayOutlined';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatDateDDMMYYYY, formatINR, todayIsoDate } from '../utils/formatters.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

interface TokenBookingSummary {
  bookingId: number;
  serialNo: number;
  bookingNumber: string;
  customerName: string;
  shiftingDate: string;
  totalAmount: number;
  actualTokenReceived: number;
  refundAmount: number;
  paymentStatus: 'Pending' | 'Paid' | 'Partially Refunded' | 'Refunded';
}

interface TokenLedgerRow {
  id: number;
  bookingId: number;
  bookingNumber: string;
  customerName: string;
  actualAmountReceived: number;
  paymentDate: string;
  paymentMode: string;
  transactionReference: string;
  remarks: string;
}

interface TokenRefundRow {
  id: number;
  bookingId: number;
  bookingNumber: string;
  customerName: string;
  refundAmount: number;
  refundDate: string;
  paymentMode: string;
  transactionReference: string;
  remarks: string;
}

export const TokenPaymentsPage: React.FC = () => {
  const { canManagePayments } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState(0);
  const [summaries, setSummaries] = useState<TokenBookingSummary[]>([]);
  const [ledger, setLedger] = useState<TokenLedgerRow[]>([]);
  const [refundLedger, setRefundLedger] = useState<TokenRefundRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<TokenBookingSummary | null>(null);
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [txnRef, setTxnRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [refundBooking, setRefundBooking] = useState<TokenBookingSummary | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundDate, setRefundDate] = useState(todayIsoDate());
  const [refundMode, setRefundMode] = useState('UPI');
  const [refundRef, setRefundRef] = useState('');
  const [refundRemarks, setRefundRemarks] = useState('');
  const [savingRefund, setSavingRefund] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/token-payments');
      setSummaries(res.data.bookingSummaries || []);
      setLedger(res.data.ledger || []);
      setRefundLedger(res.data.refundLedger || []);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load token payments.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openReceiveModal = (row: TokenBookingSummary) => {
    setSelectedBooking(row);
    setAmount('');
    setPaymentDate(todayIsoDate());
    setPaymentMode('UPI');
    setTxnRef('');
    setRemarks('');
    setFormError(null);
    setDialogOpen(true);
  };

  const openRefundModal = (row: TokenBookingSummary) => {
    setRefundBooking(row);
    setRefundAmount('');
    setRefundDate(todayIsoDate());
    setRefundMode('UPI');
    setRefundRef('');
    setRefundRemarks('');
    setRefundError(null);
    setRefundDialogOpen(true);
  };

  const handleSaveReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/token-payments', {
        bookingId: selectedBooking.bookingId,
        actualAmountReceived: Number(amount),
        paymentDate,
        paymentMode,
        transactionReference: txnRef,
        remarks,
      });
      showToast(`Token receipt recorded for ${selectedBooking.bookingNumber}.`, 'success');
      setDialogOpen(false);
      loadData();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to record token receipt.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundBooking) return;
    setSavingRefund(true);
    setRefundError(null);
    try {
      await api.post('/token-refunds', {
        bookingId: refundBooking.bookingId,
        refundAmount: Number(refundAmount),
        refundDate,
        paymentMode: refundMode,
        transactionReference: refundRef,
        remarks: refundRemarks,
      });
      showToast(`Refund recorded for ${refundBooking.bookingNumber}.`, 'success');
      setRefundDialogOpen(false);
      loadData();
    } catch (err) {
      setRefundError(extractErrorMessage(err, 'Failed to record refund.'));
    } finally {
      setSavingRefund(false);
    }
  };

  const totalReceived = summaries.reduce((s, r) => s + r.actualTokenReceived, 0);
  const totalRefunded = summaries.reduce((s, r) => s + (r.refundAmount || 0), 0);
  const collectedBookingsCount = summaries.filter((r) => r.actualTokenReceived > 0).length;
  const refundedBookingsCount = summaries.filter((r) => (r.refundAmount || 0) > 0).length;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Actual Token Collected
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, color: '#16A34A', mt: 0.5 }}>
              {formatINR(totalReceived)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Total Refund Amount
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, color: '#DC2626', mt: 0.5 }}>
              {formatINR(totalRefunded)}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
              {refundedBookingsCount} booking{refundedBookingsCount === 1 ? '' : 's'} with refund
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Bookings with Token Receipts
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5 }}>
              {collectedBookingsCount} / {summaries.length}
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Paper sx={{ overflow: 'hidden' }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: '1px solid #E2E8F0', px: 2 }}>
          <Tab label="Booking-Wise Token Status" />
          <Tab label="Token Receipt Transactions" />
          <Tab label="Refund Transactions" />
        </Tabs>

        {tab === 0 ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Booking Ref</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Shifting Date</TableCell>
                  <TableCell align="right">Base Amount</TableCell>
                  <TableCell align="right">Actual Received</TableCell>
                  <TableCell align="right">Refund Amount</TableCell>
                  <TableCell>Status</TableCell>
                  {canManagePayments && <TableCell align="right">Action</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={8}><Skeleton height={22} /></TableCell>
                    </TableRow>
                  ))
                ) : (
                  summaries.map((r) => (
                    <TableRow key={r.bookingId} hover>
                      <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{r.bookingNumber}</TableCell>
                      <TableCell>{r.customerName}</TableCell>
                      <TableCell className="font-mono-num">{formatDateDDMMYYYY(r.shiftingDate)}</TableCell>
                      <TableCell align="right" className="font-mono-num">{formatINR(r.totalAmount)}</TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ color: '#16A34A', fontWeight: 600 }}>
                        {formatINR(r.actualTokenReceived)}
                      </TableCell>
                      <TableCell
                        align="right"
                        className="font-mono-num"
                        sx={{ color: (r.refundAmount || 0) > 0 ? '#DC2626' : 'text.secondary', fontWeight: (r.refundAmount || 0) > 0 ? 600 : 400 }}
                      >
                        {(r.refundAmount || 0) > 0 ? formatINR(r.refundAmount) : '—'}
                      </TableCell>
                      <TableCell
                        sx={{
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          color:
                            r.paymentStatus === 'Paid'
                              ? '#16A34A'
                              : r.paymentStatus === 'Partially Refunded'
                                ? '#D97706'
                                : '#DC2626',
                        }}
                      >
                        {r.paymentStatus}
                      </TableCell>
                      {canManagePayments && (
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          <Box sx={{ display: 'inline-flex', gap: 1 }}>
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<PaymentsOutlinedIcon fontSize="small" />}
                              onClick={() => openReceiveModal(r)}
                            >
                              Record Receipt
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              startIcon={<ReplayOutlinedIcon fontSize="small" />}
                              onClick={() => openRefundModal(r)}
                            >
                              Record Refund
                            </Button>
                          </Box>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        ) : tab === 1 ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Booking Ref</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Payment Date</TableCell>
                  <TableCell>Mode</TableCell>
                  <TableCell>Reference</TableCell>
                  <TableCell align="right">Amount Received</TableCell>
                  <TableCell>Remarks</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {ledger.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">
                        No token receipts logged yet.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  ledger.map((l) => (
                    <TableRow key={l.id} hover>
                      <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{l.bookingNumber}</TableCell>
                      <TableCell>{l.customerName}</TableCell>
                      <TableCell className="font-mono-num">{formatDateDDMMYYYY(l.paymentDate)}</TableCell>
                      <TableCell>{l.paymentMode}</TableCell>
                      <TableCell className="font-mono-num">{l.transactionReference || '—'}</TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600, color: '#16A34A' }}>
                        {formatINR(l.actualAmountReceived)}
                      </TableCell>
                      <TableCell>{l.remarks || '—'}</TableCell>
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
                  <TableCell>Customer</TableCell>
                  <TableCell>Refund Date</TableCell>
                  <TableCell>Mode</TableCell>
                  <TableCell>Reference</TableCell>
                  <TableCell align="right">Refund Amount</TableCell>
                  <TableCell>Remarks</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {refundLedger.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">
                        No refund transactions logged yet.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  refundLedger.map((r) => (
                    <TableRow key={r.id} hover>
                      <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{r.bookingNumber}</TableCell>
                      <TableCell>{r.customerName}</TableCell>
                      <TableCell className="font-mono-num">{formatDateDDMMYYYY(r.refundDate)}</TableCell>
                      <TableCell>{r.paymentMode}</TableCell>
                      <TableCell className="font-mono-num">{r.transactionReference || '—'}</TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600, color: '#DC2626' }}>
                        {formatINR(r.refundAmount)}
                      </TableCell>
                      <TableCell>{r.remarks || '—'}</TableCell>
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
          Record Token Receipt · {selectedBooking?.bookingNumber}
        </DialogTitle>
        <form onSubmit={handleSaveReceipt}>
          <DialogContent dividers>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            {selectedBooking && (
              <Box sx={{ mb: 2, p: 1.5, bgcolor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 1 }}>
                <Typography variant="caption" color="text.secondary">
                  Base Amount: {formatINR(selectedBooking.totalAmount)} · Already Received: {formatINR(selectedBooking.actualTokenReceived)}
                </Typography>
              </Box>
            )}
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Actual Amount Received (₹)"
                  type="number"
                  slotProps={{ htmlInput: { min: 1, step: '0.01' } }}
                  fullWidth
                  size="small"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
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
                    <MenuItem value="UPI">UPI</MenuItem>
                    <MenuItem value="NEFT">NEFT</MenuItem>
                    <MenuItem value="IMPS">IMPS</MenuItem>
                    <MenuItem value="RTGS">RTGS</MenuItem>
                    <MenuItem value="Cash">Cash</MenuItem>
                    <MenuItem value="Cheque">Cheque</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Transaction Reference"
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
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} color="inherit">Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Recording...' : 'Save Token Receipt'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={refundDialogOpen} onClose={() => setRefundDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>
          Record Refund Amount · {refundBooking?.bookingNumber}
        </DialogTitle>
        <form onSubmit={handleSaveRefund}>
          <DialogContent dividers>
            {refundError && <Alert severity="error" sx={{ mb: 2 }}>{refundError}</Alert>}
            {refundBooking && (
              <Box sx={{ mb: 2, p: 1.5, bgcolor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 1 }}>
                <Typography variant="caption" color="text.secondary">
                  Base Amount: {formatINR(refundBooking.totalAmount)} · Received: {formatINR(refundBooking.actualTokenReceived)} · Already Refunded: {formatINR(refundBooking.refundAmount || 0)}
                </Typography>
              </Box>
            )}
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Refund Amount (₹)"
                  type="number"
                  slotProps={{ htmlInput: { min: 1, step: '0.01' } }}
                  fullWidth
                  size="small"
                  required
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Refund Date"
                  type="date"
                  fullWidth
                  size="small"
                  required
                  value={refundDate}
                  onChange={(e) => setRefundDate(e.target.value)}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Payment Mode</InputLabel>
                  <Select label="Payment Mode" value={refundMode} onChange={(e) => setRefundMode(e.target.value)}>
                    <MenuItem value="UPI">UPI</MenuItem>
                    <MenuItem value="NEFT">NEFT</MenuItem>
                    <MenuItem value="IMPS">IMPS</MenuItem>
                    <MenuItem value="RTGS">RTGS</MenuItem>
                    <MenuItem value="Cash">Cash</MenuItem>
                    <MenuItem value="Cheque">Cheque</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Transaction Reference"
                  fullWidth
                  size="small"
                  value={refundRef}
                  onChange={(e) => setRefundRef(e.target.value)}
                />
              </Grid>
              <Grid size={12}>
                <TextField
                  label="Remarks"
                  fullWidth
                  size="small"
                  value={refundRemarks}
                  onChange={(e) => setRefundRemarks(e.target.value)}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setRefundDialogOpen(false)} color="inherit">Cancel</Button>
            <Button type="submit" variant="contained" color="error" disabled={savingRefund}>
              {savingRefund ? 'Recording...' : 'Save Refund'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
};
