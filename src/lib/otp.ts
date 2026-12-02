import crypto from 'node:crypto';
import { getDb } from './db';
import { getTursoClient } from './turso';
import { sendOtpVerificationEmail } from './email';
import type { OtpPurpose } from './auth';

interface StoredOtp {
  codeHash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

const MAX_OTP_ATTEMPTS = 5;
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 55 * 1000; // 55s server-side cooldown to prevent duplicate Resend dispatches

const otpMemoryCache = new Map<string, StoredOtp>();
const verifyingInFlight = new Set<string>();
const sendingInFlight = new Map<string, Promise<SendOtpResult>>();

let tursoOtpMigrated = false;

export interface SendOtpResult {
  success: boolean;
  throttled?: boolean;
  cooldownSeconds?: number;
  error?: string;
}

function getOtpSecret(): string {
  return (
    process.env.CUSTOMER_SESSION_SECRET ||
    process.env.TURSO_AUTH_TOKEN ||
    process.env.ADMIN_SESSION_SECRET ||
    'deendrip_otp_hmac_secret_2026'
  );
}

function makeCacheKey(email: string, purpose: OtpPurpose): string {
  return `${email.trim().toLowerCase()}::${purpose}`;
}

function hashOtp(email: string, purpose: OtpPurpose, code: string): string {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`otp_v2:${email.trim().toLowerCase()}:${purpose}:${code.trim()}`)
    .digest('hex');
}

function constantTimeEqualsHex(hexA: string, hexB: string): boolean {
  if (hexA.length !== hexB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
  } catch {
    return false;
  }
}

async function ensureTursoOtpSchema() {
  if (tursoOtpMigrated) return;
  const turso = getTursoClient();
  if (!turso) return;

  try {
    await turso.execute(`
      CREATE TABLE IF NOT EXISTS otp_verifications_v2 (
        email TEXT NOT NULL,
        purpose TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_sent_at INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (email, purpose)
      )
    `);
    tursoOtpMigrated = true;
  } catch (err) {
    console.warn('Could not ensure otp_verifications_v2 table in Turso:', err);
  }
}

function getPurposeCopy(purpose: OtpPurpose): { heading: string; intro: string } {
  switch (purpose) {
    case 'google_login':
      return {
        heading: 'Confirm Google Sign-In',
        intro: 'Enter this one-time code to confirm your Google sign-in on Deen Drip and keep your account protected:',
      };
    case 'step_up':
      return {
        heading: 'Confirm Your Sign-In',
        intro: 'We noticed a sign-in from a new browser or after recent attempts. Enter this one-time code to confirm it is you:',
      };
    case 'password_reset':
      return {
        heading: 'Password Reset Code',
        intro: 'Use this one-time security code to reset your Deen Drip account password:',
      };
    case 'register':
    default:
      return {
        heading: 'Confirm Your Email Address',
        intro: 'Welcome to Deen Drip. Enter this one-time verification code to confirm your email and activate your account:',
      };
  }
}

/**
 * Generates a cryptographically secure 6-digit OTP (CSPRNG), stores ONLY its keyed HMAC-SHA256 digest,
 * enforces server-side resend cooldowns (saving email quota), and dispatches via Resend.
 */
export async function generateAndSendOtp(
  email: string,
  purpose: OtpPurpose = 'register'
): Promise<SendOtpResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'A valid email address is required.' };
  }

  const key = makeCacheKey(cleanEmail, purpose);

  // Deduplicate concurrent identical send requests (e.g. React StrictMode double-effects)
  const activePromise = sendingInFlight.get(key);
  if (activePromise) {
    return activePromise;
  }

  const promise = executeGenerateAndSendOtp(cleanEmail, purpose, key).finally(() => {
    sendingInFlight.delete(key);
  });
  sendingInFlight.set(key, promise);
  return promise;
}

