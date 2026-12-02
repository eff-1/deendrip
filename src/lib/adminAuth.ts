import { NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME } from './auth';
import { verifyLiveAdminSession, type AuthenticatedAdmin } from './enterpriseDb';
import { hasAdminPermission, type AdminPermission } from './adminRbac';
import { verifyCsrfOrigin } from './security';
import { getClientIp } from './rateLimit';

export type { AuthenticatedAdmin };

export function parseCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
  }
  return null;
}

/**
 * Resolves the signed-in admin from the request cookie header or Next.js cookies() store.
 * Verifies the HMAC signature AND the live DB session, active status and session version.
 */
export async function getAdminFromRequest(request?: Request): Promise<AuthenticatedAdmin | null> {
  try {
    let token: string | null | undefined;
    if (request) {
      token = parseCookieValue(request.headers.get('cookie'), ADMIN_COOKIE_NAME);
    }
    if (!token) {
      try {
        const { cookies } = await import('next/headers');
        const cookieStore = await cookies();
        token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
      } catch {
        // Running outside Next request async storage (e.g. direct unit test)
      }
    }
    if (!token) return null;
    return await verifyLiveAdminSession(token);
  } catch {
    return null;
  }
}

/** Backward-compatible helper: returns the admin or null (no permission check). */
export async function requireAdmin(request?: Request): Promise<AuthenticatedAdmin | null> {
  return getAdminFromRequest(request);
}

export type AdminGuardResult =
  | { ok: true; admin: AuthenticatedAdmin; ip: string }
  | { ok: false; response: NextResponse };

/**
 * Standard guard for every admin API route:
 *  1. CSRF same-origin check on state-changing methods
 *  2. Live session verification
 *  3. Server-side RBAC permission check (one or more permissions; any-of)
 */
export async function guardAdmin(
  request: Request,
  permission?: AdminPermission | AdminPermission[]
): Promise<AdminGuardResult> {
  if (!verifyCsrfOrigin(request)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Request blocked. Please refresh the page and try again.' },
        { status: 403 }
      ),
    };
  }

  const admin = await getAdminFromRequest(request);
  if (!admin) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Your session has expired. Please sign in again.' },
        { status: 401 }
      ),
    };
  }

  if (permission) {
    const list = Array.isArray(permission) ? permission : [permission];
    const allowed = list.some((p) => hasAdminPermission(admin, p));
    if (!allowed) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'You do not have permission to perform this action.' },
          { status: 403 }
        ),
      };
    }
  }

  return { ok: true, admin, ip: getClientIp(request) };
}

/**
 * Requires that the admin authenticated recently (default 15 minutes) for high-risk actions
 * such as refunds, staff role changes and permanent deletions.
 */
export function isRecentlyAuthenticated(admin: AuthenticatedAdmin, maxAgeMinutes = 15): boolean {
  if (!admin.iat) return false;
  return Date.now() - admin.iat <= maxAgeMinutes * 60 * 1000;
}

export function recentAuthRequiredResponse(): NextResponse {
  return NextResponse.json(
    {
      error: 'For your security, please sign in again to confirm this sensitive action.',
      code: 'REAUTH_REQUIRED',
    },
    { status: 401 }
  );
}
