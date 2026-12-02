import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_ADMIN_PORTAL_SLUG = 'dd-vault-84m2k';

const OBVIOUS_DISALLOWED_SLUGS = new Set([
  'admin',
  'administrator',
  'dashboard',
  'backend',
  'wp-admin',
  'staff',
  'portal',
  'manage',
  'ops',
  'login',
]);

function readEnvSlugFallback(): string | null {
  try {
    const envPath = path.join(process.cwd(), '.env.local');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (trimmed.startsWith('ADMIN_PORTAL_SLUG=')) {
          const val = trimmed.slice('ADMIN_PORTAL_SLUG='.length).trim().replace(/^["']|["']$/g, '');
          if (val) return val;
        }
      }
    }
  } catch {
    // Ignore file fallback read failure (Edge/serverless safe)
  }
  return null;
}

/**
 * Returns the configured non-obvious administrative entry slug.
 * Never returns obvious administrative path segments like /admin or /dashboard.
 */
export function getAdminPortalSlug(): string {
  const raw = (process.env.ADMIN_PORTAL_SLUG || readEnvSlugFallback() || DEFAULT_ADMIN_PORTAL_SLUG)
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();

  if (!raw || raw.length < 6 || OBVIOUS_DISALLOWED_SLUGS.has(raw) || !/^[a-z0-9-]+$/.test(raw)) {
    return DEFAULT_ADMIN_PORTAL_SLUG;
  }

  return raw;
}

export function getAdminPortalPath(subpath: string = ''): string {
  const cleanSub = subpath.replace(/^\/+/, '');
  return cleanSub ? `/${getAdminPortalSlug()}/${cleanSub}` : `/${getAdminPortalSlug()}`;
}

export function getAdminLoginPath(): string {
  return getAdminPortalPath('login');
}

export function isValidAdminSlugCandidate(candidate: string): boolean {
  const expected = getAdminPortalSlug();
  const clean = (candidate || '').trim().toLowerCase();
  if (clean.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(expected));
  } catch {
    return clean === expected;
  }
}

export const BLOCKED_PREDICTABLE_ADMIN_PATHS = [
  '/admin',
  '/dashboard',
  '/administrator',
  '/backend',
  '/wp-admin',
  '/wp-login.php',
] as const;
