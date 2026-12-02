import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface PendingGooglePayload {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  streetAddress: string;
  city: string;
  state: string;
  mode: 'signin' | 'signup';
  otpSent: boolean;
  exp: number;
}

export function getGoogleOAuthConfig(req: Request) {
  let clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
  let clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
  let envSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || '';

  if (!clientId || !clientSecret) {
    try {
      const envPath = path.join(process.cwd(), '.env.local');
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf8');
        for (const line of content.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          if (trimmed.startsWith('GOOGLE_CLIENT_ID=')) {
            clientId = clientId || trimmed.slice('GOOGLE_CLIENT_ID='.length).trim().replace(/^["']|["']$/g, '');
          } else if (trimmed.startsWith('NEXT_PUBLIC_GOOGLE_CLIENT_ID=')) {
            clientId = clientId || trimmed.slice('NEXT_PUBLIC_GOOGLE_CLIENT_ID='.length).trim().replace(/^["']|["']$/g, '');
          } else if (trimmed.startsWith('GOOGLE_CLIENT_SECRET=')) {
            clientSecret = clientSecret || trimmed.slice('GOOGLE_CLIENT_SECRET='.length).trim().replace(/^["']|["']$/g, '');
          } else if (trimmed.startsWith('NEXT_PUBLIC_SITE_URL=')) {
            envSiteUrl = envSiteUrl || trimmed.slice('NEXT_PUBLIC_SITE_URL='.length).trim().replace(/^["']|["']$/g, '');
          }
        }
      }
    } catch {
      // Ignore file read errors in serverless environments
    }
  }

  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const rawHost = forwardedHost || req.headers.get('host') || 'localhost:3000';
  const host = rawHost.startsWith('127.0.0.1:') ? rawHost.replace('127.0.0.1:', 'localhost:') : rawHost;
  const hostLower = host.toLowerCase();
  const protocol =
    forwardedProto || (hostLower.includes('localhost') || hostLower.startsWith('127.') ? 'http' : 'https');

  // Always match the exact live request origin on deendrip.shop / www.deendrip.shop / localhost
  // so OAuth state cookies and redirect_uri never mismatch across www vs non-www subdomains.
  const requestOrigin = `${protocol}://${host}`;
  const isKnownLiveOrLocalHost =
    hostLower === 'deendrip.shop' ||
    hostLower === 'www.deendrip.shop' ||
    hostLower.includes('localhost') ||
    hostLower.endsWith('.vercel.app');

  const siteUrl = isKnownLiveOrLocalHost
    ? requestOrigin
    : envSiteUrl && !envSiteUrl.includes('localhost')
    ? envSiteUrl.replace(/\/$/, '')
    : requestOrigin;

  const explicitRedirectUri = (process.env.GOOGLE_REDIRECT_URI || '').trim();
  const redirectUri = explicitRedirectUri || `${siteUrl}/api/auth/callback/google`;

  return {
    clientId,
    clientSecret,
    siteUrl,
    redirectUri,
    isConfigured: Boolean(clientId && clientSecret),
  };
}

export function sanitizeReturnUrl(raw: string | null | undefined, fallback = '/checkout'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
  return trimmed;
}

function getSigningKey(fallbackSecret: string): string {
  return (
    process.env.GOOGLE_CLIENT_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.TURSO_AUTH_TOKEN ||
    fallbackSecret ||
    'deendrip-google-oauth-hmac-key'
  );
}

export function signPendingGooglePayload(payload: PendingGooglePayload, secretHint = ''): string {
  const dataB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey(secretHint))
    .update(dataB64)
    .digest('base64url');
  return `${dataB64}.${sig}`;
}

export function verifyPendingGooglePayload(token: string | undefined, secretHint = ''): PendingGooglePayload | null {
  if (!token || !token.includes('.')) return null;
  const [dataB64, sig] = token.split('.');
  if (!dataB64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey(secretHint))
    .update(dataB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(dataB64, 'base64url').toString('utf8')) as PendingGooglePayload;
    if (!parsed.email || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}
