import crypto from 'node:crypto';
import { getDb } from './db';
import { getTursoClient } from './turso';
import { hashPassword, verifyPassword } from './auth';
import type { Customer } from './types';

interface CustomerRow {
  id: string;
  username: string;
  full_name: string;
  email: string;
  phone: string;
  street_address: string;
  city: string;
  state: string;
  password_hash: string;
  salt: string;
  session_version?: number | null;
  auth_provider?: string | null;
  failed_login_count?: number | null;
  locked_until?: number | null;
  last_device_sig?: string | null;
  created_at: string;
  updated_at: string | null;
}

const MAX_ACCOUNT_FAILED_LOGINS = 6;
const ACCOUNT_LOCKOUT_MS = 10 * 60 * 1000; // 10 minutes
const STEP_UP_FAILED_THRESHOLD = 4;

// Precomputed dummy PBKDF2 salt/hash to equalize response timing when an identifier does not exist
const DUMMY_CREDS = hashPassword('deendrip_constant_time_dummy_guard_2026');

let tursoCustomerMigrated = false;

async function ensureTursoCustomerSchema() {
  if (tursoCustomerMigrated) return;
  const turso = getTursoClient();
  if (!turso) return;

  try {
    await turso.execute(`
      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT NOT NULL,
        street_address TEXT NOT NULL,
        city TEXT NOT NULL,
        state TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        session_version INTEGER NOT NULL DEFAULT 1,
        auth_provider TEXT NOT NULL DEFAULT 'password',
        failed_login_count INTEGER NOT NULL DEFAULT 0,
        locked_until INTEGER,
        last_device_sig TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT
      )
    `);
    const alterStatements = [
      'ALTER TABLE customers ADD COLUMN session_version INTEGER NOT NULL DEFAULT 1',
      "ALTER TABLE customers ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'password'",
      'ALTER TABLE customers ADD COLUMN failed_login_count INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE customers ADD COLUMN locked_until INTEGER',
      'ALTER TABLE customers ADD COLUMN last_device_sig TEXT',
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email_lower ON customers(LOWER(email))',
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_username_lower ON customers(LOWER(username))',
    ];
    for (const stmt of alterStatements) {
      try {
        await turso.execute(stmt);
      } catch {
        // Column or index already exists
      }
    }
    tursoCustomerMigrated = true;
  } catch (err) {
    console.warn('Could not migrate Turso customers schema:', err);
  }
}

