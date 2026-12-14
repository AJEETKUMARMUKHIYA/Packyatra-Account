import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  IconButton,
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
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import SearchIcon from '@mui/icons-material/Search';
import { api, extractErrorMessage } from '../lib/api.ts';
import { formatDateDDMMYYYY, formatINR } from '../utils/formatters.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

interface VendorItem {
  id: number;
  vendorName: string;
  contactPerson: string;
  mobileNumber: string;
  emailAddress: string;
  address: string;
  gstNumber: string;
  panNumber: string;
  bankAccountDetails: string;
  ifscCode: string;
  vendorType: 'Local' | 'Line' | 'Both';
  status: 'Active' | 'Inactive';
  bookingCount: number;
  grossVendorShare: number;
  totalTds: number;
  localNetPayable: number;
  lineNetPayable: number;
  netPayable: number;
  totalPaid: number;
  outstandingPayable: number;
}

interface VendorDetailResponse {
  vendor: VendorItem;
  bookings: Array<{
    id: number;
    bookingNumber: string;
    customerName: string;
    shiftingDate: string;
    shiftingFrom: string;
    shiftingTo: string;
    shiftingType: string;
    totalAmount: number;
    localShifting85: number;
    localTds1: number;
    localNetPayable: number;
    lineShifting80: number;
    lineTds1: number;
    lineNetPayable: number;
    grossVendorShare: number;
    tdsAmount: number;
    netVendorPayable: number;
  }>;
  payments: Array<{
    id: number;
    bookingNumber: string;
    customerName: string;
    amountPaid: number;
    paymentDate: string;
    paymentMode: string;
    transactionReference: string;
    paymentStatus: string;
  }>;
  tdsRecords: Array<{
    id: number;
    bookingNumber: string;
    shiftingDate: string;
    shiftingType: string;
    grossVendorShare: number;
    tdsPercentage: number;
    tdsAmount: number;
    financialYear: string;
    paymentStatus: string;
  }>;
}

