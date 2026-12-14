import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  AppBar,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined';
import AddBoxOutlinedIcon from '@mui/icons-material/AddBoxOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import TrendingUpOutlinedIcon from '@mui/icons-material/TrendingUpOutlined';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import LogoutIcon from '@mui/icons-material/Logout';
import { useAuth } from '../context/AuthContext.tsx';

const DRAWER_WIDTH = 256;

interface NavGroup {
  label: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ReactNode;
    adminOnly?: boolean;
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
      { to: '/users', label: 'User Management', icon: <GroupOutlinedIcon fontSize="small" />, adminOnly: true },
      { to: '/settings', label: 'Application Settings', icon: <SettingsOutlinedIcon fontSize="small" />, adminOnly: true },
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
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const location = useLocation();
  const { profile, signOutUser, canManageSettingsAndUsers } = useAuth();

  const currentTitle = PAGE_TITLES[location.pathname] || 'PackYatra Accounting System';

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
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.adminOnly || canManageSettingsAndUsers,
          );
          if (visibleItems.length === 0) return null;
          return (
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
                {visibleItems.map((item) => {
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
          );
        })}
      </Box>

      <Divider />
      <Box sx={{ px: 2.25, py: 1.5, bgcolor: '#F8FAFC' }}>
        <Typography variant="caption" sx={{ color: '#475569', display: 'block', fontWeight: 500 }}>
          {profile?.displayName}
        </Typography>
        <Typography variant="caption" sx={{ color: '#64748B', display: 'block' }}>
          Role: {profile?.roleName}
        </Typography>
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

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
              <Button
                onClick={(e) => setAnchorEl(e.currentTarget)}
                endIcon={<KeyboardArrowDownIcon />}
                sx={{
                  color: '#0F172A',
                  border: '1px solid #E2E8F0',
                  bgcolor: '#F8FAFC',
                  px: 1.75,
                  py: 0.75,
                  fontSize: '0.82rem',
                }}
              >
                {profile?.displayName || profile?.email} · {profile?.roleName}
              </Button>
              <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={() => setAnchorEl(null)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
              >
                <Box sx={{ px: 2, py: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {profile?.displayName}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {profile?.email}
                  </Typography>
                </Box>
                <Divider />
                <MenuItem
                  onClick={() => {
                    setAnchorEl(null);
                    signOutUser();
                  }}
                  sx={{ color: '#DC2626', fontSize: '0.85rem', gap: 1 }}
                >
                  <LogoutIcon fontSize="small" />
                  Sign out
                </MenuItem>
              </Menu>
            </Box>
          </Toolbar>
        </AppBar>

        <Box component="main" sx={{ flex: 1, p: { xs: 2, sm: 3 }, maxWidth: '1600px', width: '100%', mx: 'auto' }}>
          {children}
        </Box>
      </Box>
    </Box>
  );
};
