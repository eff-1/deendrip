import crypto from 'node:crypto';
import { getDb } from './db';
import { getTursoClient } from './turso';

let tursoEmailPrefsReady = false;

function getUnsubscribeSecret(): string {
  return (
    process.env.CUSTOMER_SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.TURSO_AUTH_TOKEN ||
    'deendrip_unsubscribe_hmac_2026'
  );
}

export async function ensureEmailPreferencesSchema(): Promise<void> {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS email_preferences (
      email TEXT PRIMARY KEY,
      marketing_unsubscribed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    )
  `);

  const turso = getTursoClient();
  if (turso && !tursoEmailPrefsReady) {
    try {
      await turso.execute(`
        CREATE TABLE IF NOT EXISTS email_preferences (
          email TEXT PRIMARY KEY,
          marketing_unsubscribed INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        )
      `);
      tursoEmailPrefsReady = true;
    } catch (err) {
      console.warn('Could not initialize Turso email_preferences table:', err);
    }
  }
}

export function createUnsubscribeToken(email: string): string {
  const cleanEmail = email.trim().toLowerCase();
  const payloadB64 = Buffer.from(JSON.stringify({ e: cleanEmail }), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', `email_unsub:${getUnsubscribeSecret()}`)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyUnsubscribeToken(token: string | null | undefined): string | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  try {
    const expectedSig = crypto
      .createHmac('sha256', `email_unsub:${getUnsubscribeSecret()}`)
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const cleanEmail = typeof decoded?.e === 'string' ? decoded.e.trim().toLowerCase() : '';
    if (!cleanEmail || !cleanEmail.includes('@')) return null;
    return cleanEmail;
  } catch {
    return null;
  }
}

export function getUnsubscribeUrl(email: string, baseSiteUrl = 'https://deendrip.shop'): string {
  const cleanSite = baseSiteUrl.replace(/\/$/, '');
  const token = createUnsubscribeToken(email);
  return `${cleanSite}/unsubscribe?token=${encodeURIComponent(token)}`;
}

export async function isMarketingUnsubscribed(email: string): Promise<boolean> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return false;
  await ensureEmailPreferencesSchema();

  const turso = getTursoClient();
  if (turso) {
    try {
      const res = await turso.execute({
        sql: 'SELECT marketing_unsubscribed FROM email_preferences WHERE email = ?',
        args: [cleanEmail],
      });
      if (res.rows.length > 0) {
        return Number(res.rows[0].marketing_unsubscribed || 0) === 1;
      }
    } catch {
      // Fall back to SQLite check
    }
  }

  const db = getDb();
  const row = db
    .prepare('SELECT marketing_unsubscribed FROM email_preferences WHERE email = ?')
    .get(cleanEmail) as { marketing_unsubscribed?: number } | undefined;
  return Number(row?.marketing_unsubscribed || 0) === 1;
}

export async function setMarketingUnsubscribed(email: string, unsubscribed: boolean): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return;
  await ensureEmailPreferencesSchema();

  const flag = unsubscribed ? 1 : 0;
  const now = new Date().toISOString();

  const db = getDb();
  db.prepare(`
    INSERT INTO email_preferences (email, marketing_unsubscribed, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(email) DO UPDATE SET
      marketing_unsubscribed = excluded.marketing_unsubscribed,
      updated_at = excluded.updated_at
  `).run(cleanEmail, flag, now);

  const turso = getTursoClient();
  if (turso) {
    try {
      await turso.execute({
        sql: `INSERT INTO email_preferences (email, marketing_unsubscribed, updated_at)
              VALUES (?, ?, ?)
              ON CONFLICT(email) DO UPDATE SET
                marketing_unsubscribed = excluded.marketing_unsubscribed,
                updated_at = excluded.updated_at`,
        args: [cleanEmail, flag, now],
      });
    } catch (err) {
      console.warn('Could not sync email_preferences to Turso:', err);
    }
  }
}

export function maskEmailForDisplay(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}${'*'.repeat(Math.max(2, local.length - head.length))}@${domain}`;
}
