import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Grid,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import { api, extractErrorMessage } from '../lib/api.ts';
import {
  downloadSampleMisTemplate,
  exportGenericToExcel,
  exportRevenueMisToExcel,
  type MisBookingRow,
} from '../utils/exportUtils.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

interface ParsedImportRow {
  rowNumber: number;
  customerName: string;
  shiftingDate: string;
  shiftingFrom: string;
  shiftingTo: string;
  gstPercentage: string;
  shiftingType: string;
  totalAmount: string;
  insuranceAmount: string;
  vendorName: string;
  remarks: string;
}

interface ImportErrorRow {
  rowNumber: number;
  customerName: string;
  reason: string;
}

function excelSerialToIso(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      const y = String(parsed.y).padStart(4, '0');
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  return String(value ?? '').trim();
}

export const ExcelImportExportPage: React.FC = () => {
  const { profile, canEditBookings, canManagePayments } = useAuth();
  const { showToast } = useToast();
  const canImport = canEditBookings || canManagePayments;

  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [autoCreateVendors, setAutoCreateVendors] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    errorCount: number;
    errors: ImportErrorRow[];
  } | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setImportResult(null);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

      const mapped: ParsedImportRow[] = rawJson.map((row, idx) => {
        // Case-insensitive & flexible column mapping matching exact 20-column Excel structure
        const getCol = (candidates: string[]) => {
          for (const key of Object.keys(row)) {
            const norm = key.trim().toLowerCase();
            if (candidates.includes(norm)) return row[key];
          }
          return '';
        };

        return {
          rowNumber: idx + 2,
          customerName: String(getCol(['customer name', 'customername', 'customer'])).trim(),
          shiftingDate: excelSerialToIso(getCol(['shifting date', 'shiftingdate', 'date'])),
          shiftingFrom: String(getCol(['shifting from', 'shiftingfrom', 'from'])).trim(),
          shiftingTo: String(getCol(['shifting to', 'shiftingto', 'to'])).trim(),
          gstPercentage: String(getCol(['gst %', 'gst%', 'gst percentage', 'gstpercentage', 'gst'])).trim(),
          shiftingType: String(getCol(['shifting type', 'shiftingtype', 'type'])).trim(),
          totalAmount: String(getCol(['total amount', 'totalamount', 'base amount', 'amount'])).trim(),
          insuranceAmount: String(getCol(['insurance amount', 'insuranceamount', 'insurance'])).trim(),
          vendorName: String(getCol(['vendor name', 'vendorname', 'vendor'])).trim(),
          remarks: String(getCol(['remarks', 'notes'])).trim(),
        };
      });

      setParsedRows(mapped);
      showToast(`Parsed ${mapped.length} rows from ${file.name}.`, 'info');
    } catch {
      showToast('Unable to read Excel file. Please upload a valid .xlsx, .xls, or .csv workbook.', 'error');
    }
  };

  const handleRunImport = async () => {
    if (parsedRows.length === 0) return;
    setImporting(true);
    try {
      const res = await api.post('/bookings/import', {
        rows: parsedRows,
        autoCreateVendors,
      });
      setImportResult(res.data);
      if (res.data.importedCount > 0) {
        showToast(`Imported ${res.data.importedCount} bookings with backend recalculation.`, 'success');
      } else {
        showToast('No valid rows imported. Review validation errors below.', 'warning');
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Excel import failed.'), 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleExportMaster = async () => {
    try {
      const res = await api.get('/bookings', { params: { page: 1, pageSize: 500, sortBy: 'serialNo', sortDir: 'asc' } });
      const items: MisBookingRow[] = res.data.items || [];
      if (items.length === 0) {
        showToast('No bookings available to export.', 'warning');
        return;
      }
      exportRevenueMisToExcel(items, `PackYatra_Revenue_MIS_${new Date().toISOString().slice(0, 10)}.xlsx`);
      showToast(`Exported ${items.length} records in 20-column Revenue MIS Excel format.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Export failed.'), 'error');
    }
  };

  const handleDownloadErrorReport = () => {
    if (!importResult || importResult.errors.length === 0) return;
    const rows = importResult.errors.map((e) => ({
      'Excel Row Number': e.rowNumber,
      'Customer Name': e.customerName,
      'Validation Error / Duplicate Reason': e.reason,
    }));
    exportGenericToExcel(rows, 'Import Errors', 'PackYatra_Import_Error_Report.xlsx');
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Grid container spacing={2.5}>
        {/* Export Panel */}
        <Grid size={{ xs: 12, md: 5 }}>
          <Paper sx={{ p: 2.5, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 2 }}>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                Export PackYatra Revenue MIS (20 Columns)
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                Generates an Excel workbook matching the 20-column Revenue MIS ledger, including Sl No, GST, Local 85%/1% TDS/85%-1% TDS/15%, and Line 80%/1% TDS/80%-1% TDS/20%.
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
              <Button variant="contained" startIcon={<DownloadOutlinedIcon />} onClick={handleExportMaster}>
                Export Revenue MIS (.xlsx)
              </Button>
              <Button variant="outlined" startIcon={<DownloadOutlinedIcon />} onClick={downloadSampleMisTemplate}>
                Download Sample Template
              </Button>
            </Box>
          </Paper>
        </Grid>

        {/* Import Panel */}
        <Grid size={{ xs: 12, md: 7 }}>
          <Paper sx={{ p: 2.5, height: '100%' }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
              Import Legacy PackYatra Excel MIS
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, mb: 2 }}>
              Excel formulas and spreadsheet-calculated numbers are ignored. The backend validates customer, shifting type, GST rate, vendor, duplicates, and recalculates every amount cleanly.
            </Typography>

            {!canImport ? (
              <Alert severity="info">Your current role ({profile?.roleName}) has read-only access and cannot import bookings.</Alert>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
                  <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon />}>
                    Choose Excel / CSV File
                    <input type="file" hidden accept=".xlsx,.xls,.csv" onChange={handleFileChange} />
                  </Button>
                  {fileName && (
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      {fileName} ({parsedRows.length} rows detected)
                    </Typography>
                  )}
                </Box>

                <FormControlLabel
                  control={
                    <Checkbox
                      checked={autoCreateVendors}
                      onChange={(e) => setAutoCreateVendors(e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="body2">
                      Automatically register new vendors in Vendor Master if not already present
                    </Typography>
                  }
                />

                {parsedRows.length > 0 && (
                  <Box>
                    <Button
                      variant="contained"
                      startIcon={<CloudUploadOutlinedIcon />}
                      onClick={handleRunImport}
                      disabled={importing}
                    >
                      {importing ? 'Validating & Importing...' : `Validate & Import ${parsedRows.length} Rows`}
                    </Button>
                  </Box>
                )}
              </Box>
            )}
          </Paper>
        </Grid>
      </Grid>

      {importResult && (
        <Paper sx={{ p: 2.5 }}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 2, mb: 2 }}>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                Import Validation Results
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Imported: <strong>{importResult.importedCount}</strong> · Rejected / Errors: <strong>{importResult.errorCount}</strong>
              </Typography>
            </Box>
            {importResult.errors.length > 0 && (
              <Button variant="outlined" color="error" startIcon={<DownloadOutlinedIcon />} onClick={handleDownloadErrorReport}>
                Download Error Report (.xlsx)
              </Button>
            )}
          </Box>

          {importResult.errors.length > 0 && (
            <TableContainer sx={{ maxHeight: 320 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Excel Row</TableCell>
                    <TableCell>Customer Name</TableCell>
                    <TableCell>Validation Error</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {importResult.errors.map((err, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-mono-num">{err.rowNumber}</TableCell>
                      <TableCell>{err.customerName}</TableCell>
                      <TableCell sx={{ color: '#DC2626' }}>{err.reason}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      )}

      {parsedRows.length > 0 && !importResult && (
        <Paper sx={{ overflow: 'hidden' }}>
          <Box sx={{ px: 2.5, py: 1.5, borderBottom: '1px solid #E2E8F0' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
              Staged Rows Preview (Showing first 20 rows)
            </Typography>
          </Box>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Row</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Date</TableCell>
                  <TableCell>From → To</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>GST %</TableCell>
                  <TableCell align="right">Base Amount</TableCell>
                  <TableCell align="right">Insurance</TableCell>
                  <TableCell>Vendor</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {parsedRows.slice(0, 20).map((r) => (
                  <TableRow key={r.rowNumber}>
                    <TableCell className="font-mono-num">{r.rowNumber}</TableCell>
                    <TableCell>{r.customerName || '—'}</TableCell>
                    <TableCell className="font-mono-num">{r.shiftingDate || '—'}</TableCell>
                    <TableCell>{r.shiftingFrom} → {r.shiftingTo}</TableCell>
                    <TableCell>{r.shiftingType || '—'}</TableCell>
                    <TableCell className="font-mono-num">{r.gstPercentage || '—'}</TableCell>
                    <TableCell align="right" className="font-mono-num">{r.totalAmount || '—'}</TableCell>
                    <TableCell align="right" className="font-mono-num">{r.insuranceAmount || '—'}</TableCell>
                    <TableCell>{r.vendorName || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}
    </Box>
  );
};