async function executeGenerateAndSendOtp(
  cleanEmail: string,
  purpose: OtpPurpose,
  key: string
): Promise<SendOtpResult> {
  const now = Date.now();

  // 1. Check server-side cooldown so we never waste Resend emails on duplicate triggers
  const existingMem = otpMemoryCache.get(key);
  if (
    existingMem &&
    existingMem.expiresAt > now &&
    existingMem.attempts < MAX_OTP_ATTEMPTS &&
    now - existingMem.lastSentAt < OTP_COOLDOWN_MS
  ) {
    const cooldownSeconds = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - (now - existingMem.lastSentAt)) / 1000));
    return { success: true, throttled: true, cooldownSeconds };
  }

  const turso = getTursoClient();
  if (turso) {
    try {
      await ensureTursoOtpSchema();
      const rs = await turso.execute({
        sql: 'SELECT expires_at, attempts, last_sent_at FROM otp_verifications_v2 WHERE email = ? AND purpose = ?',
        args: [cleanEmail, purpose],
      });
      if (rs.rows.length > 0) {
        const row = rs.rows[0];
        const expiresAt = Number(row.expires_at);
        const attempts = Number(row.attempts || 0);
        const lastSentAt = Number(row.last_sent_at || 0);
        if (expiresAt > now && attempts < MAX_OTP_ATTEMPTS && now - lastSentAt < OTP_COOLDOWN_MS) {
          const cooldownSeconds = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - (now - lastSentAt)) / 1000));
          return { success: true, throttled: true, cooldownSeconds };
        }
      }
    } catch {
      // Proceed if check fails
    }
  } else {
    try {
      const db = getDb();
      const row = db
        .prepare(
          'SELECT expires_at, attempts, last_sent_at FROM otp_verifications WHERE email = ? AND purpose = ?'
        )
        .get(cleanEmail, purpose) as
        | { expires_at: number; attempts: number; last_sent_at: number }
        | undefined;
      if (
        row &&
        row.expires_at > now &&
        row.attempts < MAX_OTP_ATTEMPTS &&
        now - row.last_sent_at < OTP_COOLDOWN_MS
      ) {
        const cooldownSeconds = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - (now - row.last_sent_at)) / 1000));
        return { success: true, throttled: true, cooldownSeconds };
      }
    } catch {
      // Proceed if local check fails
    }
  }

  // 2. Generate fresh CSPRNG 6-digit OTP (invalidates any previous code for this email + purpose)
  const otpCode = crypto.randomInt(100000, 1000000).toString();
  const codeHash = hashOtp(cleanEmail, purpose, otpCode);
  const expiresAt = now + OTP_TTL_MS;
  const isoNow = new Date(now).toISOString();

  otpMemoryCache.set(key, {
    codeHash,
    expiresAt,
    attempts: 0,
    lastSentAt: now,
  });

  if (turso) {
    try {
      await ensureTursoOtpSchema();
      await turso.execute({
        sql: `
          INSERT INTO otp_verifications_v2 (email, purpose, code_hash, expires_at, attempts, last_sent_at, created_at)
          VALUES (?, ?, ?, ?, 0, ?, ?)
          ON CONFLICT(email, purpose) DO UPDATE SET
            code_hash = excluded.code_hash,
            expires_at = excluded.expires_at,
            attempts = 0,
            last_sent_at = excluded.last_sent_at,
            created_at = excluded.created_at
        `,
        args: [cleanEmail, purpose, codeHash, expiresAt, now, isoNow],
      });
    } catch (err) {
      console.warn('Failed to persist OTP in Turso:', err);
    }
  } else {
    try {
      const db = getDb();
      db.prepare(`
        INSERT INTO otp_verifications (email, purpose, code_hash, expires_at, attempts, last_sent_at, created_at)
        VALUES (?, ?, ?, ?, 0, ?, ?)
        ON CONFLICT(email, purpose) DO UPDATE SET
          code_hash = excluded.code_hash,
          expires_at = excluded.expires_at,
          attempts = 0,
          last_sent_at = excluded.last_sent_at,
          created_at = excluded.created_at
      `).run(cleanEmail, purpose, codeHash, expiresAt, now, isoNow);
    } catch (err) {
      console.warn('Failed to persist OTP in SQLite:', err);
    }
  }

  const copy = getPurposeCopy(purpose);

  const emailRes = await sendOtpVerificationEmail({
    email: cleanEmail,
    otpCode,
    heading: copy.heading,
    intro: copy.intro,
  });

  if (!emailRes.success) {
    // Roll back cooldown cache so user can immediately retry if email provider had a transient error
    otpMemoryCache.delete(key);
    await deletePersistedOtp(cleanEmail, purpose);
    return { success: false, error: 'Could not deliver verification email. Please try again.' };
  }

  return { success: true, cooldownSeconds: Math.ceil(OTP_COOLDOWN_MS / 1000) };
}

/**
 * Atomically validates the 6-digit OTP for `(email, purpose)` in constant time.
 * Enforces single-use, anti-replay, max 5 attempts, and blocks concurrent race conditions.
 */
