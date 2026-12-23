import axios from 'axios';

declare global {
  interface Window {
    __APP_CONFIG__?: {
      API_URL?: string;
    };
  }
}

function resolveApiBaseUrl(): string {
  const runtimeUrl = typeof window !== 'undefined' ? window.__APP_CONFIG__?.API_URL : undefined;
  const configured = (
    runtimeUrl ||
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_BACKEND_URL ||
    ''
  ).trim();
  if (!configured) {
    if (typeof window !== 'undefined') {
      const host = window.location.hostname.toLowerCase();
      if (host === 'account.packyatra.com' || host === 'www.account.packyatra.com') {
        return 'https://account.packyatra.in/api';
      }
    }
    return '/api';
  }

  const trimmed = configured.length > 1 ? configured.replace(/\/+$/, '') : configured;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.pathname === '' || parsed.pathname === '/') {
        return `${trimmed}/api`;
      }
    } catch {
      // Fall back to trimmed value if URL parsing fails
    }
  }
  return trimmed;
}

const apiBaseUrl = resolveApiBaseUrl();

export const api = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.response.use(
  (response) => {
    const contentType = String(response.headers?.['content-type'] || '');
    if (contentType.includes('text/html') || typeof response.data === 'string') {
      return Promise.reject(
        new Error('Backend API returned an HTML page instead of JSON. Please wait a moment and retry.'),
      );
    }
    return response;
  },
  (error) => Promise.reject(error),
);

export function extractErrorMessage(err: unknown, fallback = 'An unexpected error occurred.'): string {
  if (axios.isAxiosError(err)) {
    const msg = err.response?.data?.error || err.response?.data?.message;
    if (typeof msg === 'string' && msg.trim()) return msg;
    if (err.response?.status === 403) {
      return 'Access denied (403).';
    }
    if (!err.response) {
      const isLocalTarget = /localhost|127\.0\.0\.1/i.test(apiBaseUrl);
      return isLocalTarget
        ? `Unable to reach the backend API (${apiBaseUrl}). Ensure the backend is running on http://localhost:5050 (port 5051 is HTTPS-only) or leave VITE_API_URL blank.`
        : `Unable to reach the backend API (${apiBaseUrl}). Verify the server is running and its CORS settings allow this site (${window.location.origin}).`;
    }
    return err.message || fallback;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