function rowToCustomer(row: CustomerRow): Customer {
  return {
    id: String(row.id || ''),
    username: String(row.username || ''),
    fullName: String(row.full_name || 'Deen Drip Member'),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    streetAddress: String(row.street_address || ''),
    city: String(row.city || ''),
    state: String(row.state || 'Lagos'),
    sessionVersion: Number(row.session_version || 1),
    authProvider:
      row.auth_provider === 'google'
        ? 'google'
        : row.auth_provider === 'both'
        ? 'both'
        : 'password',
    hasLocalPassword: row.auth_provider !== 'google',
    createdAt: String(row.created_at || ''),
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

export async function createCustomer(data: {
  username: string;
  fullName: string;
  email: string;
  phone: string;
  streetAddress: string;
  city: string;
  state: string;
  password: string;
  authProvider?: 'password' | 'google';
  deviceSig?: string;
}): Promise<Customer> {
  await ensureTursoCustomerSchema();

  const id = `cust_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(data.password);
  const cleanUsername = data.username.trim().toLowerCase();
  const cleanEmail = data.email.trim().toLowerCase();
  const cleanName = data.fullName.trim();
  const cleanPhone = data.phone.trim();
  const cleanAddress = data.streetAddress.trim();
  const cleanCity = data.city.trim();
  const cleanState = data.state.trim();
  const provider = data.authProvider || 'password';
  const deviceSig = data.deviceSig || null;

  const turso = getTursoClient();
  if (turso) {
    await turso.execute({
      sql: `INSERT INTO customers (
              id, username, full_name, email, phone, street_address, city, state,
              password_hash, salt, session_version, auth_provider, failed_login_count,
              locked_until, last_device_sig, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, NULL, ?, ?, ?)`,
      args: [
        id,
        cleanUsername,
        cleanName,
        cleanEmail,
        cleanPhone,
        cleanAddress,
        cleanCity,
        cleanState,
        hash,
        salt,
        provider,
        deviceSig,
        now,
        now,
      ],
    });
  } else {
    const db = getDb();
    db.prepare(`
      INSERT INTO customers (
        id, username, full_name, email, phone, street_address, city, state,
        password_hash, salt, session_version, auth_provider, failed_login_count,
        locked_until, last_device_sig, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, NULL, ?, ?, ?)
    `).run(
      id,
      cleanUsername,
      cleanName,
      cleanEmail,
      cleanPhone,
      cleanAddress,
      cleanCity,
      cleanState,
      hash,
      salt,
      provider,
      deviceSig,
      now,
      now
    );
  }

  return {
    id,
    username: cleanUsername,
    fullName: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    streetAddress: cleanAddress,
    city: cleanCity,
    state: cleanState,
    sessionVersion: 1,
    authProvider: provider,
    hasLocalPassword: provider !== 'google',
    createdAt: now,
    updatedAt: now,
  };
}

export async function getCustomerById(id: string): Promise<Customer | null> {
  await ensureTursoCustomerSchema();
  const turso = getTursoClient();
  if (turso) {
    const res = await turso.execute({
      sql: 'SELECT * FROM customers WHERE id = ?',
      args: [id],
    });
    if (res.rows.length === 0) return null;
    return rowToCustomer(res.rows[0] as unknown as CustomerRow);
  }

  const db = getDb();
  const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as CustomerRow | undefined;
  return row ? rowToCustomer(row) : null;
}

export async function getCustomerByEmail(email: string): Promise<Customer | null> {
  await ensureTursoCustomerSchema();
  const clean = email.trim().toLowerCase();
  const turso = getTursoClient();
  if (turso) {
    const res = await turso.execute({
      sql: 'SELECT * FROM customers WHERE LOWER(email) = LOWER(?)',
      args: [clean],
    });
    if (res.rows.length === 0) return null;
    return rowToCustomer(res.rows[0] as unknown as CustomerRow);
  }

  const db = getDb();
  const row = db
    .prepare('SELECT * FROM customers WHERE LOWER(email) = LOWER(?)')
    .get(clean) as CustomerRow | undefined;
  return row ? rowToCustomer(row) : null;
}

export async function getCustomerByUsername(username: string): Promise<Customer | null> {
  await ensureTursoCustomerSchema();
  const clean = username.trim().toLowerCase();
  const turso = getTursoClient();
  if (turso) {
    const res = await turso.execute({
      sql: 'SELECT * FROM customers WHERE LOWER(username) = LOWER(?)',
      args: [clean],
    });
    if (res.rows.length === 0) return null;
    return rowToCustomer(res.rows[0] as unknown as CustomerRow);
  }

  const db = getDb();
  const row = db
    .prepare('SELECT * FROM customers WHERE LOWER(username) = LOWER(?)')
    .get(clean) as CustomerRow | undefined;
  return row ? rowToCustomer(row) : null;
}

export type LoginAuthResult =
  | { status: 'authenticated'; customer: Customer }
  | { status: 'step_up_required'; customer: Customer }
  | { status: 'locked'; retryAfterSeconds: number }
  | { status: 'invalid' };

/**
 * Hardened password verification with:
 * - Constant-time dummy PBKDF2 hash when account does not exist (prevents timing enumeration)
 * - Account-level temporary lockout after repeated failed attempts
 * - Step-up OTP requirement only when suspicious activity + unrecognized browser signature occur
 */
export async function authenticateCustomerPassword(
  identifier: string,
  password: string,
  deviceSig?: string,
  hasTrustedDeviceForAccount: boolean = false
): Promise<LoginAuthResult> {
  await ensureTursoCustomerSchema();
  const clean = identifier.trim().toLowerCase();
  let row: CustomerRow | undefined;

  const turso = getTursoClient();
  if (turso) {
    const res = await turso.execute({
      sql: 'SELECT * FROM customers WHERE LOWER(email) = ? OR LOWER(username) = ?',
      args: [clean, clean],
    });
    if (res.rows.length > 0) {
      row = res.rows[0] as unknown as CustomerRow;
    }
  } else {
    const db = getDb();
    row = db
      .prepare('SELECT * FROM customers WHERE LOWER(email) = ? OR LOWER(username) = ?')
      .get(clean, clean) as CustomerRow | undefined;
  }

  if (!row) {
    // Run dummy PBKDF2 derivation to prevent timing-based user enumeration
    verifyPassword(password, DUMMY_CREDS.hash, DUMMY_CREDS.salt);
    return { status: 'invalid' };
  }

  const nowMs = Date.now();
  const lockedUntil = Number(row.locked_until || 0);
  if (lockedUntil > nowMs) {
    const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntil - nowMs) / 1000));
    return { status: 'locked', retryAfterSeconds };
  }

  const isValid = verifyPassword(password, row.password_hash, row.salt);
  const currentFailures = Number(row.failed_login_count || 0);

  if (!isValid) {
    const nextFailures = currentFailures + 1;
    const nextLock = nextFailures >= MAX_ACCOUNT_FAILED_LOGINS ? nowMs + ACCOUNT_LOCKOUT_MS : null;

    if (turso) {
      await turso.execute({
        sql: 'UPDATE customers SET failed_login_count = ?, locked_until = ? WHERE id = ?',
        args: [nextFailures, nextLock, row.id],
      });
    } else {
      const db = getDb();
      db.prepare('UPDATE customers SET failed_login_count = ?, locked_until = ? WHERE id = ?').run(
        nextFailures,
        nextLock,
        row.id
      );
    }

    if (nextLock) {
      return { status: 'locked', retryAfterSeconds: Math.ceil(ACCOUNT_LOCKOUT_MS / 1000) };
    }
    return { status: 'invalid' };
  }

  const customer = rowToCustomer(row);
  const isUnrecognizedDevice =
    !hasTrustedDeviceForAccount &&
    Boolean(deviceSig && row.last_device_sig && row.last_device_sig !== deviceSig);

  // Trigger step-up OTP ONLY on meaningful anomaly: prior failed attempts + unrecognized device
  if (currentFailures >= STEP_UP_FAILED_THRESHOLD && isUnrecognizedDevice) {
    return { status: 'step_up_required', customer };
  }

  await recordCustomerTrustedLogin(row.id, deviceSig);
  return { status: 'authenticated', customer };
}

/**
 * Backwards-compatible wrapper around authenticateCustomerPassword.
 */
export async function verifyCustomerLogin(identifier: string, password: string): Promise<Customer | null> {
  const res = await authenticateCustomerPassword(identifier, password);
  return res.status === 'authenticated' ? res.customer : null;
}

export async function recordCustomerTrustedLogin(customerId: string, deviceSig?: string): Promise<void> {
  await ensureTursoCustomerSchema();
  const now = new Date().toISOString();
  const turso = getTursoClient();
  if (turso) {
    await turso.execute({
      sql: `UPDATE customers
            SET failed_login_count = 0,
                locked_until = NULL,
                last_device_sig = COALESCE(?, last_device_sig),
                updated_at = ?
            WHERE id = ?`,
      args: [deviceSig ?? null, now, customerId],
    });
    return;
  }

  const db = getDb();
  db.prepare(`
    UPDATE customers
    SET failed_login_count = 0,
        locked_until = NULL,
        last_device_sig = COALESCE(?, last_device_sig),
        updated_at = ?
    WHERE id = ?
  `).run(deviceSig ?? null, now, customerId);
}

export async function updateCustomerPasswordAndRevokeSessions(
  customerId: string,
  newPassword: string
): Promise<{ success: boolean; reason?: 'not_found' | 'same_password'; newSessionVersion?: number }> {
  await ensureTursoCustomerSchema();
  const turso = getTursoClient();
  let row: CustomerRow | undefined;

  if (turso) {
    const res = await turso.execute({
      sql: 'SELECT * FROM customers WHERE id = ?',
      args: [customerId],
    });
    if (res.rows.length > 0) {
      row = res.rows[0] as unknown as CustomerRow;
    }
  } else {
    const db = getDb();
    row = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as CustomerRow | undefined;
  }

  if (!row) {
    return { success: false, reason: 'not_found' };
  }

  // Reject reusing the exact same password
  if (verifyPassword(newPassword, row.password_hash, row.salt)) {
    return { success: false, reason: 'same_password' };
  }

  const { hash, salt } = hashPassword(newPassword);
  const nextSessionVersion = Number(row.session_version || 1) + 1;
  const now = new Date().toISOString();

  if (turso) {
    await turso.execute({
      sql: `UPDATE customers
            SET password_hash = ?,
                salt = ?,
                session_version = ?,
                auth_provider = CASE WHEN auth_provider = 'google' THEN 'both' ELSE auth_provider END,
                failed_login_count = 0,
                locked_until = NULL,
                updated_at = ?
            WHERE id = ?`,
      args: [hash, salt, nextSessionVersion, now, customerId],
    });
  } else {
    const db = getDb();
    db.prepare(`
      UPDATE customers
      SET password_hash = ?,
          salt = ?,
          session_version = ?,
          auth_provider = CASE WHEN auth_provider = 'google' THEN 'both' ELSE auth_provider END,
          failed_login_count = 0,
          locked_until = NULL,
          updated_at = ?
      WHERE id = ?
    `).run(hash, salt, nextSessionVersion, now, customerId);
  }

  return { success: true, newSessionVersion: nextSessionVersion };
}

/**
 * Increments a customer's session_version in persistent storage so all existing session tokens
 * across every tab, browser, and device are invalidated immediately on sign-out.
 */
export async function revokeCustomerSessions(customerId: string): Promise<number> {
  await ensureTursoCustomerSchema();
  const now = new Date().toISOString();
  const turso = getTursoClient();

  if (turso) {
    const existing = await turso.execute({
      sql: 'SELECT session_version FROM customers WHERE id = ?',
      args: [customerId],
    });
    const nextVersion = Number(existing.rows[0]?.session_version || 1) + 1;
    await turso.execute({
      sql: 'UPDATE customers SET session_version = ?, updated_at = ? WHERE id = ?',
      args: [nextVersion, now, customerId],
    });
    return nextVersion;
  }

  const db = getDb();
  const row = db.prepare('SELECT session_version FROM customers WHERE id = ?').get(customerId) as
    | { session_version?: number | null }
    | undefined;
  const nextVersion = Number(row?.session_version || 1) + 1;
  db.prepare('UPDATE customers SET session_version = ?, updated_at = ? WHERE id = ?').run(
    nextVersion,
    now,
    customerId
  );
  return nextVersion;
}

export async function updateCustomerAddress(
  id: string,
  address: { streetAddress: string; city: string; state: string; phone?: string }
): Promise<boolean> {
  await ensureTursoCustomerSchema();
  const now = new Date().toISOString();
  const turso = getTursoClient();
  if (turso) {
    const res = await turso.execute({
      sql: `UPDATE customers
            SET street_address = ?, city = ?, state = ?, phone = COALESCE(?, phone), updated_at = ?
            WHERE id = ?`,
      args: [
        address.streetAddress.trim(),
        address.city.trim(),
        address.state.trim(),
        address.phone?.trim() ?? null,
        now,
        id,
      ],
    });
    return res.rowsAffected > 0;
  }

  const db = getDb();
  const res = db
    .prepare(`
      UPDATE customers
      SET street_address = ?, city = ?, state = ?, phone = COALESCE(?, phone), updated_at = ?
      WHERE id = ?
    `)
    .run(
      address.streetAddress.trim(),
      address.city.trim(),
      address.state.trim(),
      address.phone?.trim() ?? null,
      now,
      id
    );
  return res.changes > 0;
}

export async function findOrCreateGoogleCustomer(data: {
  email: string;
  fullName: string;
  googleId?: string;
  deviceSig?: string;
}): Promise<{ customer: Customer; isNewAccount: boolean }> {
  await ensureTursoCustomerSchema();
  const cleanEmail = data.email.trim().toLowerCase();
  const existing = await getCustomerByEmail(cleanEmail);
  if (existing) {
    return { customer: existing, isNewAccount: false };
  }

  const basePrefix =
    cleanEmail
      .split('@')[0]
      .replace(/[^a-zA-Z0-9_]/g, '')
      .toLowerCase()
      .slice(0, 20) || 'deendrip';

  let username = `${basePrefix}_${crypto.randomBytes(2).toString('hex')}`;
  const conflict = await getCustomerByUsername(username);
  if (conflict) {
    username = `${basePrefix}_${crypto.randomBytes(4).toString('hex')}`;
  }

  const customer = await createCustomer({
    username,
    fullName: data.fullName || 'Deen Drip Member',
    email: cleanEmail,
    phone: '',
    streetAddress: '',
    city: '',
    state: 'Lagos',
    password: `google_oauth_${crypto.randomBytes(24).toString('hex')}`,
    authProvider: 'google',
    deviceSig: data.deviceSig,
  });

  return { customer, isNewAccount: true };
}