export async function verifyOtp(
  email: string,
  code: string,
  purpose: OtpPurpose = 'register'
): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = String(code || '').trim();

  if (!cleanEmail || !/^\d{6}$/.test(cleanCode)) {
    return { success: false, error: 'Incorrect or expired code' };
  }

  const key = makeCacheKey(cleanEmail, purpose);

  // Prevent concurrent verification race conditions on the same OTP
  if (verifyingInFlight.has(key)) {
    return { success: false, error: 'Incorrect or expired code' };
  }

  verifyingInFlight.add(key);
  try {
    const candidateHash = hashOtp(cleanEmail, purpose, cleanCode);
    const now = Date.now();
    const turso = getTursoClient();

    // 1. Check authoritative persistent store first (Turso if configured, otherwise SQLite)
    if (turso) {
      await ensureTursoOtpSchema();
      const rs = await turso.execute({
        sql: 'SELECT code_hash, expires_at, attempts FROM otp_verifications_v2 WHERE email = ? AND purpose = ?',
        args: [cleanEmail, purpose],
      });

      if (rs.rows.length > 0) {
        const row = rs.rows[0];
        const dbHash = String(row.code_hash);
        const expiresAt = Number(row.expires_at);
        const attempts = Number(row.attempts || 0);

        if (now > expiresAt || attempts >= MAX_OTP_ATTEMPTS) {
          otpMemoryCache.delete(key);
          await deletePersistedOtp(cleanEmail, purpose);
          return { success: false, error: 'Incorrect or expired code' };
        }

        if (constantTimeEqualsHex(dbHash, candidateHash)) {
          otpMemoryCache.delete(key);
          const del = await turso.execute({
            sql: 'DELETE FROM otp_verifications_v2 WHERE email = ? AND purpose = ? AND code_hash = ?',
            args: [cleanEmail, purpose, dbHash],
          });
          if (del.rowsAffected === 0) {
            return { success: false, error: 'Incorrect or expired code' };
          }
          return { success: true };
        }

        const nextAttempts = attempts + 1;
        if (nextAttempts >= MAX_OTP_ATTEMPTS) {
          otpMemoryCache.delete(key);
          await deletePersistedOtp(cleanEmail, purpose);
        } else {
          const mem = otpMemoryCache.get(key);
          if (mem) mem.attempts = nextAttempts;
          await turso.execute({
            sql: 'UPDATE otp_verifications_v2 SET attempts = ? WHERE email = ? AND purpose = ?',
            args: [nextAttempts, cleanEmail, purpose],
          });
        }
        return { success: false, error: 'Incorrect or expired code' };
      }
    } else {
      const db = getDb();
      const row = db
        .prepare('SELECT code_hash, expires_at, attempts FROM otp_verifications WHERE email = ? AND purpose = ?')
        .get(cleanEmail, purpose) as
        | { code_hash: string; expires_at: number; attempts: number }
        | undefined;

      if (row) {
        if (now > row.expires_at || row.attempts >= MAX_OTP_ATTEMPTS) {
          otpMemoryCache.delete(key);
          await deletePersistedOtp(cleanEmail, purpose);
          return { success: false, error: 'Incorrect or expired code' };
        }

        if (constantTimeEqualsHex(row.code_hash, candidateHash)) {
          otpMemoryCache.delete(key);
          const del = db
            .prepare('DELETE FROM otp_verifications WHERE email = ? AND purpose = ? AND code_hash = ?')
            .run(cleanEmail, purpose, row.code_hash);
          if (del.changes === 0) {
            return { success: false, error: 'Incorrect or expired code' };
          }
          return { success: true };
        }

        const nextAttempts = row.attempts + 1;
        if (nextAttempts >= MAX_OTP_ATTEMPTS) {
          otpMemoryCache.delete(key);
          await deletePersistedOtp(cleanEmail, purpose);
        } else {
          const mem = otpMemoryCache.get(key);
          if (mem) mem.attempts = nextAttempts;
          db.prepare('UPDATE otp_verifications SET attempts = ? WHERE email = ? AND purpose = ?').run(
            nextAttempts,
            cleanEmail,
            purpose
          );
        }
        return { success: false, error: 'Incorrect or expired code' };
      }
    }

    // 2. Fallback to memory cache ONLY if DB write had failed
    const cached = otpMemoryCache.get(key);
    if (cached) {
      if (now > cached.expiresAt || cached.attempts >= MAX_OTP_ATTEMPTS) {
        otpMemoryCache.delete(key);
        return { success: false, error: 'Incorrect or expired code' };
      }
      if (constantTimeEqualsHex(cached.codeHash, candidateHash)) {
        otpMemoryCache.delete(key);
        return { success: true };
      }
      cached.attempts += 1;
      if (cached.attempts >= MAX_OTP_ATTEMPTS) {
        otpMemoryCache.delete(key);
      }
    }

    return { success: false, error: 'Incorrect or expired code' };
  } finally {
    verifyingInFlight.delete(key);
  }
}

async function deletePersistedOtp(email: string, purpose: OtpPurpose) {
  const turso = getTursoClient();
  if (turso) {
    try {
      await turso.execute({
        sql: 'DELETE FROM otp_verifications_v2 WHERE email = ? AND purpose = ?',
        args: [email, purpose],
      });
    } catch {
      // Ignore cleanup errors
    }
    return;
  }

  try {
    const db = getDb();
    db.prepare('DELETE FROM otp_verifications WHERE email = ? AND purpose = ?').run(email, purpose);
  } catch {
    // Ignore cleanup errors
  }
}
