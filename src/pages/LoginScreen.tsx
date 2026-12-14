import React from 'react';
import { Alert, Box, Button, Paper, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { useAuth } from '../context/AuthContext.tsx';

export const LoginScreen: React.FC = () => {
  const { signIn, authError, loading } = useAuth();

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: '#F8FAFC',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 2,
      }}
    >
      <Paper sx={{ maxWidth: 440, width: '100%', p: 4 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 1.5,
              bgcolor: '#EFF6FF',
              color: '#1D4ED8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LockOutlinedIcon />
          </Box>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, color: '#0F172A', lineHeight: 1.2 }}>
              PackYatra Accounting System
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Packyatra Relocation Private Limited
            </Typography>
          </Box>
        </Box>

        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          Sign in with your authorized Google Workspace or corporate account to access Revenue MIS, GST & TDS ledgers, vendor settlements, and financial reports.
        </Typography>

        {authError && (
          <Alert severity="error" sx={{ mb: 2.5 }}>
            {authError}
          </Alert>
        )}

        <Button
          fullWidth
          variant="contained"
          size="large"
          onClick={signIn}
          disabled={loading}
          sx={{ py: 1.25 }}
        >
          {loading ? 'Verifying session...' : 'Sign in with Google'}
        </Button>

        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2.5, textAlign: 'center' }}>
          Protected by role-based authorization (Admin · Accountant · Operations · Viewer)
        </Typography>
      </Paper>
    </Box>
  );
};
