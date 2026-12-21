import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Alert,
  AppBar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined';
import AddBoxOutlinedIcon from '@mui/icons-material/AddBoxOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import MoneyOffOutlinedIcon from '@mui/icons-material/MoneyOffOutlined';
import TrendingUpOutlinedIcon from '@mui/icons-material/TrendingUpOutlined';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractErrorMessage } from '../lib/api.ts';

const DRAWER_WIDTH = 256;

interface NavGroup {
  label: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ReactNode;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Operations & MIS',
    items: [
      { to: '/', label: 'Dashboard', icon: <DashboardOutlinedIcon fontSize="small" /> },
      { to: '/revenue-mis', label: 'Revenue MIS', icon: <TableChartOutlinedIcon fontSize="small" /> },
      { to: '/bookings', label: 'Booking Management', icon: <AddBoxOutlinedIcon fontSize="small" /> },
    ],
  },
  {
    label: 'Payments & Vendors',
    items: [
      { to: '/token-payments', label: 'Token Payments', icon: <PaymentsOutlinedIcon fontSize="small" /> },
      { to: '/vendors', label: 'Vendor Management', icon: <LocalShippingOutlinedIcon fontSize="small" /> },
      { to: '/vendor-payments', label: 'Vendor Payments', icon: <AccountBalanceWalletOutlinedIcon fontSize="small" /> },
      { to: '/other-expenses', label: 'Other Expenses', icon: <MoneyOffOutlinedIcon fontSize="small" /> },
    ],
  },
  {
    label: 'Tax & Revenue',
    items: [
      { to: '/packyatra-revenue', label: 'PackYatra Revenue', icon: <TrendingUpOutlinedIcon fontSize="small" /> },
      { to: '/gst', label: 'GST Management', icon: <ReceiptLongOutlinedIcon fontSize="small" /> },
      { to: '/tds', label: 'TDS Management', icon: <AccountBalanceOutlinedIcon fontSize="small" /> },
    ],
  },
  {
    label: 'Reports & Data',
    items: [
      { to: '/reports', label: 'Reports', icon: <AssessmentOutlinedIcon fontSize="small" /> },
      { to: '/excel-import-export', label: 'Excel Import / Export', icon: <UploadFileOutlinedIcon fontSize="small" /> },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/users', label: 'User Management', icon: <GroupOutlinedIcon fontSize="small" /> },
      { to: '/settings', label: 'Application Settings', icon: <SettingsOutlinedIcon fontSize="small" /> },
    ],
  },
];

const PAGE_TITLES: Record<string, string> = {
  '/': 'Financial Overview Dashboard',
  '/revenue-mis': 'Revenue MIS Register (20-Column Ledger)',
  '/bookings': 'Booking Management',
  '/token-payments': 'Token Payment Management',
  '/vendors': 'Vendor Management',
  '/vendor-payments': 'Vendor Payment Management',
  '/other-expenses': 'Other Expenses Management',
  '/packyatra-revenue': 'PackYatra Revenue Management',
  '/gst': 'GST Management & Remittances',
  '/tds': 'TDS Management',
  '/reports': 'Downloadable Revenue & Compliance Reports',
  '/excel-import-export': 'Excel MIS Import & Export',
  '/users': 'User Management & Access Roles',
  '/settings': 'Application Settings',
};

