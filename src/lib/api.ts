import axios from 'axios';
import { auth } from './firebase.ts';

// Keep custom Bearer session tokens strictly in JS memory (never in localStorage or sessionStorage).
let memorySessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  memorySessionToken = token;
}

export function getSessionToken(): string | null {
  return memorySessionToken;
}

export const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(async (config) => {
  if (memorySessionToken) {
    config.headers.Authorization = `Bearer ${memorySessionToken}`;
    return config;
  }

  await auth.authStateReady();
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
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
      return 'Access denied (403). Please verify your User ID and password or refresh the page.';
    }
    return err.message || fallback;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
