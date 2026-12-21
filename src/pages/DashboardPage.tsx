import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Grid,
  Paper,
  Skeleton,
  TextField,
  Typography,
} from '@mui/material';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatINR, formatINRCompact } from '../utils/formatters.ts';

interface SummaryResponse {
  kpis: {
    totalBookings: number;
    totalBaseRevenue: number;
    totalGstAmount: number;
    totalRevenueIncludingGst: number;
    actualTokenCollected: number;
    totalLocalShiftingAmount: number;
    totalLineShiftingAmount: number;
    totalLocalVendorShare: number;
    totalLineVendorShare: number;
    totalLocalTds: number;
    totalLineTds: number;
    totalLocalNetPayable: number;
    totalLineNetPayable: number;
    totalTds: number;
    totalPackYatraRevenue: number;
    localPackYatraRevenue: number;
    linePackYatraRevenue: number;
    totalInsuranceAmount: number;
    insuredBookingsCount: number;
    totalRefundAmount: number;
    refundedBookingsCount: number;
    totalOtherExpenses: number;
    otherExpensesCount: number;
  };
  charts: {
    monthlyRevenue: Array<{
      month: string;
      baseRevenue: number;
      gstAmount: number;
      totalWithGst: number;
      localRevenue: number;
      lineRevenue: number;
      insuranceAmount: number;
      tdsAmount: number;
      packyatraTotal: number;
      localCount: number;
      lineCount: number;
      totalCount: number;
    }>;
    localVsLineRevenue: Array<{
      name: string;
      baseRevenue: number;
      vendorShare: number;
      packyatraRevenue: number;
      count: number;
    }>;
    gstSummary: Array<{
      rate: string;
      percentage: number;
      baseAmount: number;
      gstAmount: number;
      totalWithGst: number;
      count: number;
    }>;
    vendorPaymentSummary: Array<{
      vendorName: string;
      grossShare: number;
      tds: number;
      netPayable: number;
      amountPaid: number;
      outstanding: number;
    }>;
    packyatraRevenueTrend: Array<{
      month: string;
      localRevenue: number;
      lineRevenue: number;
      insuranceAmount: number;
      tdsAmount: number;
      packyatraTotal: number;
    }>;
    monthlyBookingCount: Array<{
      month: string;
      localCount: number;
      lineCount: number;
      totalCount: number;
    }>;
  };
}

const DATE_PRESETS = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'prevMonth', label: 'Previous Month' },
  { id: 'fy', label: 'This Financial Year' },
  { id: 'custom', label: 'Custom Date Range' },
];

const PIE_COLORS = ['#1D4ED8', '#0EA5E9', '#16A34A', '#D97706'];

