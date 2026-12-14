import React from 'react';
import { Alert, Box, Button, Paper, Typography } from '@mui/material';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <Box sx={{ p: 4, maxWidth: 640, mx: 'auto' }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
              Unable to render view
            </Typography>
            <Alert severity="error" sx={{ mb: 2 }}>
              {this.state.message}
            </Alert>
            <Button
              variant="contained"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
            >
              Reload Application
            </Button>
          </Paper>
        </Box>
      );
    }
    return this.props.children;
  }
}
