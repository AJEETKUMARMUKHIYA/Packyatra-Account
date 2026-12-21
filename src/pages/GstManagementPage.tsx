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
import AddIcon from '@mui/icons-material/Add';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatDateDDMMYYYY, formatINR, todayIsoDate } from '../utils/formatters.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

export const GstManagementPage: React.FC = () => {
  const { canManageTax } = useAuth();
  const { showToast } = useToast();

  const [gstFilter, setGstFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);

  const [byRate, setByRate] = useState<any[]>([]);
  const [byMonth, setByMonth] = useState<any[]>([]);
  const [remittances, setRemittances] = useState<any[]>([]);
  const [totals, setTotals] = useState({
    totalGstCollected: 0,
    totalGstDeposited: 0,
    netGstLiabilityRemaining: 0,
  });

  const [remitOpen, setRemitOpen] = useState(false);
  const [periodMonth, setPeriodMonth] = useState(new Date().toISOString().slice(0, 7));
  const [gstPct, setGstPct] = useState('18');
  const [amountDeposited, setAmountDeposited] = useState('');
  const [depositedDate, setDepositedDate] = useState(todayIsoDate());
  const [challanRef, setChallanRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadGst = async () => {
    setLoading(true);
    try {
      const res = await api.get('/reports/gst', {
        params: {
          gstPercentage: gstFilter === 'all' ? undefined : gstFilter,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
      });
      setByRate(res.data.byRate || []);
      setByMonth(res.data.byMonth || []);
      setRemittances(res.data.remittances || []);
      setTotals(res.data.totals || { totalGstCollected: 0, totalGstDeposited: 0, netGstLiabilityRemaining: 0 });
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load GST report.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGst();
  }, [gstFilter, fromDate, toDate]);

  const handleSaveRemittance = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/gst/remittances', {
        periodMonth,
        gstPercentage: Number(gstPct),
        amountDeposited: Number(amountDeposited),
        depositedDate,
        challanReference: challanRef,
        remarks,
      });
      showToast('GST remittance deposit recorded.', 'success');
      setRemitOpen(false);
      loadGst();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to record GST remittance.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Paper sx={{ p: 2, display: 'flex', flexWrap: 'wrap', gap: 1.5, justifyContent: 'space-between', alignItems: 'center' }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel>GST Slab</InputLabel>
            <Select label="GST Slab" value={gstFilter} onChange={(e) => setGstFilter(e.target.value)}>
              <MenuItem value="all">All Slabs (0/5/10/18%)</MenuItem>
              <MenuItem value="0">0%</MenuItem>
              <MenuItem value="5">5%</MenuItem>
              <MenuItem value="10">10%</MenuItem>
              <MenuItem value="18">18%</MenuItem>
            </Select>
          </FormControl>
          <TextField size="small" type="date" label="From" value={fromDate} onChange={(e) => setFromDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField size="small" type="date" label="To" value={toDate} onChange={(e) => setToDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        </Box>

        {canManageTax && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setRemitOpen(true)}>
            Record GST Challan Deposit
          </Button>
        )}
      </Paper>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Total GST Accrued / Billed
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5 }}>
              {formatINR(totals.totalGstCollected)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Actual GST Remitted / Deposited
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, color: '#16A34A', mt: 0.5 }}>
              {formatINR(totals.totalGstDeposited)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Unremitted GST Balance
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, color: totals.netGstLiabilityRemaining > 0 ? '#D97706' : '#16A34A', mt: 0.5 }}>
              {formatINR(totals.netGstLiabilityRemaining)}
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Paper sx={{ overflow: 'hidden' }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: '1px solid #E2E8F0', px: 2 }}>
          <Tab label="GST Slab Summary" />
          <Tab label="Month-Wise GST Report" />
          <Tab label="Actual GST Remittances" />
        </Tabs>

        {loading ? (
          <Box sx={{ p: 3 }}><Skeleton height={160} /></Box>
        ) : tab === 0 ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>GST Percentage</TableCell>
                  <TableCell align="right">Booking Count</TableCell>
                  <TableCell align="right">Total Base Amount</TableCell>
                  <TableCell align="right">GST Amount</TableCell>
                  <TableCell align="right">Total Including GST</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {byRate.map((r) => (
                  <TableRow key={r.gstPercentage} hover>
                    <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{r.gstPercentage}%</TableCell>
                    <TableCell align="right" className="font-mono-num">{r.bookingCount}</TableCell>
                    <TableCell align="right" className="font-mono-num">{formatINR(r.totalBaseAmount)}</TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>{formatINR(r.gstAmount)}</TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 700 }}>{formatINR(r.totalWithGst)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        ) : tab === 1 ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Month</TableCell>
                  <TableCell>GST %</TableCell>
                  <TableCell align="right">Bookings</TableCell>
                  <TableCell align="right">Base Amount</TableCell>
                  <TableCell align="right">GST Amount</TableCell>
                  <TableCell align="right">Total + GST</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {byMonth.map((m, idx) => (
                  <TableRow key={idx} hover>
                    <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{m.month}</TableCell>
                    <TableCell className="font-mono-num">{m.gstPercentage}%</TableCell>
                    <TableCell align="right" className="font-mono-num">{m.bookingCount}</TableCell>
                    <TableCell align="right" className="font-mono-num">{formatINR(m.totalBaseAmount)}</TableCell>
                    <TableCell align="right" className="font-mono-num">{formatINR(m.gstAmount)}</TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>{formatINR(m.totalWithGst)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Period Month</TableCell>
                  <TableCell>GST %</TableCell>
                  <TableCell>Deposited Date</TableCell>
                  <TableCell>Challan Reference</TableCell>
                  <TableCell align="right">Amount Deposited</TableCell>
                  <TableCell>Remarks</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {remittances.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">
                        No GST challan deposits recorded yet. Accrued GST is tracked separately from deposited tax.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  remittances.map((rem) => (
                    <TableRow key={rem.id} hover>
                      <TableCell className="font-mono-num">{rem.periodMonth}</TableCell>
                      <TableCell className="font-mono-num">{rem.gstPercentage}%</TableCell>
                      <TableCell className="font-mono-num">{formatDateDDMMYYYY(rem.depositedDate)}</TableCell>
                      <TableCell className="font-mono-num">{rem.challanReference || '—'}</TableCell>
                      <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600, color: '#16A34A' }}>
                        {formatINR(rem.amountDeposited)}
                      </TableCell>
                      <TableCell>{rem.remarks || '—'}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={remitOpen} onClose={() => setRemitOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>Record GST Challan Deposit</DialogTitle>
        <form onSubmit={handleSaveRemittance}>
          <DialogContent dividers>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Period Month (YYYY-MM)" fullWidth size="small" required value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>GST Rate</InputLabel>
                  <Select label="GST Rate" value={gstPct} onChange={(e) => setGstPct(e.target.value)}>
                    <MenuItem value="5">5%</MenuItem>
                    <MenuItem value="10">10%</MenuItem>
                    <MenuItem value="18">18%</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Amount Deposited (₹)" type="number" slotProps={{ htmlInput: { min: 1, step: '0.01' } }} fullWidth size="small" required value={amountDeposited} onChange={(e) => setAmountDeposited(e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Deposited Date" type="date" fullWidth size="small" required value={depositedDate} onChange={(e) => setDepositedDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
              </Grid>
              <Grid size={12}>
                <TextField label="Challan / PMT-06 Reference" fullWidth size="small" value={challanRef} onChange={(e) => setChallanRef(e.target.value)} />
              </Grid>
              <Grid size={12}>
                <TextField label="Remarks" fullWidth size="small" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setRemitOpen(false)} color="inherit">Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>Save Deposit</Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
};
