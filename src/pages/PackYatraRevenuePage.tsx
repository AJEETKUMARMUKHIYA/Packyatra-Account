import React, { useEffect, useState } from 'react';
import {
  Box,
  Grid,
  Paper,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatDateDDMMYYYY, formatINR } from '../utils/formatters.ts';
import { useToast } from '../context/ToastContext.tsx';

interface PackYatraRow {
  bookingId: number;
  serialNo: number;
  bookingNumber: string;
  shiftingDate: string;
  customerName: string;
  vendorName: string;
  shiftingType: 'Local' | 'Line';
  totalAmount: number;
  packyatraRevenue15: number;
  packyatraRevenue20: number;
  insuranceAmount?: number;
  tdsAmount?: number;
  packyatraRevenue: number;
}

export const PackYatraRevenuePage: React.FC = () => {
  const { showToast } = useToast();
  const [items, setItems] = useState<PackYatraRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/reports/packyatra-revenue')
      .then((res) => setItems(res.data.items || []))
      .catch((err) => showToast(extractErrorMessage(err, 'Failed to load PackYatra revenue.'), 'error'))
      .finally(() => setLoading(false));
  }, []);

  const total15 = items.reduce((s, r) => s + r.packyatraRevenue15, 0);
  const total20 = items.reduce((s, r) => s + r.packyatraRevenue20, 0);
  const totalInsurance = items.reduce((s, r) => s + (r.insuranceAmount || 0), 0);
  const totalTds = items.reduce((s, r) => s + (r.tdsAmount || 0), 0);
  const totalRevenue = items.reduce((s, r) => s + r.packyatraRevenue, 0);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Local Shifting Commission (15%)
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5, color: '#1D4ED8' }}>
              {formatINR(total15)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Line Shifting Commission (20%)
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5, color: '#0284C7' }}>
              {formatINR(total20)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Insurance Amount
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5, color: '#0284C7' }}>
              {formatINR(totalInsurance)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              TDS (1%)
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5, color: '#0F172A' }}>
              {formatINR(totalTds)}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <Paper sx={{ p: 2.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              Total PackYatra Net Margin
            </Typography>
            <Typography variant="h6" className="font-mono-num" sx={{ fontWeight: 700, mt: 0.5, color: '#16A34A' }}>
              {formatINR(totalRevenue)}
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Paper sx={{ overflow: 'hidden' }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Sl No</TableCell>
                <TableCell>Booking Ref</TableCell>
                <TableCell>Shifting Date</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>Vendor</TableCell>
                <TableCell>Type</TableCell>
                <TableCell align="right">Base Amount</TableCell>
                <TableCell align="right">PackYatra 15% (Local)</TableCell>
                <TableCell align="right">PackYatra 20% (Line)</TableCell>
                <TableCell align="right">Insurance</TableCell>
                <TableCell align="right">TDS (1%)</TableCell>
                <TableCell align="right">Total Margin</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={12}><Skeleton height={22} /></TableCell>
                  </TableRow>
                ))
              ) : (
                items.map((r) => (
                  <TableRow key={r.bookingId} hover>
                    <TableCell className="font-mono-num">{r.serialNo}</TableCell>
                    <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>{r.bookingNumber}</TableCell>
                    <TableCell className="font-mono-num">{formatDateDDMMYYYY(r.shiftingDate)}</TableCell>
                    <TableCell>{r.customerName}</TableCell>
                    <TableCell>{r.vendorName}</TableCell>
                    <TableCell>{r.shiftingType}</TableCell>
                    <TableCell align="right" className="font-mono-num">{formatINR(r.totalAmount)}</TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Local' ? formatINR(r.packyatraRevenue15) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Line' ? formatINR(r.packyatraRevenue20) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {(r.insuranceAmount || 0) > 0 ? formatINR(r.insuranceAmount || 0) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {formatINR(r.tdsAmount || 0)}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 700, color: '#16A34A' }}>
                      {formatINR(r.packyatraRevenue)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Box>
  );
};
