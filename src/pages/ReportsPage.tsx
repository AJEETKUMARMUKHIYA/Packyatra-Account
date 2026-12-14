import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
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
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatDateDDMMYYYY, formatINR } from '../utils/formatters.ts';
import { exportGenericToExcel, exportReportToPdf } from '../utils/exportUtils.ts';
import { useToast } from '../context/ToastContext.tsx';

type ReportKey =
  | 'daily-revenue'
  | 'monthly-revenue'
  | 'customer-wise'
  | 'vendor'
  | 'local-shifting'
  | 'line-shifting'
  | 'gst'
  | 'token-collection'
  | 'vendor-payments'
  | 'tds'
  | 'packyatra-revenue';

interface ReportMeta {
  key: ReportKey;
  title: string;
  endpoint: string;
  fixedShiftingType?: 'Local' | 'Line';
}

const REPORTS: ReportMeta[] = [
  { key: 'daily-revenue', title: '1. Daily Revenue Report', endpoint: '/reports/daily-revenue' },
  { key: 'monthly-revenue', title: '2. Monthly Revenue Report', endpoint: '/reports/monthly-revenue' },
  { key: 'customer-wise', title: '3. Customer-wise Revenue Report', endpoint: '/reports/customer-wise' },
  { key: 'vendor', title: '4. Vendor-wise Revenue Report', endpoint: '/reports/vendor' },
  { key: 'local-shifting', title: '5. Local Shifting Report', endpoint: '/reports/shifting-type', fixedShiftingType: 'Local' },
  { key: 'line-shifting', title: '6. Line Shifting Report', endpoint: '/reports/shifting-type', fixedShiftingType: 'Line' },
  { key: 'gst', title: '7. GST Report', endpoint: '/reports/gst' },
  { key: 'token-collection', title: '8. Token Collection Report', endpoint: '/reports/token-collection' },
  { key: 'vendor-payments', title: '9. Vendor Payment Report', endpoint: '/reports/vendor-payments' },
  { key: 'tds', title: '10. TDS Report', endpoint: '/reports/tds' },
  { key: 'packyatra-revenue', title: '11. PackYatra Revenue Report', endpoint: '/reports/packyatra-revenue' },
];

