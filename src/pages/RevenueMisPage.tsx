import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  FormControl,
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
  TableSortLabel,
  TextField,
  Typography,
} from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import SearchIcon from '@mui/icons-material/Search';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatDateDDMMYYYY, formatINR } from '../utils/formatters.ts';
import { exportRevenueMisToExcel, type MisBookingRow } from '../utils/exportUtils.ts';
import { useToast } from '../context/ToastContext.tsx';

interface VendorOption {
  id: number;
  vendorName: string;
}

export const RevenueMisPage: React.FC = () => {
  const { showToast } = useToast();
  const [rows, setRows] = useState<MisBookingRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [sortBy, setSortBy] = useState('serialNo');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [search, setSearch] = useState('');
  const [shiftingType, setShiftingType] = useState('all');
  const [gstPercentage, setGstPercentage] = useState('all');
  const [vendorId, setVendorId] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  useEffect(() => {
    api
      .get('/vendors')
      .then((res) => setVendors(res.data.items || []))
      .catch(() => {});
  }, []);

  const fetchMis = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/bookings', {
        params: {
          page: page + 1,
          pageSize,
          sortBy,
          sortDir,
          search: search || undefined,
          shiftingType: shiftingType === 'all' ? undefined : shiftingType,
          gstPercentage: gstPercentage === 'all' ? undefined : gstPercentage,
          vendorId: vendorId === 'all' ? undefined : vendorId,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
      });
      setRows(res.data.items || []);
      setTotalCount(res.data.totalCount || 0);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load Revenue MIS data.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchMis();
    }, 180);
    return () => clearTimeout(timer);
  }, [page, pageSize, sortBy, sortDir, search, shiftingType, gstPercentage, vendorId, fromDate, toDate]);

  const handleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const handleExportAll = async () => {
    try {
      const res = await api.get('/bookings', {
        params: {
          page: 1,
          pageSize: 500,
          sortBy,
          sortDir,
          search: search || undefined,
          shiftingType: shiftingType === 'all' ? undefined : shiftingType,
          gstPercentage: gstPercentage === 'all' ? undefined : gstPercentage,
          vendorId: vendorId === 'all' ? undefined : vendorId,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
      });
      const exportRows: MisBookingRow[] = res.data.items || [];
      if (exportRows.length === 0) {
        showToast('No records available to export.', 'warning');
        return;
      }
      exportRevenueMisToExcel(exportRows, `PackYatra_Revenue_MIS_${new Date().toISOString().slice(0, 10)}.xlsx`);
      showToast(`Exported ${exportRows.length} rows in 20-column Revenue MIS Excel format.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Excel export failed.'), 'error');
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {/* Filter & Export Toolbar */}
      <Paper sx={{ p: 2 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', justifyContent: 'space-between' }}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', flex: 1 }}>
            <TextField
              size="small"
              placeholder="Search customer, route, vendor..."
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
              sx={{ minWidth: 230 }}
            />

            <FormControl size="small" sx={{ minWidth: 130 }}>
              <InputLabel>Shifting Type</InputLabel>
              <Select
                label="Shifting Type"
                value={shiftingType}
                onChange={(e) => {
                  setPage(0);
                  setShiftingType(e.target.value);
                }}
              >
                <MenuItem value="all">All Types</MenuItem>
                <MenuItem value="Local">Local</MenuItem>
                <MenuItem value="Line">Line</MenuItem>
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: 110 }}>
              <InputLabel>GST %</InputLabel>
              <Select
                label="GST %"
                value={gstPercentage}
                onChange={(e) => {
                  setPage(0);
                  setGstPercentage(e.target.value);
                }}
              >
                <MenuItem value="all">All Slabs</MenuItem>
                <MenuItem value="0">0%</MenuItem>
                <MenuItem value="5">5%</MenuItem>
                <MenuItem value="10">10%</MenuItem>
                <MenuItem value="18">18%</MenuItem>
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: 170 }}>
              <InputLabel>Vendor</InputLabel>
              <Select
                label="Vendor"
                value={vendorId}
                onChange={(e) => {
                  setPage(0);
                  setVendorId(e.target.value);
                }}
              >
                <MenuItem value="all">All Vendors</MenuItem>
                {vendors.map((v) => (
                  <MenuItem key={v.id} value={String(v.id)}>
                    {v.vendorName}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              size="small"
              type="date"
              label="From"
              value={fromDate}
              onChange={(e) => {
                setPage(0);
                setFromDate(e.target.value);
              }}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              size="small"
              type="date"
              label="To"
              value={toDate}
              onChange={(e) => {
                setPage(0);
                setToDate(e.target.value);
              }}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Box>

          <Button
            variant="contained"
            startIcon={<DownloadOutlinedIcon />}
            onClick={handleExportAll}
            sx={{ flexShrink: 0 }}
          >
            Export 20-Col Excel
          </Button>
        </Box>
      </Paper>

      {error && <Alert severity="error">{error}</Alert>}

      {/* Exact 20-Column Revenue MIS Grid */}
      <Paper sx={{ overflow: 'hidden' }}>
        <TableContainer sx={{ maxHeight: 'calc(100vh - 290px)' }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === 'serialNo'}
                    direction={sortBy === 'serialNo' ? sortDir : 'asc'}
                    onClick={() => handleSort('serialNo')}
                  >
                    Sl No
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === 'customerName'}
                    direction={sortBy === 'customerName' ? sortDir : 'asc'}
                    onClick={() => handleSort('customerName')}
                  >
                    Customer Name
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === 'shiftingDate'}
                    direction={sortBy === 'shiftingDate' ? sortDir : 'asc'}
                    onClick={() => handleSort('shiftingDate')}
                  >
                    Shifting Date
                  </TableSortLabel>
                </TableCell>
                <TableCell>Shifting From</TableCell>
                <TableCell>Shifting To</TableCell>
                <TableCell align="right">GST %</TableCell>
                <TableCell>Shifting Type</TableCell>
                <TableCell align="right">
                  <TableSortLabel
                    active={sortBy === 'totalAmount'}
                    direction={sortBy === 'totalAmount' ? sortDir : 'asc'}
                    onClick={() => handleSort('totalAmount')}
                  >
                    Total Amount
                  </TableSortLabel>
                </TableCell>
                <TableCell align="right">GST Amount</TableCell>
                <TableCell align="right">Total + GST</TableCell>
                <TableCell>Vendor Name</TableCell>
                <TableCell align="right">Local Shifting (85%)</TableCell>
                <TableCell align="right">Local 1% TDS of 85%</TableCell>
                <TableCell align="right">Local Shifting (85%) - 1% TDS of 85%</TableCell>
                <TableCell align="right">Line Shifting (80%)</TableCell>
                <TableCell align="right">Line 1% TDS of 80%</TableCell>
                <TableCell align="right">Line Shifting (80%) - 1% TDS of 80%</TableCell>
                <TableCell align="right">Packyatra Revenue (15%)</TableCell>
                <TableCell align="right">Packyatra Revenue (20%)</TableCell>
                <TableCell align="right">Insurance Amount</TableCell>
                <TableCell>Remarks</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <TableRow key={idx}>
                    {Array.from({ length: 21 }).map((__, c) => (
                      <TableCell key={c}>
                        <Skeleton height={20} width={70} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={21} align="center" sx={{ py: 5 }}>
                    <Typography variant="body2" color="text.secondary">
                      No Revenue MIS records match your current filters.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id} hover>
                    <TableCell className="font-mono-num">{r.serialNo}</TableCell>
                    <TableCell sx={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{r.customerName}</TableCell>
                    <TableCell className="font-mono-num" sx={{ whiteSpace: 'nowrap' }}>
                      {formatDateDDMMYYYY(r.shiftingDate)}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.shiftingFrom}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.shiftingTo}</TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.gstPercentage}%
                    </TableCell>
                    <TableCell
                      sx={{
                        fontWeight: 600,
                        color: r.shiftingType === 'Local' ? '#1D4ED8' : '#0284C7',
                      }}
                    >
                      {r.shiftingType}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>
                      {formatINR(r.totalAmount)}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {formatINR(r.gstAmount)}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>
                      {formatINR(r.totalWithGst)}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.vendorName}</TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Local' ? formatINR(r.localShifting85) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Local' ? formatINR(r.localTds1) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>
                      {r.shiftingType === 'Local' ? formatINR(r.localNetPayable) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Line' ? formatINR(r.lineShifting80) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.shiftingType === 'Line' ? formatINR(r.lineTds1) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>
                      {r.shiftingType === 'Line' ? formatINR(r.lineNetPayable) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ color: '#16A34A', fontWeight: 600 }}>
                      {r.shiftingType === 'Local' ? formatINR(r.packyatraRevenue15) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ color: '#16A34A', fontWeight: 600 }}>
                      {r.shiftingType === 'Line' ? formatINR(r.packyatraRevenue20) : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.insuranceAmount !== null && r.insuranceAmount !== undefined ? formatINR(r.insuranceAmount) : '—'}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 240, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {r.remarks || '—'}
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
          onPageChange={(_, newPage) => setPage(newPage)}
          rowsPerPage={pageSize}
          onRowsPerPageChange={(e) => {
            setPageSize(Number(e.target.value));
            setPage(0);
          }}
          rowsPerPageOptions={[10, 25, 50, 100]}
        />
      </Paper>
    </Box>
  );
};