export const VendorManagementPage: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const canEdit = profile?.roleName === 'Admin' || profile?.roleName === 'Accountant' || profile?.roleName === 'Operations';

  const [vendors, setVendors] = useState<VendorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VendorItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [formState, setFormState] = useState({
    vendorName: '',
    contactPerson: '',
    mobileNumber: '',
    emailAddress: '',
    address: '',
    gstNumber: '',
    panNumber: '',
    bankAccountDetails: '',
    ifscCode: '',
    vendorType: 'Both' as 'Local' | 'Line' | 'Both',
    status: 'Active' as 'Active' | 'Inactive',
  });

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState<VendorDetailResponse | null>(null);
  const [detailTab, setDetailTab] = useState(0);

  const loadVendors = async () => {
    setLoading(true);
    try {
      const res = await api.get('/vendors');
      setVendors(res.data.items || []);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load vendors.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVendors();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setFormError(null);
    setFormState({
      vendorName: '',
      contactPerson: '',
      mobileNumber: '',
      emailAddress: '',
      address: '',
      gstNumber: '',
      panNumber: '',
      bankAccountDetails: '',
      ifscCode: '',
      vendorType: 'Both',
      status: 'Active',
    });
    setFormOpen(true);
  };

  const openEdit = (v: VendorItem) => {
    setEditing(v);
    setFormError(null);
    setFormState({
      vendorName: v.vendorName,
      contactPerson: v.contactPerson,
      mobileNumber: v.mobileNumber,
      emailAddress: v.emailAddress,
      address: v.address,
      gstNumber: v.gstNumber,
      panNumber: v.panNumber,
      bankAccountDetails: v.bankAccountDetails,
      ifscCode: v.ifscCode,
      vendorType: v.vendorType,
      status: v.status,
    });
    setFormOpen(true);
  };

  const openDetail = async (id: number) => {
    try {
      const res = await api.get<VendorDetailResponse>(`/vendors/${id}`);
      setDetailData(res.data);
      setDetailTab(0);
      setDetailOpen(true);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load vendor history.'), 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await api.put(`/vendors/${editing.id}`, formState);
        showToast('Vendor updated successfully.', 'success');
      } else {
        await api.post('/vendors', formState);
        showToast('Vendor created successfully.', 'success');
      }
      setFormOpen(false);
      loadVendors();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to save vendor.'));
    } finally {
      setSaving(false);
    }
  };

  const filtered = vendors.filter(
    (v) =>
      v.vendorName.toLowerCase().includes(search.toLowerCase()) ||
      v.contactPerson.toLowerCase().includes(search.toLowerCase()) ||
      v.gstNumber.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Paper sx={{ p: 2, display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'space-between', alignItems: 'center' }}>
        <TextField
          size="small"
          placeholder="Search vendor name, contact, GSTIN..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          slotProps={{
            input: {
              startAdornment: <SearchIcon fontSize="small" sx={{ mr: 0.75, color: '#64748B' }} />,
            },
          }}
          sx={{ minWidth: { xs: '100%', sm: 300 } }}
        />
        {canEdit && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            Add Vendor
          </Button>
        )}
      </Paper>

      <Paper sx={{ overflow: 'hidden' }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Vendor Name</TableCell>
                <TableCell>Contact & Mobile</TableCell>
                <TableCell>GST / PAN</TableCell>
                <TableCell>Type</TableCell>
                <TableCell align="right">Bookings</TableCell>
                <TableCell align="right">Gross Share</TableCell>
                <TableCell align="right">TDS (1%)</TableCell>
                <TableCell align="right">Local (85% - 1% TDS)</TableCell>
                <TableCell align="right">Line (80% - 1% TDS)</TableCell>
                <TableCell align="right">Net Payable</TableCell>
                <TableCell align="right">Paid</TableCell>
                <TableCell align="right">Outstanding</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="center">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={14}><Skeleton height={22} /></TableCell>
                  </TableRow>
                ))
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={14} align="center" sx={{ py: 5 }}>
                    <Typography variant="body2" color="text.secondary">
                      No vendors found.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((v) => (
                  <TableRow key={v.id} hover>
                    <TableCell sx={{ fontWeight: 600 }}>{v.vendorName}</TableCell>
                    <TableCell sx={{ fontSize: '0.78rem' }}>
                      {v.contactPerson || '—'} · {v.mobileNumber || '—'}
                    </TableCell>
                    <TableCell className="font-mono-num" sx={{ fontSize: '0.75rem' }}>
                      {v.gstNumber || '—'} / {v.panNumber || '—'}
                    </TableCell>
                    <TableCell>{v.vendorType}</TableCell>
                    <TableCell align="right" className="font-mono-num">{v.bookingCount}</TableCell>
                    <TableCell align="right" className="font-mono-num">{formatINR(v.grossVendorShare)}</TableCell>
                    <TableCell align="right" className="font-mono-num">{formatINR(v.totalTds)}</TableCell>
                    <TableCell align="right" className="font-mono-num">{formatINR(v.localNetPayable)}</TableCell>
                    <TableCell align="right" className="font-mono-num">{formatINR(v.lineNetPayable)}</TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>{formatINR(v.netPayable)}</TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ color: '#16A34A' }}>{formatINR(v.totalPaid)}</TableCell>
                    <TableCell align="right" className="font-mono-num" sx={{ color: v.outstandingPayable > 0 ? '#D97706' : '#64748B', fontWeight: 600 }}>
                      {formatINR(v.outstandingPayable)}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, color: v.status === 'Active' ? '#16A34A' : '#64748B' }}>
                      {v.status}
                    </TableCell>
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title="View Vendor Ledger">
                        <IconButton size="small" onClick={() => openDetail(v.id)}>
                          <VisibilityOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {canEdit && (
                        <Tooltip title="Edit Vendor">
                          <IconButton size="small" color="primary" onClick={() => openEdit(v)}>
                            <EditOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Add / Edit Vendor Dialog */}
      <Dialog open={formOpen} onClose={() => setFormOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>{editing ? 'Edit Vendor Profile' : 'Add New Vendor'}</DialogTitle>
        <form onSubmit={handleSave}>
          <DialogContent dividers>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Vendor Name" fullWidth size="small" required value={formState.vendorName} onChange={(e) => setFormState({ ...formState, vendorName: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Contact Person" fullWidth size="small" value={formState.contactPerson} onChange={(e) => setFormState({ ...formState, contactPerson: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Mobile Number" fullWidth size="small" value={formState.mobileNumber} onChange={(e) => setFormState({ ...formState, mobileNumber: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Email Address" type="email" fullWidth size="small" value={formState.emailAddress} onChange={(e) => setFormState({ ...formState, emailAddress: e.target.value })} />
              </Grid>
              <Grid size={12}>
                <TextField label="Address" fullWidth size="small" value={formState.address} onChange={(e) => setFormState({ ...formState, address: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="GST Number" fullWidth size="small" value={formState.gstNumber} onChange={(e) => setFormState({ ...formState, gstNumber: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="PAN Number" fullWidth size="small" value={formState.panNumber} onChange={(e) => setFormState({ ...formState, panNumber: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Bank Account Details" fullWidth size="small" value={formState.bankAccountDetails} onChange={(e) => setFormState({ ...formState, bankAccountDetails: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="IFSC Code" fullWidth size="small" value={formState.ifscCode} onChange={(e) => setFormState({ ...formState, ifscCode: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Vendor Type</InputLabel>
                  <Select label="Vendor Type" value={formState.vendorType} onChange={(e) => setFormState({ ...formState, vendorType: e.target.value as any })}>
                    <MenuItem value="Local">Local</MenuItem>
                    <MenuItem value="Line">Line</MenuItem>
                    <MenuItem value="Both">Both</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Status</InputLabel>
                  <Select label="Status" value={formState.status} onChange={(e) => setFormState({ ...formState, status: e.target.value as any })}>
                    <MenuItem value="Active">Active</MenuItem>
                    <MenuItem value="Inactive">Inactive</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setFormOpen(false)} color="inherit">Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving...' : 'Save Vendor'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Vendor Detail Ledger Dialog */}
      <Dialog open={detailOpen} onClose={() => setDetailOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>
          Vendor Ledger · {detailData?.vendor.vendorName}
        </DialogTitle>
        {detailData && (
          <DialogContent dividers>
            <Grid container spacing={1.5} sx={{ mb: 2 }}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography variant="caption" color="text.secondary">Contact & Phone</Typography>
                <Typography variant="body2">{detailData.vendor.contactPerson} · {detailData.vendor.mobileNumber}</Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography variant="caption" color="text.secondary">GSTIN / PAN</Typography>
                <Typography variant="body2" className="font-mono-num">{detailData.vendor.gstNumber || '—'} · {detailData.vendor.panNumber || '—'}</Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography variant="caption" color="text.secondary">Bank & IFSC</Typography>
                <Typography variant="body2" className="font-mono-num">{detailData.vendor.bankAccountDetails || '—'} ({detailData.vendor.ifscCode || '—'})</Typography>
              </Grid>
            </Grid>
            <Divider />
            <Tabs value={detailTab} onChange={(_, v) => setDetailTab(v)} sx={{ mb: 1.5 }}>
              <Tab label={`Bookings (${detailData.bookings.length})`} />
              <Tab label={`Payment History (${detailData.payments.length})`} />
              <Tab label={`TDS Ledger (${detailData.tdsRecords.length})`} />
            </Tabs>

            {detailTab === 0 && (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Booking Ref</TableCell>
                      <TableCell>Customer</TableCell>
                      <TableCell>Date</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell align="right">Gross Share</TableCell>
                      <TableCell align="right">TDS</TableCell>
                      <TableCell align="right">Local (85% - 1% TDS)</TableCell>
                      <TableCell align="right">Line (80% - 1% TDS)</TableCell>
                      <TableCell align="right">Net Payable</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {detailData.bookings.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell className="font-mono-num">{b.bookingNumber}</TableCell>
                        <TableCell>{b.customerName}</TableCell>
                        <TableCell className="font-mono-num">{formatDateDDMMYYYY(b.shiftingDate)}</TableCell>
                        <TableCell>{b.shiftingType}</TableCell>
                        <TableCell align="right" className="font-mono-num">{formatINR(b.grossVendorShare)}</TableCell>
                        <TableCell align="right" className="font-mono-num">{formatINR(b.tdsAmount)}</TableCell>
                        <TableCell align="right" className="font-mono-num">
                          {b.shiftingType === 'Local' ? formatINR(b.localNetPayable) : '—'}
                        </TableCell>
                        <TableCell align="right" className="font-mono-num">
                          {b.shiftingType === 'Line' ? formatINR(b.lineNetPayable) : '—'}
                        </TableCell>
                        <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>{formatINR(b.netVendorPayable)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            {detailTab === 1 && (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Booking Ref</TableCell>
                      <TableCell>Date</TableCell>
                      <TableCell>Mode</TableCell>
                      <TableCell>Reference</TableCell>
                      <TableCell align="right">Amount Paid</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {detailData.payments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono-num">{p.bookingNumber}</TableCell>
                        <TableCell className="font-mono-num">{formatDateDDMMYYYY(p.paymentDate)}</TableCell>
                        <TableCell>{p.paymentMode}</TableCell>
                        <TableCell className="font-mono-num">{p.transactionReference || '—'}</TableCell>
                        <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600, color: '#16A34A' }}>{formatINR(p.amountPaid)}</TableCell>
                        <TableCell>{p.paymentStatus}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            {detailTab === 2 && (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Booking Ref</TableCell>
                      <TableCell>FY</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell align="right">Gross Share</TableCell>
                      <TableCell align="right">TDS (1%)</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {detailData.tdsRecords.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="font-mono-num">{t.bookingNumber}</TableCell>
                        <TableCell className="font-mono-num">{t.financialYear}</TableCell>
                        <TableCell>{t.shiftingType}</TableCell>
                        <TableCell align="right" className="font-mono-num">{formatINR(t.grossVendorShare)}</TableCell>
                        <TableCell align="right" className="font-mono-num" sx={{ fontWeight: 600 }}>{formatINR(t.tdsAmount)}</TableCell>
                        <TableCell>{t.paymentStatus}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setDetailOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
