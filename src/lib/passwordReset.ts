import crypto from 'node:crypto';
import { getDb } from './db';
import { getTursoClient } from './turso';
import { sendPasswordResetCodeEmail, sendPasswordChangedNoticeEmail } from './email';
import { getCustomerByEmail, updateCustomerPasswordAndRevokeSessions } from './customer';

const RESET_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RESET_COOLDOWN_MS = 60 * 1000; // 60 seconds per-email cooldown
const MAX_RESET_ATTEMPTS = 5;

const resetInFlight = new Set<string>();
let tursoResetMigrated = false;

function getResetSecret(): string {
  return (
    process.env.CUSTOMER_SESSION_SECRET ||
    process.env.TURSO_AUTH_TOKEN ||
    process.env.ADMIN_SESSION_SECRET ||
    'deendrip_pw_reset_hmac_2026'
  );
}

function hashResetCredential(email: string, kind: 'token' | 'otp', rawValue: string): string {
  return crypto
    .createHmac('sha256', getResetSecret())
    .update(`pw_reset:${kind}:${email.trim().toLowerCase()}:${rawValue.trim()}`)
    .digest('hex');
}

function constantTimeEqualsHex(hexA: string, hexB: string): boolean {
  if (!hexA || !hexB || hexA.length !== hexB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
  } catch {
    return false;
  }
}

async function ensureTursoResetSchema() {
  if (tursoResetMigrated) return;
  const turso = getTursoClient();
  if (!turso) return;

  try {
    await turso.execute(`
      CREATE TABLE IF NOT EXISTS password_resets (
        email TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL,
        otp_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_sent_at INTEGER NOT NULL,
        created_at TEXT NOT NULL
      )
    `);
    tursoResetMigrated = true;
  } catch (err) {
    console.warn('Could not ensure password_resets table in Turso:', err);
  }
}

/**
 * Initiates a password reset without revealing whether the email exists.
 * Stores ONLY HMAC-SHA256 digests of the 256-bit URL token and 6-digit code.
 */
export async function requestPasswordReset(email: string, safeSiteUrl: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const customer = await getCustomerByEmail(cleanEmail);

  // Neutral silent return if account does not exist (prevents account enumeration)
  if (!customer) {
    return;
  }

  const now = Date.now();
  const turso = getTursoClient();

  if (turso) {
    await ensureTursoResetSchema();
    const existing = await turso.execute({
      sql: 'SELECT expires_at, attempts, last_sent_at FROM password_resets WHERE email = ?',
      args: [cleanEmail],
    });
    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      if (
        Number(row.expires_at) > now &&
        Number(row.attempts || 0) < MAX_RESET_ATTEMPTS &&
        now - Number(row.last_sent_at || 0) < RESET_COOLDOWN_MS
      ) {
        return; // Cooldown active — prevent duplicate email spam
      }
    }
  } else {
    const db = getDb();
    const existing = db
      .prepare('SELECT expires_at, attempts, last_sent_at FROM password_resets WHERE email = ?')
      .get(cleanEmail) as { expires_at: number; attempts: number; last_sent_at: number } | undefined;
    if (
      existing &&
      existing.expires_at > now &&
      existing.attempts < MAX_RESET_ATTEMPTS &&
      now - existing.last_sent_at < RESET_COOLDOWN_MS
    ) {
      return;
    }
  }

  // Generate 256-bit cryptographic URL token + 6-digit reset code
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const rawOtp = crypto.randomInt(100000, 1000000).toString();
  const tokenHash = hashResetCredential(cleanEmail, 'token', rawToken);
  const otpHash = hashResetCredential(cleanEmail, 'otp', rawOtp);
  const expiresAt = now + RESET_TTL_MS;
  const isoNow = new Date(now).toISOString();

  // Upsert invalidates any previously issued reset token/code for this email
  if (turso) {
    await turso.execute({
      sql: `
        INSERT INTO password_resets (email, token_hash, otp_hash, expires_at, attempts, last_sent_at, created_at)
        VALUES (?, ?, ?, ?, 0, ?, ?)
        ON CONFLICT(email) DO UPDATE SET
          token_hash = excluded.token_hash,
          otp_hash = excluded.otp_hash,
          expires_at = excluded.expires_at,
          attempts = 0,
          last_sent_at = excluded.last_sent_at,
          created_at = excluded.created_at
      `,
      args: [cleanEmail, tokenHash, otpHash, expiresAt, now, isoNow],
    });
  } else {
    const db = getDb();
    db.prepare(`
      INSERT INTO password_resets (email, token_hash, otp_hash, expires_at, attempts, last_sent_at, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?)
      ON CONFLICT(email) DO UPDATE SET
        token_hash = excluded.token_hash,
        otp_hash = excluded.otp_hash,
        expires_at = excluded.expires_at,
        attempts = 0,
        last_sent_at = excluded.last_sent_at,
        created_at = excluded.created_at
    `).run(cleanEmail, tokenHash, otpHash, expiresAt, now, isoNow);
  }

  // Strictly build reset URL from trusted site origin (never client-supplied host/URL)
  const origin = safeSiteUrl.replace(/\/$/, '');
  const resetLink = `${origin}/reset-password?email=${encodeURIComponent(cleanEmail)}&token=${encodeURIComponent(rawToken)}`;

  await sendPasswordResetCodeEmail({
    email: cleanEmail,
    fullName: customer.fullName,
    resetCode: rawOtp,
    resetLink,
    isGoogleOnlyAccount: customer.authProvider === 'google',
  });
}

export type CompleteResetResult =
  | { success: true }
  | { success: false; reason: 'invalid_or_expired' | 'same_password'; error: string };