export const DashboardPage: React.FC = () => {
  const [datePreset, setDatePreset] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { datePreset };
      if (datePreset === 'custom') {
        if (fromDate) params.fromDate = fromDate;
        if (toDate) params.toDate = toDate;
      }
      const res = await api.get<SummaryResponse>('/bookings/summary', { params });
      if (!res.data || typeof res.data !== 'object' || !res.data.kpis || !res.data.charts) {
        throw new Error('Financial summary response was incomplete. Please try refreshing.');
      }
      setData(res.data);
    } catch (err) {
      setData(null);
      setError(extractErrorMessage(err, 'Failed to load financial dashboard.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (datePreset !== 'custom' || (fromDate && toDate)) {
      loadSummary();
    }
  }, [datePreset, fromDate, toDate]);

  const k = data?.kpis;

  const kpiCards = k
    ? [
        { label: 'Total Bookings', value: String(k.totalBookings), sub: 'Active shifting orders', accent: '#1D4ED8' },
        { label: 'Total Base Revenue', value: formatINR(k.totalBaseRevenue), sub: 'Excl. GST base total', accent: '#0F172A' },
        { label: 'Total GST Amount', value: formatINR(k.totalGstAmount), sub: '0% / 5% / 10% / 18% accrued', accent: '#0284C7' },
        { label: 'Total Revenue Incl. GST', value: formatINR(k.totalRevenueIncludingGst), sub: 'Customer billed total', accent: '#1D4ED8' },
        { label: 'Actual Token Collected', value: formatINR(k.actualTokenCollected), sub: 'Advance receipts logged', accent: '#16A34A' },
        { label: 'Total Local Shifting', value: formatINR(k.totalLocalShiftingAmount), sub: 'Base revenue (Local)', accent: '#0F172A' },
        { label: 'Total Line Shifting', value: formatINR(k.totalLineShiftingAmount), sub: 'Base revenue (Line)', accent: '#0F172A' },
        { label: 'Local Vendor Share (85%)', value: formatINR(k.totalLocalVendorShare), sub: `TDS 1%: ${formatINR(k.totalLocalTds)} · Net (85% - 1% TDS): ${formatINR(k.totalLocalNetPayable)}`, accent: '#0F172A' },
        { label: 'Line Vendor Share (80%)', value: formatINR(k.totalLineVendorShare), sub: `TDS 1%: ${formatINR(k.totalLineTds)} · Net (80% - 1% TDS): ${formatINR(k.totalLineNetPayable)}`, accent: '#0F172A' },
        { label: 'Local Shifting (85%) - 1% TDS of 85%', value: formatINR(k.totalLocalNetPayable), sub: `After deducting ${formatINR(k.totalLocalTds)} TDS`, accent: '#1D4ED8' },
        { label: 'Line Shifting (80%) - 1% TDS of 80%', value: formatINR(k.totalLineNetPayable), sub: `After deducting ${formatINR(k.totalLineTds)} TDS`, accent: '#0284C7' },
        { label: 'Total TDS (1%)', value: formatINR(k.totalTds), sub: 'Deducted on vendor share', accent: '#0F172A' },
        { label: 'Total PackYatra Revenue', value: formatINR(k.totalPackYatraRevenue), sub: `15%: ${formatINRCompact(k.localPackYatraRevenue)} · 20%: ${formatINRCompact(k.linePackYatraRevenue)} · Ins: ${formatINRCompact(k.totalInsuranceAmount || 0)} · TDS: ${formatINRCompact(k.totalTds || 0)}`, accent: '#16A34A' },
        {
          label: 'Total Insurance Amount',
          value: formatINR(k.totalInsuranceAmount || 0),
          sub:
            (k.insuredBookingsCount || 0) > 0
              ? `${k.insuredBookingsCount} insured booking${k.insuredBookingsCount === 1 ? '' : 's'}`
              : 'Optional insurance entries',
          accent: '#0284C7',
        },
        {
          label: 'Refund Amount',
          value: formatINR(k.totalRefundAmount || 0),
          sub:
            (k.refundedBookingsCount || 0) > 0
              ? `${k.refundedBookingsCount} refunded booking${k.refundedBookingsCount === 1 ? '' : 's'}`
              : 'Token refunds issued',
          accent: '#DC2626',
        },
        {
          label: 'Other Expenses',
          value: formatINR(k.totalOtherExpenses || 0),
          sub:
            (k.otherExpensesCount || 0) > 0
              ? `${k.otherExpensesCount} expense entr${k.otherExpensesCount === 1 ? 'y' : 'ies'}`
              : 'Non-booking expenses',
          accent: '#D97706',
        },
      ]
    : [];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {/* Date Filter Bar */}
      <Paper sx={{ p: 2 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, bgcolor: '#F1F5F9', p: 0.5, borderRadius: 1.5 }}>
            {DATE_PRESETS.map((p) => (
              <Button
                key={p.id}
                size="small"
                onClick={() => setDatePreset(p.id)}
                sx={{
                  px: 1.5,
                  py: 0.6,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  bgcolor: datePreset === p.id ? '#FFFFFF' : 'transparent',
                  color: datePreset === p.id ? '#1D4ED8' : '#475569',
                  boxShadow: datePreset === p.id ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
                  '&:hover': { bgcolor: datePreset === p.id ? '#FFFFFF' : '#E2E8F0' },
                }}
              >
                {p.label}
              </Button>
            ))}
          </Box>

          {datePreset === 'custom' && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <TextField
                label="From Date"
                type="date"
                size="small"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                label="To Date"
                type="date"
                size="small"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <Button variant="contained" size="small" onClick={loadSummary}>
                Apply Range
              </Button>
            </Box>
          )}
        </Box>
      </Paper>

      {error && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={loadSummary}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {/* 16 KPI Cards */}
      <Grid container spacing={2}>
        {loading
          ? Array.from({ length: 16 }).map((_, i) => (
              <Grid key={i} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
                <Paper sx={{ p: 2.25 }}>
                  <Skeleton width="55%" height={18} />
                  <Skeleton width="80%" height={32} sx={{ mt: 1 }} />
                  <Skeleton width="65%" height={16} sx={{ mt: 0.75 }} />
                </Paper>
              </Grid>
            ))
          : kpiCards.map((card) => (
              <Grid key={card.label} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
                <Paper sx={{ p: 2.25, height: '100%' }}>
                  <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, display: 'block' }}>
                    {card.label}
                  </Typography>
                  <Typography
                    variant="h6"
                    className="font-mono-num"
                    sx={{ color: card.accent, fontWeight: 700, mt: 0.75, fontSize: '1.22rem' }}
                  >
                    {card.value}
                  </Typography>
                  <Typography variant="caption" sx={{ color: '#64748B', display: 'block', mt: 0.5 }}>
                    {card.sub}
                  </Typography>
                </Paper>
              </Grid>
            ))}
      </Grid>

      {/* 6 Charts */}
      {!loading && data?.kpis && data?.charts && (
        <Grid container spacing={2.5}>
          {/* 1. Monthly Revenue */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <Paper sx={{ p: 2.5, height: 360, display: 'flex', flexDirection: 'column' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                Monthly Revenue (Base vs GST vs Total + GST)
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', mb: 2 }}>
                Calculated from database bookings in selected range
              </Typography>
              <Box sx={{ flex: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.monthlyRevenue ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: any) => formatINR(val)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="baseRevenue" name="Base Revenue" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="gstAmount" name="GST Amount" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="totalWithGst" name="Total + GST" fill="#0F172A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Paper>
          </Grid>

          {/* 2. Local vs Line Shifting Revenue */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <Paper sx={{ p: 2.5, height: 360, display: 'flex', flexDirection: 'column' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                Local vs Line Shifting Revenue Breakdown
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', mb: 2 }}>
                Base Revenue, Vendor Share, and PackYatra Margin
              </Typography>
              <Box sx={{ flex: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.localVsLineRevenue ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: any) => formatINR(val)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="baseRevenue" name="Base Amount" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="vendorShare" name="Vendor Share" fill="#64748B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="packyatraRevenue" name="PackYatra Revenue" fill="#16A34A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Paper>
          </Grid>

          {/* 3. GST Collection Summary */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <Paper sx={{ p: 2.5, height: 360, display: 'flex', flexDirection: 'column' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                GST Collection Summary (0% / 5% / 10% / 18%)
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', mb: 2 }}>
                Accrued GST amount distribution by tax slab
              </Typography>
              <Box sx={{ flex: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.charts.gstSummary ?? []}
                      dataKey="totalWithGst"
                      nameKey="rate"
                      cx="50%"
                      cy="50%"
                      outerRadius={95}
                      label={({ name, value }) => `${name}: ${formatINRCompact(value)}`}
                    >
                      {(data.charts.gstSummary ?? []).map((entry, index) => (
                        <Cell key={entry.rate} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: any) => formatINR(val)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </Box>
            </Paper>
          </Grid>

          {/* 4. Vendor Payment Summary */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <Paper sx={{ p: 2.5, height: 360, display: 'flex', flexDirection: 'column' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                Vendor Payment Summary (Net Payable vs Paid vs Balance)
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', mb: 2 }}>
                Net of 1% TDS on gross vendor share
              </Typography>
              <Box sx={{ flex: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.vendorPaymentSummary ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="vendorName" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: any) => formatINR(val)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="amountPaid" name="Paid" stackId="a" fill="#16A34A" />
                    <Bar dataKey="outstanding" name="Outstanding" stackId="a" fill="#D97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Paper>
          </Grid>

          {/* 5. PackYatra Revenue Trend */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <Paper sx={{ p: 2.5, height: 360, display: 'flex', flexDirection: 'column' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                PackYatra Revenue Trend (15% Local + 20% Line + Insurance + TDS)
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', mb: 2 }}>
                Monthly breakdown of 15% Local, 20% Line, Insurance, and 1% TDS
              </Typography>
              <Box sx={{ flex: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.charts.packyatraRevenueTrend ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: any) => formatINR(val)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="localRevenue" name="Local (15%)" stroke="#1D4ED8" strokeWidth={2} />
                    <Line type="monotone" dataKey="lineRevenue" name="Line (20%)" stroke="#0284C7" strokeWidth={2} />
                    <Line type="monotone" dataKey="insuranceAmount" name="Insurance" stroke="#D97706" strokeWidth={2} />
                    <Line type="monotone" dataKey="tdsAmount" name="TDS (1%)" stroke="#DC2626" strokeWidth={2} />
                    <Line type="monotone" dataKey="packyatraTotal" name="Total Margin" stroke="#16A34A" strokeWidth={2.5} />
                  </LineChart>
                </ResponsiveContainer>
              </Box>
            </Paper>
          </Grid>

          {/* 6. Monthly Booking Count */}
          <Grid size={{ xs: 12, lg: 6 }}>
            <Paper sx={{ p: 2.5, height: 360, display: 'flex', flexDirection: 'column' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                Monthly Booking Count
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', mb: 2 }}>
                Volume of Local vs Line bookings per month
              </Typography>
              <Box sx={{ flex: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.monthlyBookingCount ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="localCount" name="Local Bookings" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="lineCount" name="Line Bookings" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Paper>
          </Grid>
        </Grid>
      )}
    </Box>
  );
};
