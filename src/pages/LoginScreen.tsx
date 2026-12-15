import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
} from '@mui/material';
import PersonOutlineOutlinedIcon from '@mui/icons-material/PersonOutlineOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useAuth } from '../context/AuthContext.tsx';
import accountingBackdrop from '../assets/images/accounting_office_backdrop_1797273841489.jpg';

export const LoginScreen: React.FC = () => {
  const navigate = useNavigate();
  const {
    profile,
    signOutUser,
    loginWithCredentials,
    setupInitialAdmin,
    authError,
    clearAuthError,
    loading,
    needsAdminSetup,
    defaultAdminUsername,
    refreshRoles,
  } = useAuth();

  const [username, setUsername] = useState('');
  const [prefilled, setPrefilled] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [backdropFailed, setBackdropFailed] = useState(false);

  useEffect(() => {
    refreshRoles();
  }, []);

  useEffect(() => {
    if (needsAdminSetup && defaultAdminUsername && !prefilled) {
      setUsername(defaultAdminUsername);
      setPrefilled(true);
    }
  }, [needsAdminSetup, defaultAdminUsername, prefilled]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    const cleanUserId = username.trim().toLowerCase();
    if (!cleanUserId || !password) {
      setLocalError('Please enter your User ID and password.');
      return;
    }

    if (needsAdminSetup) {
      if (cleanUserId.length < 3 || !/^[a-z0-9._-]+$/.test(cleanUserId)) {
        setLocalError('User ID must be at least 3 characters (letters, numbers, dot, underscore, or hyphen).');
        return;
      }
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters long.');
        return;
      }
      setSubmitting(true);
      const ok = await setupInitialAdmin(cleanUserId, '', password);
      setSubmitting(false);
      if (ok) {
        navigate('/', { replace: true });
      }
      return;
    }

    setSubmitting(true);
    const ok = await loginWithCredentials(username.trim(), password);
    setSubmitting(false);
    if (ok) {
      navigate('/', { replace: true });
    }
  };

  const errorBanner = localError || authError;

  return (
    <Box
      sx={{
        position: 'relative',
        minHeight: '100vh',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        overflow: 'hidden',
        background: 'linear-gradient(135deg, #0B1528 0%, #162544 55%, #0F172A 100%)',
      }}
    >
      {/* Full-Bleed Accounting Workspace Backdrop */}
      {!backdropFailed && (
        <Box
          component="img"
          src={accountingBackdrop}
          alt="Modern corporate accounting desk with financial ledger sheets, laptop analytics, and calculator"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center',
            pointerEvents: 'none',
            userSelect: 'none',
          }}
        />
      )}

      {/* Atmospheric Vignette & Contrast Scrim */}
      <Box
        aria-hidden="true"
        sx={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 50% 45%, rgba(11, 21, 40, 0.36) 0%, rgba(11, 21, 40, 0.72) 70%, rgba(7, 13, 27, 0.88) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Quiet Editorial Top Bar */}
      <Box
        component="header"
        sx={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: { xs: 2.5, sm: 5 },
          py: 2.5,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box
            sx={{
              width: 36,
              height: 36,
              borderRadius: 1.5,
              background: 'linear-gradient(135deg, #2563EB 0%, #1E40AF 100%)',
              boxShadow: '0 6px 18px rgba(30, 64, 175, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"
                stroke="#FFFFFF"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path d="M4 7.5L12 12L20 7.5" stroke="#93C5FD" strokeWidth="1.6" strokeLinejoin="round" />
              <path d="M12 12V21" stroke="#93C5FD" strokeWidth="1.6" />
            </svg>
          </Box>
          <Typography
            variant="subtitle1"
            sx={{
              fontFamily: '"Plus Jakarta Sans", sans-serif',
              fontWeight: 700,
              color: '#FFFFFF',
              letterSpacing: '-0.01em',
              textShadow: '0 1px 8px rgba(15, 23, 42, 0.45)',
            }}
          >
            PackYatra Accounting
          </Typography>
        </Box>

        <Typography
          variant="caption"
          sx={{
            display: { xs: 'none', sm: 'block' },
            color: 'rgba(241, 245, 249, 0.85)',
            fontWeight: 500,
            letterSpacing: '0.01em',
            textShadow: '0 1px 8px rgba(15, 23, 42, 0.5)',
          }}
        >
          Packyatra Relocation Private Limited
        </Typography>
      </Box>

      {/* Centered Frosted Glass Login Card */}
      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          px: { xs: 2, sm: 3 },
          py: 2,
        }}
      >
        <Box
          sx={{
            width: '100%',
            maxWidth: 432,
            borderRadius: 3,
            bgcolor: 'rgba(255, 255, 255, 0.90)',
            backdropFilter: 'blur(20px) saturate(160%)',
            border: '1px solid rgba(255, 255, 255, 0.65)',
            boxShadow:
              '0 28px 70px rgba(2, 6, 23, 0.48), 0 4px 16px rgba(15, 23, 42, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
            p: { xs: 3.25, sm: 4.5 },
          }}
        >
          {/* Centered Brand Mark & Welcome Heading */}
          <Box sx={{ textAlign: 'center', mb: 3.25 }}>
            <Box
              sx={{
                width: 48,
                height: 48,
                mx: 'auto',
                mb: 2,
                borderRadius: 2,
                background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 100%)',
                boxShadow: '0 10px 24px rgba(37, 99, 235, 0.28)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"
                  stroke="#FFFFFF"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path d="M4 7.5L12 12L20 7.5" stroke="#BFDBFE" strokeWidth="1.6" strokeLinejoin="round" />
                <path d="M12 12V21" stroke="#BFDBFE" strokeWidth="1.6" />
              </svg>
            </Box>

            <Typography
              component="h1"
              sx={{
                fontFamily: '"Plus Jakarta Sans", sans-serif',
                fontWeight: 700,
                fontSize: '1.625rem',
                lineHeight: 1.2,
                color: '#0F172A',
                letterSpacing: '-0.025em',
                mb: 0.75,
              }}
            >
              Sign in to workspace
            </Typography>
            <Typography variant="body2" sx={{ color: '#475569', lineHeight: 1.55 }}>
              {needsAdminSetup
                ? 'Default User ID is pre-filled. Enter a password (min 6 chars) to claim Admin access and sign in.'
                : 'Enter your User ID and password to continue.'}
            </Typography>
          </Box>

          {profile && (
            <Alert
              severity="success"
              sx={{ mb: 2.5, borderRadius: 1.5 }}
              action={
                <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
                  <Button size="small" color="inherit" onClick={() => navigate('/')}>
                    Dashboard
                  </Button>
                  <Button size="small" color="error" onClick={signOutUser}>
                    Logout
                  </Button>
                </Box>
              }
            >
              Signed in as <strong>{profile.displayName}</strong> ({profile.roleName})
            </Alert>
          )}

          {errorBanner && (
            <Alert severity="error" sx={{ mb: 2.5, borderRadius: 1.5 }}>
              {errorBanner}
            </Alert>
          )}

          <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
            <Box>
              <Typography
                component="label"
                htmlFor="login-user-id"
                variant="caption"
                sx={{
                  display: 'block',
                  fontWeight: 600,
                  color: '#1E293B',
                  mb: 0.75,
                  fontSize: '0.8rem',
                }}
              >
                User ID
              </Typography>
              <TextField
                id="login-user-id"
                type="text"
                fullWidth
                required
                autoComplete="username"
                placeholder="Enter your User ID"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <PersonOutlineOutlinedIcon sx={{ fontSize: 19, color: '#64748B' }} />
                      </InputAdornment>
                    ),
                  },
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    bgcolor: '#FFFFFF',
                    borderRadius: 1.5,
                    height: 46,
                    fontSize: '0.9375rem',
                    transition: 'box-shadow 160ms cubic-bezier(0.16, 1, 0.3, 1), border-color 160ms ease',
                    '& fieldset': { borderColor: '#CBD5E1' },
                    '&:hover fieldset': { borderColor: '#94A3B8' },
                    '&.Mui-focused fieldset': { borderColor: '#1D4ED8', borderWidth: '1.5px' },
                    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(29, 78, 216, 0.14)' },
                  },
                }}
              />
            </Box>

            <Box>
              <Typography
                component="label"
                htmlFor="login-password"
                variant="caption"
                sx={{
                  display: 'block',
                  fontWeight: 600,
                  color: '#1E293B',
                  mb: 0.75,
                  fontSize: '0.8rem',
                }}
              >
                Password
              </Typography>
              <TextField
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                fullWidth
                required
                autoComplete={needsAdminSetup ? 'new-password' : 'current-password'}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <LockOutlinedIcon sx={{ fontSize: 18, color: '#64748B' }} />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          size="small"
                          onClick={() => setShowPassword((s) => !s)}
                          edge="end"
                          aria-label="Toggle password visibility"
                          sx={{ color: '#64748B' }}
                        >
                          {showPassword ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    bgcolor: '#FFFFFF',
                    borderRadius: 1.5,
                    height: 46,
                    fontSize: '0.9375rem',
                    transition: 'box-shadow 160ms cubic-bezier(0.16, 1, 0.3, 1), border-color 160ms ease',
                    '& fieldset': { borderColor: '#CBD5E1' },
                    '&:hover fieldset': { borderColor: '#94A3B8' },
                    '&.Mui-focused fieldset': { borderColor: '#1D4ED8', borderWidth: '1.5px' },
                    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(29, 78, 216, 0.14)' },
                  },
                }}
              />
            </Box>

            <Button
              type="submit"
              fullWidth
              variant="contained"
              size="large"
              endIcon={<ArrowForwardIcon />}
              disabled={submitting || loading}
              sx={{
                mt: 0.75,
                height: 48,
                borderRadius: 1.5,
                fontWeight: 600,
                fontSize: '0.95rem',
                background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 100%)',
                boxShadow: '0 10px 24px rgba(30, 64, 175, 0.32)',
                transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 160ms ease',
                '&:hover': {
                  background: 'linear-gradient(135deg, #1E40AF 0%, #1D4ED8 100%)',
                  transform: 'translateY(-1px)',
                  boxShadow: '0 14px 28px rgba(30, 64, 175, 0.40)',
                },
                '&:active': {
                  transform: 'translateY(0px)',
                },
              }}
            >
              {submitting ? 'Signing In...' : 'Sign In'}
            </Button>
          </Box>
        </Box>
      </Box>

      {/* Quiet Centered Footer */}
      <Box
        component="footer"
        sx={{
          position: 'relative',
          zIndex: 1,
          textAlign: 'center',
          px: 2.5,
          py: 2,
        }}
      >
        <Typography variant="caption" sx={{ color: 'rgba(226, 232, 240, 0.8)' }}>
          Packyatra Relocation Private Limited · Accounting & Revenue MIS Portal
        </Typography>
      </Box>
    </Box>
  );
};
