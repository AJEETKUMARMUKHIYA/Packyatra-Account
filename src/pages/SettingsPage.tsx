import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Divider,
  Grid,
  Paper,
  Skeleton,
  TextField,
  Typography,
} from '@mui/material';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import { api, extractErrorMessage } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

export const SettingsPage: React.FC = () => {
  const { canManageSettingsAndUsers } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [companyName, setCompanyName] = useState('Packyatra Relocation Private Limited');
  const [tokenPercentage, setTokenPercentage] = useState('10');
  const [localVendorSharePct, setLocalVendorSharePct] = useState('85');
  const [localTdsPct, setLocalTdsPct] = useState('1');
  const [localPackyatraPct, setLocalPackyatraPct] = useState('15');
  const [lineVendorSharePct, setLineVendorSharePct] = useState('80');
  const [lineTdsPct, setLineTdsPct] = useState('1');
  const [linePackyatraPct, setLinePackyatraPct] = useState('20');
  const [gstRates, setGstRates] = useState('0,10,18');

  useEffect(() => {
    api
      .get('/calculations/settings')
      .then((res) => {
        const s = res.data.structured;
        const rows = res.data.settings || [];
        const companyRow = rows.find((r: any) => r.settingKey === 'COMPANY_NAME');
        if (companyRow) setCompanyName(companyRow.settingValue);
        if (s) {
          setTokenPercentage(String(s.tokenPercentage));
          setLocalVendorSharePct(String(s.localVendorSharePct));
          setLocalTdsPct(String(s.localTdsPct));
          setLocalPackyatraPct(String(s.localPackyatraPct));
          setLineVendorSharePct(String(s.lineVendorSharePct));
          setLineTdsPct(String(s.lineTdsPct));
          setLinePackyatraPct(String(s.linePackyatraPct));
          setGstRates((s.allowedGstRates || [0, 10, 18]).join(','));
        }
      })
      .catch((err) => showToast(extractErrorMessage(err, 'Failed to load settings.'), 'error'))
      .finally(() => setLoading(false));
  }, []);

  if (!canManageSettingsAndUsers) {
    return <Alert severity="error">Only Administrators can modify Application Settings.</Alert>;
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/calculations/settings', {
        companyName,
        tokenPercentage: Number(tokenPercentage),
        localVendorSharePct: Number(localVendorSharePct),
        localTdsPct: Number(localTdsPct),
        localPackyatraPct: Number(localPackyatraPct),
        lineVendorSharePct: Number(lineVendorSharePct),
        lineTdsPct: Number(lineTdsPct),
        linePackyatraPct: Number(linePackyatraPct),
        gstRates,
      });
      showToast('Application calculation percentages updated in database.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to save settings.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 880 }}>
      <Paper sx={{ p: 3 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
          Configurable Financial Rates & Calculation Rules
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2.5 }}>
          All new bookings and backend calculation previews use these configured percentages. Existing historical bookings retain their calculation snapshots unless edited and saved.
        </Typography>

        {loading ? (
          <Skeleton height={240} />
        ) : (
          <form onSubmit={handleSave}>
            <Grid container spacing={2.5}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Company Legal Name" fullWidth size="small" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }}>
                <TextField label="Expected Token %" type="number" fullWidth size="small" value={tokenPercentage} onChange={(e) => setTokenPercentage(e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }}>
                <TextField label="Allowed GST Slabs" fullWidth size="small" value={gstRates} onChange={(e) => setGstRates(e.target.value)} helperText="Comma-separated (e.g. 0,10,18)" />
              </Grid>

              <Grid size={12}><Divider /></Grid>

              <Grid size={12}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Local Shifting Rules</Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField label="Local Vendor Share %" type="number" fullWidth size="small" value={localVendorSharePct} onChange={(e) => setLocalVendorSharePct(e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField label="Local TDS % (of Vendor Share)" type="number" fullWidth size="small" value={localTdsPct} onChange={(e) => setLocalTdsPct(e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField label="PackYatra Local Margin %" type="number" fullWidth size="small" value={localPackyatraPct} onChange={(e) => setLocalPackyatraPct(e.target.value)} />
              </Grid>

              <Grid size={12}><Divider /></Grid>

              <Grid size={12}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Line Shifting Rules</Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField label="Line Vendor Share %" type="number" fullWidth size="small" value={lineVendorSharePct} onChange={(e) => setLineVendorSharePct(e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField label="Line TDS % (of Vendor Share)" type="number" fullWidth size="small" value={lineTdsPct} onChange={(e) => setLineTdsPct(e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField label="PackYatra Line Margin %" type="number" fullWidth size="small" value={linePackyatraPct} onChange={(e) => setLinePackyatraPct(e.target.value)} />
              </Grid>

              <Grid size={12} sx={{ mt: 1 }}>
                <Button type="submit" variant="contained" startIcon={<SaveOutlinedIcon />} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Financial Configuration'}
                </Button>
              </Grid>
            </Grid>
          </form>
        )}
      </Paper>
    </Box>
  );
};
