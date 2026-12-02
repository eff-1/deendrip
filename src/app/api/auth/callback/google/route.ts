import { NextRequest, NextResponse } from 'next/server';
import { findOrCreateGoogleCustomer, recordCustomerTrustedLogin } from '@/lib/customer';
import {
  CUSTOMER_SESSION_COOKIE,
  TRUSTED_DEVICE_COOKIE,
  createSignedCustomerToken,
  createTrustedDeviceToken,
} from '@/lib/auth';
import {
  getGoogleOAuthConfig,
  sanitizeReturnUrl,
} from '@/lib/googleOAuth';
import { computeDeviceSignature } from '@/lib/security';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const code = searchParams.get('code');
  const error = searchParams.get('error');
  const stateRaw = searchParams.get('state');

  const { clientId, clientSecret, siteUrl, redirectUri, isConfigured } = getGoogleOAuthConfig(req);

  let returnUrl = '/checkout';
  let mode: 'signin' | 'signup' = 'signup';
  let stateNonce = '';

  if (stateRaw) {
    try {
      const parsed = JSON.parse(Buffer.from(stateRaw, 'base64url').toString('utf8'));
      returnUrl = sanitizeReturnUrl(parsed.returnUrl, '/checkout');
      mode = parsed.mode === 'signin' ? 'signin' : 'signup';
      stateNonce = String(parsed.nonce || '');
    } catch {
      // Ignore malformed state
    }
  }

  const target = new URL(returnUrl, siteUrl);

  if (error || !code) {
    target.searchParams.set('google_error', error || 'access_denied');
    const res = NextResponse.redirect(target.toString());
    res.cookies.delete('deendrip_oauth_nonce');
    return res;
  }

  // Verify CSRF state nonce
  const cookieNonce = req.cookies.get('deendrip_oauth_nonce')?.value;
  if (!cookieNonce || !stateNonce || cookieNonce !== stateNonce) {
    target.searchParams.set('google_error', 'invalid_state');
    const res = NextResponse.redirect(target.toString());
    res.cookies.delete('deendrip_oauth_nonce');
    return res;
  }

  if (!isConfigured || !clientId || !clientSecret) {
    target.searchParams.set('google_error', 'missing_credentials');
    const res = NextResponse.redirect(target.toString());
    res.cookies.delete('deendrip_oauth_nonce');
    return res;
  }

  try {
    // 1. Exchange authorization code for Google OAuth tokens
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      target.searchParams.set('google_error', 'token_exchange_failed');
      const res = NextResponse.redirect(target.toString());
      res.cookies.delete('deendrip_oauth_nonce');
      return res;
    }

    // 2. Fetch authenticated Google account profile
    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    const userData = await userRes.json();
    if (!userRes.ok || !userData.email || userData.email_verified === false) {
      target.searchParams.set('google_error', 'userinfo_failed');
      const res = NextResponse.redirect(target.toString());
      res.cookies.delete('deendrip_oauth_nonce');
      return res;
    }

    const email = String(userData.email).toLowerCase().trim();
    const fullName = String(userData.name || userData.given_name || email.split('@')[0]).trim();
    const googleId = userData.sub ? String(userData.sub) : undefined;
    const deviceSig = computeDeviceSignature(req);

    // 3. Find or create customer in database (Google email is already cryptographically verified by Google OAuth 2.0)
    const { customer } = await findOrCreateGoogleCustomer({
      email,
      fullName,
      googleId,
      deviceSig,
    });

    await recordCustomerTrustedLogin(customer.id, deviceSig);

    const isSecure = siteUrl.startsWith('https://');
    const sessionToken = createSignedCustomerToken(
      {
        id: customer.id,
        email: customer.email,
        username: customer.username,
        fullName: customer.fullName,
        sessionVersion: customer.sessionVersion ?? 1,
      },
      30
    );

    const trustedDeviceToken = createTrustedDeviceToken(
      {
        customerId: customer.id,
        email: customer.email,
        deviceSig,
        sessionVersion: customer.sessionVersion ?? 1,
      },
      90
    );

    const needsOnboarding = !customer.phone || !customer.streetAddress || !customer.city;
    target.searchParams.set('google_auth', 'active');
    if (needsOnboarding) {
      target.searchParams.set('onboarding', '1');
    }

    const response = NextResponse.redirect(target.toString());
    response.cookies.delete('deendrip_oauth_nonce');
    response.cookies.delete('deendrip_google_pending');

    response.cookies.set(CUSTOMER_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });

    response.cookies.set(TRUSTED_DEVICE_COOKIE, trustedDeviceToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 90 * 24 * 60 * 60,
    });

    return response;
  } catch (err: unknown) {
    console.error('[google-oauth-callback]', err instanceof Error ? err.message : 'Unexpected error');
    target.searchParams.set('google_error', 'server_error');
    const res = NextResponse.redirect(target.toString());
    res.cookies.delete('deendrip_oauth_nonce');
    return res;
  }
}
