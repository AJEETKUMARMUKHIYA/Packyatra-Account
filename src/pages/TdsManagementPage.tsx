import React, { useEffect, useState } from 'react';
import {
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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatDateDDMMYYYY, formatINR, todayIsoDate } from '../utils/formatters.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

interface TdsRow {
  id: number;
  bookingNumber: string;
  customerName: string;
  shiftingDate: string;
  vendorName: string;
  panNumber: string;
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
  financialYear: string;
  paymentStatus: string;
  depositedDate: string;
  challanNumber: string;
}

export const TdsManagementPage: React.FC = () => {
  const { canManageTax } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<TdsRow[]>([]);
  const [summary, setSummary] = useState({
    localTdsTotal: 0,
    lineTdsTotal: 0,
    localNetPayableTotal: 0,
    lineNetPayableTotal: 0,
    totalTds: 0,
    depositedTotal: 0,
    pendingDepositTotal: 0,
  });
  const [loading, setLoading] = useState(true);
  const [fyFilter, setFyFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  const [editTarget, setEditTarget] = useState<TdsRow | null>(null);
  const [status, setStatus] = useState('Deposited');
  const [depositedDate, setDepositedDate] = useState(todayIsoDate());
  const [challanNumber, setChallanNumber] = useState('');
  const [saving, setSaving] = useState(false);

  const loadTds = async () => {
    setLoading(true);
    try {
      const res = await api.get('/tds', {
        params: {
          financialYear: fyFilter,
          shiftingType: typeFilter,
        },
      });
      setItems(res.data.items || []);
      setSummary(res.data.summary || summary);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load TDS register.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTds();
  }, [fyFilter, typeFilter]);

  const openUpdate = (row: TdsRow) => {
    setEditTarget(row);
    setStatus(row.paymentStatus);
    setDepositedDate(row.depositedDate || todayIsoDate());
    setChallanNumber(row.challanNumber || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSaving(true);
    try {
      await api.put(`/tds/${editTarget.id}`, {
        paymentStatus: status,
        depositedDate: status === 'Deposited' ? depositedDate : null,
        challanNumber,
      });
      showToast('TDS deposit status updated.', 'success');
      setEditTarget(null);
      loadTds();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update TDS record.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const uniqueFys = Array.from(new Set(items.map((i) => i.financialYear))).filter(Boolean);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Paper sx={{ p: 2, display: 'flex', flexWrap: 'wrap', gap: 2 }}>
        <FormControl size="small" sx={{ minWidth: 160 }}>
          <InputLabel>Financial Year</InputLabel>
          <Select label="Financial Year" value={fyFilter} onChange={(e) => setFyFilter(e.target.value)}>
            <MenuItem value="all">All Financial Years</MenuItem>
            {uniqueFys.map((fy) => (
              <MenuItem key={fy} value={fy}>{fy}</MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl size="small" sx={{ minWidth: 160 }}>
          <InputLabel>Shifting Type</InputLabel>
          <Select label="Shifting Type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <MenuItem value="all">All (Local & Line)</MenuItem>
            <MenuItem value="Local">Local TDS (1% of 85%)</MenuItem>
            <MenuItem value="Line">Line TDS (1% of 80%)</MenuItem>
          </Select>
        </FormControl>
      </Paper>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Local TDS (1% of 85%)</Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5 }}>{formatINR(summary.localTdsTotal)}</Typography>
            <Typography variant="caption" color="text.secondary">
              Net (85% - 1% TDS): {formatINR(summary.localNetPayableTotal)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Line TDS (1% of 80%)</Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5 }}>{formatINR(summary.lineTdsTotal)}</Typography>
            <Typography variant="caption" color="text.secondary">
              Net (80% - 1% TDS): {formatINR(summary.lineNetPayableTotal)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Deposited TDS</Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, color: '#16A34A', mt: 0.5 }}>{formatINR(summary.depositedTotal)}</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Pending Challan Deposit</Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, color: '#D97706', mt: 0.5 }}>{formatINR(summary.pendingDepositTotal)}</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Paper sx={{ overflow: 'hidden' }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Booking Ref</TableCell>
                <TableCell>Vendor Name</TableCell>
                <TableCell>PAN</TableCell>
                <TableCell>Shifting Type</TableCell>
                <TableCell>Financial Year</TableCell>
                <TableCell align="right">Gross Vendor Share</TableCell>
                <TableCell align="right">TDS %</TableCell>
                <TableCell align="right">TDS Amount</TableCell>
                <TableCell align="right">Local (85% - 1% TDS)</TableCell>
                <TableCell align="right">Line (80% - 1% TDS)</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Challan / Date</TableCell>
                {canManageTax && <TableCell align="right">Action</TableCell>}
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
                items.map((r) => (
                  <TableRow key={r.id} hover>
                    <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{r.bookingNumber}</TableCell>
                    <TableCell>{r.vendorName}</TableCell>
                    <TableCell className="font-mono-num">{r.panNumber || '—'}</TableCell>
                    <TableCell>{r.shiftingType}</TableCell>
                    <TableCell className="font-mono-num">{r.financialYear}</TableCell>
                    <TableCell align="right" className="font-mono-num">{formatINR(r.grossVendorShare)}</TableCell>
                    <TableCell align="right" className="font-mono-num">{r.tdsPercentage}%</TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 700 }}>{formatINR(r.tdsAmount)}</TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Local' ? formatINR(r.localNetPayable) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Line' ? formatINR(r.lineNetPayable) : '—'}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, color: r.paymentStatus === 'Deposited' ? '#16A34A' : '#D97706' }}>
                      {r.paymentStatus}
                    </TableCell>
                    <TableCell className="font-mono-num">
                      {r.challanNumber ? `${r.challanNumber} (${formatDateDDMMYYYY(r.depositedDate)})` : '—'}
                    </TableCell>
                    {canManageTax && (
                      <TableCell align="right">
                        <Button size="small" variant="outlined" onClick={() => openUpdate(r)}>
                          Update Challan
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={Boolean(editTarget)} onClose={() => setEditTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>Update TDS Challan · {editTarget?.bookingNumber}</DialogTitle>
        <form onSubmit={handleSave}>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid size={12}>
                <FormControl fullWidth size="small">
                  <InputLabel>TDS Status</InputLabel>
                  <Select label="TDS Status" value={status} onChange={(e) => setStatus(e.target.value)}>
                    <MenuItem value="Accrued">Accrued</MenuItem>
                    <MenuItem value="Deducted - Pending Deposit">Deducted - Pending Deposit</MenuItem>
                    <MenuItem value="Deposited">Deposited</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={12}>
                <TextField label="Challan No (ITNS 281)" fullWidth size="small" value={challanNumber} onChange={(e) => setChallanNumber(e.target.value)} />
              </Grid>
              <Grid size={12}>
                <TextField label="Deposit Date" type="date" fullWidth size="small" value={depositedDate} onChange={(e) => setDepositedDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setEditTarget(null)} color="inherit">Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>Save</Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
};