export const ReportsPage: React.FC = () => {
  const { showToast } = useToast();
  const [selectedReport, setSelectedReport] = useState<ReportKey>('daily-revenue');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [month, setMonth] = useState('');
  const [vendorId, setVendorId] = useState('all');
  const [shiftingType, setShiftingType] = useState('all');

  const [vendors, setVendors] = useState<Array<{ id: number; vendorName: string }>>([]);
  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reportMeta = REPORTS.find((r) => r.key === selectedReport)!;

  useEffect(() => {
    api.get('/vendors').then((res) => setVendors(res.data.items || [])).catch(() => {});
  }, []);

  const loadReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const effectiveShiftingType = reportMeta.fixedShiftingType
        ? reportMeta.fixedShiftingType
        : shiftingType === 'all'
          ? undefined
          : shiftingType;

      const res = await api.get(reportMeta.endpoint, {
        params: {
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          month: month || undefined,
          vendorId: vendorId === 'all' ? undefined : vendorId,
          shiftingType: effectiveShiftingType,
        },
      });

      if (selectedReport === 'gst') {
        setRows(res.data.byRate || []);
      } else {
        setRows(res.data.items || []);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to generate report.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [selectedReport, fromDate, toDate, month, vendorId, shiftingType]);

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  const formatCell = (key: string, val: any) => {
    if (val === null || val === undefined || val === '') return '—';
    if (key.toLowerCase().includes('date') && typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) {
      return formatDateDDMMYYYY(val);
    }
    if (
      typeof val === 'number' &&
      /(amount|revenue|gst|tds|payable|share|paid|outstanding|token|total)/i.test(key) &&
      !/(count|percentage|no|id)/i.test(key)
    ) {
      return formatINR(val);
    }
    if (key.toLowerCase().includes('percentage')) {
      return `${val}%`;
    }
    return String(val);
  };

  const humanHeader = (key: string) => {
    const exactMap: Record<string, string> = {
      localShifting85: 'Local Shifting (85%)',
      localTds1: 'Local 1% TDS of 85%',
      localNetPayable: 'Local Shifting (85%) - 1% TDS of 85%',
      lineShifting80: 'Line Shifting (80%)',
      lineTds1: 'Line 1% TDS of 80%',
      lineNetPayable: 'Line Shifting (80%) - 1% TDS of 80%',
      packyatraRevenue15: 'Packyatra Revenue (15%)',
      packyatraRevenue20: 'Packyatra Revenue (20%)',
    };
    if (exactMap[key]) return exactMap[key];
    return key
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, (s) => s.toUpperCase())
      .trim();
  };

  const handleExcel = () => {
    if (rows.length === 0) {
      showToast('No rows to export.', 'warning');
      return;
    }
    const formattedRows = rows.map((r) => {
      const obj: Record<string, unknown> = {};
      for (const col of columns) {
        obj[humanHeader(col)] = r[col];
      }
      return obj;
    });
    exportGenericToExcel(formattedRows, reportMeta.title, `PackYatra_${selectedReport}.xlsx`);
    showToast('Report exported to Excel.', 'success');
  };

  const handlePdf = () => {
    if (rows.length === 0) {
      showToast('No rows to export.', 'warning');
      return;
    }
    const headers = columns.map(humanHeader);
    const body = rows.map((r) => columns.map((c) => formatCell(c, r[c])));
    exportReportToPdf({
      title: reportMeta.title,
      subtitle: `Generated on ${formatDateDDMMYYYY(new Date().toISOString().slice(0, 10))}`,
      headers,
      rows: body,
      filename: `PackYatra_${selectedReport}.pdf`,
    });
    showToast('Report exported to PDF.', 'success');
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Paper sx={{ p: 2.25 }}>
        <Grid container spacing={2} sx={{ alignItems: 'center' }}>
          <Grid size={{ xs: 12, md: 4 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Select Report</InputLabel>
              <Select
                label="Select Report"
                value={selectedReport}
                onChange={(e) => setSelectedReport(e.target.value as ReportKey)}
              >
                {REPORTS.map((r) => (
                  <MenuItem key={r.key} value={r.key}>
                    {r.title}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid size={{ xs: 6, md: 2 }}>
            <TextField
              label="Month (YYYY-MM)"
              type="month"
              size="small"
              fullWidth
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Grid>

          <Grid size={{ xs: 6, md: 2 }}>
            <TextField
              label="From Date"
              type="date"
              size="small"
              fullWidth
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Grid>

          <Grid size={{ xs: 6, md: 2 }}>
            <TextField
              label="To Date"
              type="date"
              size="small"
              fullWidth
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Grid>

          <Grid size={{ xs: 6, md: 2 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Vendor</InputLabel>
              <Select label="Vendor" value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                <MenuItem value="all">All Vendors</MenuItem>
                {vendors.map((v) => (
                  <MenuItem key={v.id} value={String(v.id)}>
                    {v.vendorName}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          {!reportMeta.fixedShiftingType && (
            <Grid size={{ xs: 6, md: 2 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Shifting Type</InputLabel>
                <Select label="Shifting Type" value={shiftingType} onChange={(e) => setShiftingType(e.target.value)}>
                  <MenuItem value="all">All Types</MenuItem>
                  <MenuItem value="Local">Local</MenuItem>
                  <MenuItem value="Line">Line</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          )}

          <Grid size={{ xs: 12, md: 'auto' }} sx={{ ml: 'auto', display: 'flex', gap: 1.5 }}>
            <Button variant="outlined" startIcon={<DownloadOutlinedIcon />} onClick={handleExcel}>
              Export Excel
            </Button>
            <Button variant="contained" startIcon={<PictureAsPdfOutlinedIcon />} onClick={handlePdf}>
              Export PDF
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {error && <Alert severity="error">{error}</Alert>}

      <Paper sx={{ overflow: 'hidden' }}>
        <Box sx={{ px: 2.5, py: 1.75, borderBottom: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            {reportMeta.title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {rows.length} record{rows.length === 1 ? '' : 's'}
          </Typography>
        </Box>

        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                {columns.map((c) => (
                  <TableCell key={c}>{humanHeader(c)}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={Math.max(columns.length, 4)}><Skeleton height={22} /></TableCell>
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={Math.max(columns.length, 4)} align="center" sx={{ py: 5 }}>
                    <Typography variant="body2" color="text.secondary">
                      No report rows found for the selected filters.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r, idx) => (
                  <TableRow key={idx} hover>
                    {columns.map((c) => (
                      <TableCell
                        key={c}
                        className={typeof r[c] === 'number' ? 'font-mono-num' : undefined}
                      >
                        {formatCell(c, r[c])}
                      </TableCell>
                    ))}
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
