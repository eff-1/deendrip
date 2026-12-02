import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

/**
 * Verifies Same-Origin / CSRF headers for state-changing requests using cookies.
 * Blocks cross-origin POST/PATCH/DELETE attacks while allowing legitimate browser requests.
 */
export function verifyCsrfOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const secFetchSite = req.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host');

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      // Allow exact host match or localhost <-> 127.0.0.1 equivalence in local dev
      const normalizeLocal = (h: string) => h.replace(/^127\.0\.0\.1(?=:|$$)/, 'localhost');
      if (normalizeLocal(originHost) !== normalizeLocal(host)) {
        const configuredSite = process.env.NEXT_PUBLIC_SITE_URL;
        if (configuredSite) {
          const siteHost = new URL(configuredSite).host;
          if (originHost === siteHost) return true;
        }
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

export function createCsrfForbiddenResponse() {
  return NextResponse.json(
    { error: 'Cross-origin request blocked for your security. Please refresh the page and try again.' },
    { status: 403 }
  );
}

/**
 * Computes a privacy-preserving, stable browser/device family signature from User-Agent.
 * Used to detect unrecognized browsers/devices for step-up security without invasive tracking.
 */
export function computeDeviceSignature(req: Request): string {
  const ua = (req.headers.get('user-agent') || 'unknown-ua').slice(0, 300);
  // Extract coarse OS + browser family so minor browser patch updates don't invalidate trusted devices
  const coarseParts: string[] = [];
  if (/iPhone|iPad|iOS/i.test(ua)) coarseParts.push('ios');
  else if (/Android/i.test(ua)) coarseParts.push('android');
  else if (/Windows/i.test(ua)) coarseParts.push('windows');
  else if (/Macintosh|Mac OS/i.test(ua)) coarseParts.push('macos');
  else if (/Linux/i.test(ua)) coarseParts.push('linux');
  else coarseParts.push('other-os');

  if (/Edg\//i.test(ua)) coarseParts.push('edge');
  else if (/Chrome\//i.test(ua)) coarseParts.push('chrome');
  else if (/Firefox\//i.test(ua)) coarseParts.push('firefox');
  else if (/Safari\//i.test(ua)) coarseParts.push('safari');
  else coarseParts.push('other-browser');

  const secret =
    process.env.CUSTOMER_SESSION_SECRET ||
    process.env.TURSO_AUTH_TOKEN ||
    'deendrip_device_sig_2026';

  return crypto
    .createHmac('sha256', `device_sig:${secret}`)
    .update(coarseParts.join('|'))
    .digest('base64url')
    .slice(0, 24);
}

/**
 * Safe error response helper that never exposes stack traces, SQL queries, or internal paths.
 */
export function safeServerError(logLabel: string, err: unknown, publicMessage = 'Something went wrong. Please try again.') {
  console.error(`[${logLabel}]`, err instanceof Error ? err.message : 'Unexpected error');
  return NextResponse.json({ error: publicMessage }, { status: 500 });
}
