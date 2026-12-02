import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ITERATIONS = 100000;
const KEY_LEN = 64;
const DIGEST = 'sha512';

/**
 * Hash password with PBKDF2 and random salt
 */
export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_LEN, DIGEST).toString('hex');
  return { hash, salt };
}

/**
 * Verify password against stored hash and salt
 */
export function verifyPassword(password: string, hash: string, salt: string): boolean {
  if (!password || !hash || !salt || hash === 'cached' || salt === 'cached') return false;
  try {
    const derived = crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_LEN, DIGEST).toString('hex');
    const derivedBuf = Buffer.from(derived, 'hex');
    const hashBuf = Buffer.from(hash, 'hex');
    if (derivedBuf.length !== hashBuf.length || hashBuf.length === 0) return false;
    return crypto.timingSafeEqual(derivedBuf, hashBuf);
  } catch {
    return false;
  }
}

/**
 * Generate a cryptographically secure random token (e.g. for session IDs or order refs)
 */
export function generateToken(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generate a customer-friendly order reference like DD-82914-X
 */
export function generateOrderReference(): string {
  const num = Math.floor(10000 + Math.random() * 90000);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const char = chars.charAt(Math.floor(Math.random() * chars.length));
  return `DD-${num}-${char}`;
}

export interface AdminTokenPayload {
  id: string;
  email: string;
  name: string;
  role: string;
  sessionVersion?: number;
  jti?: string;
  iat?: number;
  exp: number;
}

export const ADMIN_COOKIE_NAME = 'deendrip_admin_token';

const EPHEMERAL_FALLBACK_ADMIN_SECRET = crypto.randomBytes(32).toString('hex');

function getAdminSessionSecret(): string {
  const direct =
    process.env.ADMIN_SESSION_SECRET ||
    process.env.TURSO_AUTH_TOKEN ||
    process.env.CUSTOMER_SESSION_SECRET ||
    process.env.PAYSTACK_SECRET_KEY;
  if (direct && direct.trim().length >= 16) {
    return direct.trim();
  }

  try {
    const envPath = path.join(process.cwd(), '.env.local');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const key of ['ADMIN_SESSION_SECRET', 'TURSO_AUTH_TOKEN', 'CUSTOMER_SESSION_SECRET', 'PAYSTACK_SECRET_KEY']) {
        for (const line of content.split('\n')) {
          const trimmed = line.trim();
          if (trimmed.startsWith(`${key}=`)) {
            const val = trimmed.slice(key.length + 1).trim().replace(/^["']|["']$/g, '');
            if (val.length >= 16) return val;
          }
        }
      }
    }
  } catch {
    // Ignore local env read errors
  }

  return EPHEMERAL_FALLBACK_ADMIN_SECRET;
}

const ADMIN_SESSION_SECRET = getAdminSessionSecret();

/**
 * Creates a cryptographically signed (HMAC-SHA256) session token.
 * Paired with DB session & sessionVersion checks for instant revocation.
 */
export function createSignedAdminToken(
  admin: { id: string; email: string; name: string; role: string; sessionVersion?: number },
  expiresInDays: number = 7
): string {
  const secret = getAdminSessionSecret();
  const payload: AdminTokenPayload = {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    sessionVersion: admin.sessionVersion ?? 1,
    jti: crypto.randomBytes(12).toString('hex'),
    iat: Date.now(),
    exp: Date.now() + expiresInDays * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', `admin_session:${secret}`).update(payloadB64).digest('base64url');
  return `${payloadB64}.${signature}`;
}

/**
 * Validates an HMAC-SHA256 signed session token in constant time.
 * Returns the decoded admin payload or null if invalid or expired.
 */
export function verifySignedAdminToken(
  token: string
): { id: string; email: string; name: string; role: string; sessionVersion: number; iat: number } | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  try {
    const secret = getAdminSessionSecret();
    const expectedSig = crypto.createHmac('sha256', `admin_session:${secret}`).update(payloadB64).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload: AdminTokenPayload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return {
      id: payload.id,
      email: payload.email,
      name: payload.name,
      role: payload.role,
      sessionVersion: payload.sessionVersion ?? 1,
      iat: payload.iat ?? 0,
    };
  } catch {
    return null;
  }
}

export const CUSTOMER_SESSION_COOKIE = 'deendrip_customer_session';
export const EMAIL_VERIFIED_COOKIE = 'deendrip_email_verified';
export const TRUSTED_DEVICE_COOKIE = 'deendrip_trusted_device';

export type OtpPurpose = 'register' | 'google_login' | 'step_up' | 'password_reset';

const CUSTOMER_SESSION_SECRET =
  process.env.CUSTOMER_SESSION_SECRET ||
  process.env.TURSO_AUTH_TOKEN ||
  process.env.GOOGLE_CLIENT_SECRET ||
  ADMIN_SESSION_SECRET;

export interface CustomerTokenPayload {
  id: string;
  email: string;
  username: string;
  fullName: string;
  sessionVersion: number;
  exp: number;
}

/**
 * Creates an HMAC-SHA256 signed customer session token (stateless, tamper-proof & revocable via sessionVersion).
 */
export function createSignedCustomerToken(
  customer: {
    id: string;
    email: string;
    username: string;
    fullName: string;
    sessionVersion?: number;
  },
  expiresInDays: number = 30
): string {
  const payload: CustomerTokenPayload = {
    id: customer.id,
    email: customer.email.trim().toLowerCase(),
    username: customer.username,
    fullName: customer.fullName,
    sessionVersion: customer.sessionVersion ?? 1,
    exp: Date.now() + expiresInDays * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', `customer_session:${CUSTOMER_SESSION_SECRET}`)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

/**
 * Validates an HMAC-SHA256 signed customer session token in constant time.
 */
export function verifySignedCustomerToken(
  token: string | undefined
): { id: string; email: string; username: string; fullName: string; sessionVersion: number } | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  try {
    const expectedSig = crypto
      .createHmac('sha256', `customer_session:${CUSTOMER_SESSION_SECRET}`)
      .update(payloadB64)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload: CustomerTokenPayload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    );
    if (!payload.id || !payload.email || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return {
      id: payload.id,
      email: payload.email,
      username: payload.username,
      fullName: payload.fullName,
      sessionVersion: payload.sessionVersion ?? 1,
    };
  } catch {
    return null;
  }
}

/**
 * Creates a short-lived HMAC-SHA256 proof that `email` passed real OTP verification for `purpose`.
 */
export function createSignedEmailProof(
  email: string,
  purpose: OtpPurpose = 'register',
  expiresInMinutes: number = 15
): string {
  const payload = {
    email: email.trim().toLowerCase(),
    purpose,
    exp: Date.now() + expiresInMinutes * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', `email_proof:${CUSTOMER_SESSION_SECRET}`)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

/**
 * Verifies in constant time that `expectedEmail` holds a valid, non-expired OTP proof for `expectedPurpose`.
 */
export function verifySignedEmailProof(
  token: string | undefined,
  expectedEmail: string,
  expectedPurpose: OtpPurpose = 'register'
): boolean {
  if (!token || !expectedEmail || !token.includes('.')) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;

  try {
    const expectedSig = crypto
      .createHmac('sha256', `email_proof:${CUSTOMER_SESSION_SECRET}`)
      .update(payloadB64)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return false;
    }

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      email?: string;
      purpose?: string;
      exp?: number;
    };
    if (!payload.email || !payload.exp || Date.now() > payload.exp) return false;
    const purposeMatches = (payload.purpose || 'register') === expectedPurpose;
    return purposeMatches && payload.email === expectedEmail.trim().toLowerCase();
  } catch {
    return false;
  }
}

export interface TrustedDevicePayload {
  customerId: string;
  email: string;
  deviceSig: string;
  sessionVersion: number;
  exp: number;
}

/**
 * Issues a 90-day HMAC-SHA256 trusted-device token bound to customer + browser family + sessionVersion.
 */
export function createTrustedDeviceToken(
  data: { customerId: string; email: string; deviceSig: string; sessionVersion: number },
  expiresInDays: number = 90
): string {
  const payload: TrustedDevicePayload = {
    customerId: data.customerId,
    email: data.email.trim().toLowerCase(),
    deviceSig: data.deviceSig,
    sessionVersion: data.sessionVersion,
    exp: Date.now() + expiresInDays * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', `trusted_device:${CUSTOMER_SESSION_SECRET}`)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyTrustedDeviceToken(
  token: string | undefined,
  currentDeviceSig: string
): TrustedDevicePayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  try {
    const expectedSig = crypto
      .createHmac('sha256', `trusted_device:${CUSTOMER_SESSION_SECRET}`)
      .update(payloadB64)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload: TrustedDevicePayload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    );
    if (!payload.customerId || !payload.email || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    if (payload.deviceSig !== currentDeviceSig) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

// -------------------------------------------------------------
// Order Access Tokens (IDOR Protection for Guest & Member Orders)
// -------------------------------------------------------------
export const RECENT_ORDERS_COOKIE = 'dd_recent_orders';

export interface OrderAccessPayload {
  ref: string;
  email: string;
  exp: number;
}

/**
 * Issues an HMAC-SHA256 token proving the caller created or owns `orderReference`.
 */
export function createOrderAccessToken(
  orderReference: string,
  customerEmail: string,
  expiresInDays: number = 30
): string {
  const payload: OrderAccessPayload = {
    ref: orderReference.trim().toUpperCase(),
    email: customerEmail.trim().toLowerCase(),
    exp: Date.now() + expiresInDays * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', `order_access:${CUSTOMER_SESSION_SECRET}`)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

/**
 * Verifies in constant time that `token` grants access to `expectedOrderRef` (and optional `expectedEmail`).
 */
export function verifyOrderAccessToken(
  token: string | undefined | null,
  expectedOrderRef: string,
  expectedEmail?: string
): boolean {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;

  try {
    const expectedSig = crypto
      .createHmac('sha256', `order_access:${CUSTOMER_SESSION_SECRET}`)
      .update(payloadB64)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return false;
    }

    const payload: OrderAccessPayload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    );
    if (!payload.ref || !payload.email || !payload.exp || Date.now() > payload.exp) {
      return false;
    }
    if (payload.ref !== expectedOrderRef.trim().toUpperCase()) {
      return false;
    }
    if (expectedEmail && payload.email !== expectedEmail.trim().toLowerCase()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function appendRecentOrderCookieValue(
  existingCookie: string | undefined,
  newOrderToken: string
): string {
  const list = existingCookie
    ? existingCookie
        .split('|')
        .map(s => s.trim())
        .filter(Boolean)
    : [];
  const filtered = list.filter(t => t !== newOrderToken);
  filtered.unshift(newOrderToken);
  return filtered.slice(0, 10).join('|');
}

export function hasRecentOrderCookieAccess(
  cookieValue: string | undefined,
  orderRef: string,
  orderEmail?: string
): boolean {
  if (!cookieValue) return false;
  const tokens = cookieValue.split('|').map(s => s.trim()).filter(Boolean);
  return tokens.some(tok => verifyOrderAccessToken(tok, orderRef, orderEmail));
}



