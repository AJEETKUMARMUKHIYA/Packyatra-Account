import crypto from 'crypto';

export type RoleName = string;

export interface RolePermissions {
  canEditBookings: boolean;
  canDeleteBookings: boolean;
  canManagePayments: boolean;
  canManageTax: boolean;
  canManageSettingsAndUsers: boolean;
}

export const SESSION_COOKIE_NAME = 'packyatra_session';
const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours
const RUNTIME_COOKIE_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : null) || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  if (typeof password !== 'string' || password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!password || !storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export function createSessionCookieValue(userId: number): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp }), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_COOKIE_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionCookieValue(rawCookie: string | undefined): { userId: number } | null {
  if (!rawCookie || !rawCookie.includes('.')) return null;
  try {
    const [payload, providedSig] = rawCookie.split('.', 2);
    if (!payload || !providedSig) return null;

    const expectedSigBuf = crypto
      .createHmac('sha256', RUNTIME_COOKIE_SECRET)
      .update(payload)
      .digest();
    const providedSigBuf = Buffer.from(providedSig, 'base64url');
    if (expectedSigBuf.length !== providedSigBuf.length) return null;
    if (!crypto.timingSafeEqual(expectedSigBuf, providedSigBuf)) return null;

    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: number;
      exp?: number;
    };
    const now = Math.floor(Date.now() / 1000);
    if (typeof parsed.uid !== 'number' || !Number.isFinite(parsed.uid)) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= now) return null;
    return { userId: parsed.uid };
  } catch {
    return null;
  }
}
