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
  tokenDate: string;
  totalAmount: number;
  expectedTokenAmount: number;
  actualTokenReceived: number;
  outstandingTokenAmount: number;
  paymentStatus: 'Pending' | 'Partially Paid' | 'Paid';
}

interface TokenLedgerRow {
  id: number;
  bookingId: number;
  bookingNumber: string;
  customerName: string;
  tokenDate: string | null;
  expectedTokenAmount: number;
  actualAmountReceived: number;
  paymentDate: string;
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

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/token-payments');
      setSummaries(res.data.bookingSummaries || []);
      setLedger(res.data.ledger || []);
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
    setAmount(row.outstandingTokenAmount > 0 ? String(row.outstandingTokenAmount) : '');
    setPaymentDate(todayIsoDate());
    setPaymentMode('UPI');
    setTxnRef('');
    setRemarks('');
    setFormError(null);
    setDialogOpen(true);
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

  const totalExpected = summaries.reduce((s, r) => s + r.expectedTokenAmount, 0);
  const totalReceived = summaries.reduce((s, r) => s + r.actualTokenReceived, 0);
  const totalOutstanding = summaries.reduce((s, r) => s + r.outstandingTokenAmount, 0);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Expected Token Total (10%)
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5 }}>
              {formatINR(totalExpected)}
            </Typography>
          </Paper>
        </Grid>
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
              Pending Token Collection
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
          <Tab label="Booking-Wise Token Status" />
          <Tab label="Token Receipt Transactions" />
        </Tabs>

        {tab === 0 ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Booking Ref</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Token Date</TableCell>
                  <TableCell align="right">Base Amount</TableCell>
                  <TableCell align="right">Expected Token (10%)</TableCell>
                  <TableCell align="right">Actual Received</TableCell>
                  <TableCell align="right">Outstanding</TableCell>
                  <TableCell>Status</TableCell>
                  {canManagePayments && <TableCell align="right">Action</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={9}><Skeleton height={22} /></TableCell>
                    </TableRow>
                  ))
                ) : (
                  summaries.map((r) => (
                    <TableRow key={r.bookingId} hover>
                      <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{r.bookingNumber}</TableCell>
                      <TableCell>{r.customerName}</TableCell>
                      <TableCell className="font-mono-num">{formatDateDDMMYYYY(r.tokenDate)}</TableCell>
                      <TableCell align="right" className="font-mono-num">{formatINR(r.totalAmount)}</TableCell>
                      <TableCell align="right" className="font-mono-num">{formatINR(r.expectedTokenAmount)}</TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ color: '#16A34A', fontWeight: 600 }}>
                        {formatINR(r.actualTokenReceived)}
                      </TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ color: r.outstandingTokenAmount > 0 ? '#D97706' : '#64748B' }}>
                        {formatINR(r.outstandingTokenAmount)}
                      </TableCell>
                      <TableCell
                        sx={{
                          fontWeight: 600,
                          color:
                            r.paymentStatus === 'Paid'
                              ? '#16A34A'
                              : r.paymentStatus === 'Partially Paid'
                                ? '#D97706'
                                : '#DC2626',
                        }}
                      >
                        {r.paymentStatus}
                      </TableCell>
                      {canManagePayments && (
                        <TableCell align="right">
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<PaymentsOutlinedIcon fontSize="small" />}
                            onClick={() => openReceiveModal(r)}
                          >
                            Record Receipt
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
                  Expected (10%): {formatINR(selectedBooking.expectedTokenAmount)} · Already Received: {formatINR(selectedBooking.actualTokenReceived)} · Outstanding: {formatINR(selectedBooking.outstandingTokenAmount)}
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
    </Box>
  );
};
