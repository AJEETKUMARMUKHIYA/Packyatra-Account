import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Box, CircularProgress, CssBaseline, ThemeProvider, Typography } from '@mui/material';
import { packYatraTheme } from './theme/theme.ts';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LayoutShell } from './components/LayoutShell.tsx';
import { LoginScreen } from './pages/LoginScreen.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { RevenueMisPage } from './pages/RevenueMisPage.tsx';
import { BookingManagementPage } from './pages/BookingManagementPage.tsx';
import { TokenPaymentsPage } from './pages/TokenPaymentsPage.tsx';
import { VendorManagementPage } from './pages/VendorManagementPage.tsx';
import { VendorPaymentsPage } from './pages/VendorPaymentsPage.tsx';
import { OtherExpensesPage } from './pages/OtherExpensesPage.tsx';
import { PackYatraRevenuePage } from './pages/PackYatraRevenuePage.tsx';
import { GstManagementPage } from './pages/GstManagementPage.tsx';
import { TdsManagementPage } from './pages/TdsManagementPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { ExcelImportExportPage } from './pages/ExcelImportExportPage.tsx';
import { UserManagementPage } from './pages/UserManagementPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

const AppRoutes: React.FC = () => {
  const { profile, loading } = useAuth();

  if (loading) {
    return (
      <Box
        sx={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 1.5,
          bgcolor: '#F8FAFC',
        }}
      >
        <CircularProgress size={32} />
        <Typography variant="body2" sx={{ color: '#475569' }}>
          Loading PackYatra Accounting workspace...
        </Typography>
      </Box>
    );
  }

  if (!profile) {
    return (
      <Routes>
        <Route path="/login" element={<LoginScreen />} />
        <Route path="*" element={<LoginScreen />} />
      </Routes>
    );
  }

  return (
    <LayoutShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/revenue-mis" element={<RevenueMisPage />} />
        <Route path="/bookings" element={<BookingManagementPage />} />
        <Route path="/token-payments" element={<TokenPaymentsPage />} />
        <Route path="/vendors" element={<VendorManagementPage />} />
        <Route path="/vendor-payments" element={<VendorPaymentsPage />} />
        <Route path="/other-expenses" element={<OtherExpensesPage />} />
        <Route path="/packyatra-revenue" element={<PackYatraRevenuePage />} />
        <Route path="/gst" element={<GstManagementPage />} />
        <Route path="/tds" element={<TdsManagementPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/excel-import-export" element={<ExcelImportExportPage />} />
        <Route path="/users" element={<UserManagementPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </LayoutShell>
  );
};

export default function App() {
  return (
    <ThemeProvider theme={packYatraTheme}>
      <CssBaseline />
      <ToastProvider>
        <ErrorBoundary>
          <AuthProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </AuthProvider>
        </ErrorBoundary>
      </ToastProvider>
    </ThemeProvider>
  );
}