export const LayoutShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, signOutUser } = useAuth();
  const { showToast } = useToast();

  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const currentTitle = PAGE_TITLES[location.pathname] || 'PackYatra Accounting System';

  const handleLogout = async () => {
    await signOutUser();
    navigate('/login', { replace: true });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      showToast('Password updated successfully.', 'success');
      setPasswordDialogOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError(extractErrorMessage(err, 'Failed to update password.'));
    } finally {
      setSavingPassword(false);
    }
  };

  const sidebarContent = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: '#FFFFFF' }}>
      <Box sx={{ px: 2.5, py: 2.25, borderBottom: '1px solid #E2E8F0' }}>
        <Typography
          variant="subtitle1"
          sx={{ fontWeight: 700, color: '#0F172A', lineHeight: 1.2, letterSpacing: '-0.01em' }}
        >
          PackYatra Accounting
        </Typography>
        <Typography variant="caption" sx={{ color: '#64748B', display: 'block', mt: 0.25 }}>
          Packyatra Relocation Pvt. Ltd.
        </Typography>
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', py: 1.5, px: 1.25 }}>
        {NAV_GROUPS.map((group) => (
          <Box key={group.label} sx={{ mb: 1.75 }}>
            <Typography
              variant="caption"
              sx={{
                px: 1.5,
                py: 0.5,
                display: 'block',
                color: '#64748B',
                fontWeight: 600,
                fontSize: '0.7rem',
              }}
            >
              {group.label}
            </Typography>
            <List disablePadding>
              {group.items.map((item) => {
                const active = location.pathname === item.to;
                return (
                  <ListItemButton
                    key={item.to}
                    component={NavLink}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    sx={{
                      borderRadius: 1.5,
                      mb: 0.25,
                      py: 0.8,
                      px: 1.5,
                      color: active ? '#1D4ED8' : '#334155',
                      bgcolor: active ? '#EFF6FF' : 'transparent',
                      '&:hover': {
                        bgcolor: active ? '#EFF6FF' : '#F8FAFC',
                      },
                    }}
                  >
                    <ListItemIcon
                      sx={{
                        minWidth: 32,
                        color: active ? '#1D4ED8' : '#64748B',
                      }}
                    >
                      {item.icon}
                    </ListItemIcon>
                    <ListItemText
                      primary={item.label}
                      slotProps={{
                        primary: {
                          noWrap: true,
                          sx: {
                            fontSize: '0.84rem',
                            fontWeight: active ? 600 : 500,
                          },
                        },
                      }}
                    />
                  </ListItemButton>
                );
              })}
            </List>
          </Box>
        ))}
      </Box>

      <Divider />
      <Box sx={{ px: 2.25, py: 1.5, bgcolor: '#F8FAFC' }}>
        <Typography variant="caption" noWrap sx={{ color: '#0F172A', display: 'block', fontWeight: 600 }}>
          {profile?.displayName || profile?.username || 'Signed In'}
        </Typography>
        <Typography variant="caption" noWrap sx={{ color: '#64748B', display: 'block', mb: 1 }}>
          Role: {profile?.roleName || 'Viewer'}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<KeyOutlinedIcon fontSize="small" />}
            onClick={() => {
              setPasswordError(null);
              setPasswordDialogOpen(true);
            }}
            sx={{ flex: 1, fontSize: '0.72rem', py: 0.4 }}
          >
            Password
          </Button>
          <Button
            size="small"
            variant="outlined"
            color="error"
            startIcon={<LogoutOutlinedIcon fontSize="small" />}
            onClick={handleLogout}
            sx={{ flex: 1, fontSize: '0.72rem', py: 0.4 }}
          >
            Logout
          </Button>
        </Box>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: '#F8FAFC' }}>
      {isDesktop ? (
        <Drawer
          variant="permanent"
          sx={{
            width: DRAWER_WIDTH,
            flexShrink: 0,
            '& .MuiDrawer-paper': {
              width: DRAWER_WIDTH,
              boxSizing: 'border-box',
              borderRight: '1px solid #E2E8F0',
              borderTop: 'none',
              borderBottom: 'none',
              borderLeft: 'none',
              borderRadius: 0,
            },
          }}
        >
          {sidebarContent}
        </Drawer>
      ) : (
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{
            '& .MuiDrawer-paper': {
              width: DRAWER_WIDTH,
              boxSizing: 'border-box',
              borderRadius: 0,
            },
          }}
        >
          {sidebarContent}
        </Drawer>
      )}

      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <AppBar
          position="sticky"
          elevation={0}
          sx={{
            bgcolor: '#FFFFFF',
            color: '#0F172A',
            borderBottom: '1px solid #E2E8F0',
            borderRadius: 0,
            borderTop: 'none',
            borderLeft: 'none',
            borderRight: 'none',
          }}
        >
          <Toolbar sx={{ justifyContent: 'space-between', gap: 2, minHeight: { xs: 56, sm: 62 } }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
              {!isDesktop && (
                <IconButton edge="start" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
                  <MenuIcon />
                </IconButton>
              )}
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 600, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                {currentTitle}
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexShrink: 0 }}>
              {profile && (
                <Chip
                  size="small"
                  label={`${profile.username} · ${profile.roleName}`}
                  sx={{
                    display: { xs: 'none', sm: 'inline-flex' },
                    bgcolor: '#EFF6FF',
                    color: '#1D4ED8',
                    fontWeight: 600,
                    borderRadius: 1.25,
                  }}
                />
              )}
              <Tooltip title="Change Password">
                <IconButton
                  size="small"
                  onClick={() => {
                    setPasswordError(null);
                    setPasswordDialogOpen(true);
                  }}
                  aria-label="Change Password"
                  sx={{ color: '#475569' }}
                >
                  <KeyOutlinedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Button
                size="small"
                variant="outlined"
                color="error"
                startIcon={<LogoutOutlinedIcon fontSize="small" />}
                onClick={handleLogout}
                sx={{ fontWeight: 600, borderRadius: 1.25 }}
              >
                Logout
              </Button>
            </Box>
          </Toolbar>
        </AppBar>

        <Box component="main" sx={{ flex: 1, p: { xs: 2, sm: 3 }, maxWidth: '1600px', width: '100%', mx: 'auto' }}>
          {children}
        </Box>
      </Box>

      <Dialog open={passwordDialogOpen} onClose={() => setPasswordDialogOpen(false)} maxWidth="xs" fullWidth>
        <Box component="form" onSubmit={handleChangePassword}>
          <DialogTitle>Change Login Password</DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
            {passwordError && <Alert severity="error">{passwordError}</Alert>}
            <TextField
              label="Current Password"
              type="password"
              size="small"
              fullWidth
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <TextField
              label="New Password"
              type="password"
              size="small"
              fullWidth
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <TextField
              label="Confirm New Password"
              type="password"
              size="small"
              fullWidth
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setPasswordDialogOpen(false)} disabled={savingPassword}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={savingPassword}>
              {savingPassword ? 'Updating...' : 'Update Password'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
};