/**
 * Validates either the 256-bit URL token OR the 6-digit reset code, updates the password,
 * atomically invalidates the reset record, revokes existing sessions, and emails confirmation.
 */
export async function completePasswordReset(params: {
  email: string;
  token?: string;
  code?: string;
  newPassword: string;
}): Promise<CompleteResetResult> {
  const cleanEmail = params.email.trim().toLowerCase();
  const rawToken = params.token?.trim() || '';
  const rawCode = params.code?.trim() || '';

  if (!cleanEmail || (!rawToken && !/^\d{6}$/.test(rawCode))) {
    return {
      success: false,
      reason: 'invalid_or_expired',
      error: 'Invalid or expired password reset link or code.',
    };
  }

  if (resetInFlight.has(cleanEmail)) {
    return {
      success: false,
      reason: 'invalid_or_expired',
      error: 'Invalid or expired password reset link or code.',
    };
  }

  resetInFlight.add(cleanEmail);
  try {
    const now = Date.now();
    const turso = getTursoClient();
    let stored: { token_hash: string; otp_hash: string; expires_at: number; attempts: number } | null = null;

    if (turso) {
      await ensureTursoResetSchema();
      const rs = await turso.execute({
        sql: 'SELECT token_hash, otp_hash, expires_at, attempts FROM password_resets WHERE email = ?',
        args: [cleanEmail],
      });
      if (rs.rows.length > 0) {
        const r = rs.rows[0];
        stored = {
          token_hash: String(r.token_hash),
          otp_hash: String(r.otp_hash),
          expires_at: Number(r.expires_at),
          attempts: Number(r.attempts || 0),
        };
      }
    } else {
      const db = getDb();
      const r = db
        .prepare('SELECT token_hash, otp_hash, expires_at, attempts FROM password_resets WHERE email = ?')
        .get(cleanEmail) as
        | { token_hash: string; otp_hash: string; expires_at: number; attempts: number }
        | undefined;
      if (r) stored = r;
    }

    if (!stored || now > stored.expires_at || stored.attempts >= MAX_RESET_ATTEMPTS) {
      await deletePasswordResetRecord(cleanEmail);
      return {
        success: false,
        reason: 'invalid_or_expired',
        error: 'This reset code or link has expired. Please request a new one.',
      };
    }

    const matchesToken = rawToken
      ? constantTimeEqualsHex(stored.token_hash, hashResetCredential(cleanEmail, 'token', rawToken))
      : false;
    const matchesOtp =
      !matchesToken && rawCode
        ? constantTimeEqualsHex(stored.otp_hash, hashResetCredential(cleanEmail, 'otp', rawCode))
        : false;

    if (!matchesToken && !matchesOtp) {
      const nextAttempts = stored.attempts + 1;
      if (nextAttempts >= MAX_RESET_ATTEMPTS) {
        await deletePasswordResetRecord(cleanEmail);
      } else if (turso) {
        await turso.execute({
          sql: 'UPDATE password_resets SET attempts = ? WHERE email = ?',
          args: [nextAttempts, cleanEmail],
        });
      } else {
        const db = getDb();
        db.prepare('UPDATE password_resets SET attempts = ? WHERE email = ?').run(nextAttempts, cleanEmail);
      }
      return {
        success: false,
        reason: 'invalid_or_expired',
        error: 'Incorrect or expired reset code.',
      };
    }

    const customer = await getCustomerByEmail(cleanEmail);
    if (!customer) {
      await deletePasswordResetRecord(cleanEmail);
      return {
        success: false,
        reason: 'invalid_or_expired',
        error: 'Invalid or expired password reset request.',
      };
    }

    // Check same-password before consuming token so user can pick a different password without requesting a new email
    const updateRes = await updateCustomerPasswordAndRevokeSessions(customer.id, params.newPassword);
    if (!updateRes.success) {
      if (updateRes.reason === 'same_password') {
        return {
          success: false,
          reason: 'same_password',
          error: 'Please choose a new password that you have not used as your current password.',
        };
      }
      return {
        success: false,
        reason: 'invalid_or_expired',
        error: 'Could not update password. Please request a new reset code.',
      };
    }

    // Atomically consume reset token so it can never be reused
    const deleted = await deletePasswordResetRecord(cleanEmail, stored.token_hash);
    if (!deleted) {
      return {
        success: false,
        reason: 'invalid_or_expired',
        error: 'This reset token has already been used.',
      };
    }

    // Send security notification email (non-blocking if mail provider lags)
    sendPasswordChangedNotification(cleanEmail, customer.fullName).catch(() => {});

    return { success: true };
  } finally {
    resetInFlight.delete(cleanEmail);
  }
}

async function deletePasswordResetRecord(email: string, expectedTokenHash?: string): Promise<boolean> {
  const turso = getTursoClient();
  if (turso) {
    try {
      const res = expectedTokenHash
        ? await turso.execute({
            sql: 'DELETE FROM password_resets WHERE email = ? AND token_hash = ?',
            args: [email, expectedTokenHash],
          })
        : await turso.execute({
            sql: 'DELETE FROM password_resets WHERE email = ?',
            args: [email],
          });
      return res.rowsAffected > 0;
    } catch {
      return false;
    }
  }

  try {
    const db = getDb();
    const res = expectedTokenHash
      ? db
          .prepare('DELETE FROM password_resets WHERE email = ? AND token_hash = ?')
          .run(email, expectedTokenHash)
      : db.prepare('DELETE FROM password_resets WHERE email = ?').run(email);
    return res.changes > 0;
  } catch {
    return false;
  }
}

async function sendPasswordChangedNotification(email: string, fullName: string): Promise<void> {
  await sendPasswordChangedNoticeEmail({ email, fullName });
}
