import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getGoogleOAuthConfig, sanitizeReturnUrl } from '@/lib/googleOAuth';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawMode = searchParams.get('mode');
  const mode: 'signin' | 'signup' = rawMode === 'signin' ? 'signin' : 'signup';
  const returnUrl = sanitizeReturnUrl(searchParams.get('returnUrl'), '/checkout');

  const { clientId, siteUrl, redirectUri, isConfigured } = getGoogleOAuthConfig(req);

  if (!isConfigured || !clientId) {
    console.error('Google OAuth Error: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing in .env.local');
    const target = new URL(returnUrl, siteUrl);
    target.searchParams.set('google_error', 'missing_credentials');
    return NextResponse.redirect(target.toString());
  }

  // Generate cryptographic CSRF nonce
  const nonce = crypto.randomBytes(16).toString('hex');
  const stateData = Buffer.from(JSON.stringify({ mode, returnUrl, nonce })).toString('base64url');

  // Official Google OAuth 2.0 Authorization Endpoint (accounts.google.com)
  const googleAuthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  googleAuthUrl.searchParams.set('client_id', clientId);
  googleAuthUrl.searchParams.set('redirect_uri', redirectUri);
  googleAuthUrl.searchParams.set('response_type', 'code');
  googleAuthUrl.searchParams.set('scope', 'openid email profile');
  googleAuthUrl.searchParams.set('prompt', 'select_account');
  googleAuthUrl.searchParams.set('access_type', 'online');
  googleAuthUrl.searchParams.set('state', stateData);

  const response = NextResponse.redirect(googleAuthUrl.toString());
  response.cookies.set('deendrip_oauth_nonce', nonce, {
    httpOnly: true,
    sameSite: 'lax',
    secure: siteUrl.startsWith('https://'),
    path: '/',
    maxAge: 600, // 10 minutes
  });

  return response;
}
