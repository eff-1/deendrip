import { NextRequest, NextResponse } from 'next/server';
import { authenticateCustomerPassword } from '@/lib/customer';
import {
  CUSTOMER_SESSION_COOKIE,
  TRUSTED_DEVICE_COOKIE,
  createSignedCustomerToken,
  createTrustedDeviceToken,
  verifyTrustedDeviceToken,
} from '@/lib/auth';
import { getGoogleOAuthConfig, signPendingGooglePayload } from '@/lib/googleOAuth';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import { cleanPlainText } from '@/lib/sanitize';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  computeDeviceSignature,
  safeServerError,
} from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return createCsrfForbiddenResponse();
    }

    // 1. Sliding-window IP rate limiting: 8 login attempts per 5 minutes
    const rateCheck = checkRateLimit(req, 'customer-login', 8, 300);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many login attempts. Please wait a few minutes before trying again.'
      );
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid sign-in request.' }, { status: 400 });
    }

    const { identifier, password, rememberMe = true } = body;

    if (!identifier || !password) {
      return NextResponse.json(
        { error: 'Please enter both your email/username and password.' },
        { status: 400 }
      );
    }

    const cleanIdentifier = cleanPlainText(identifier, 120).trim();
    const rawPassword = String(password);
    if (!cleanIdentifier || rawPassword.length > 128) {
      return NextResponse.json(
        { error: 'Invalid email/username or password.' },
        { status: 401 }
      );
    }

    const deviceSig = computeDeviceSignature(req);
    const trustedCookie = req.cookies.get(TRUSTED_DEVICE_COOKIE)?.value;
    const trustedPayload = verifyTrustedDeviceToken(trustedCookie, deviceSig);
    const matchesTrusted = Boolean(
      trustedPayload &&
        (trustedPayload.email === cleanIdentifier.toLowerCase() || Boolean(trustedPayload.customerId))
    );

    const authResult = await authenticateCustomerPassword(
      cleanIdentifier,
      rawPassword,
      deviceSig,
      matchesTrusted
    );

    if (authResult.status === 'invalid') {
      return NextResponse.json(
        { error: 'Invalid email/username or password.' },
        { status: 401 }
      );
    }

    if (authResult.status === 'locked') {
      return NextResponse.json(
        {
          error: `Too many failed sign-in attempts. Please try again in ${Math.ceil(
            authResult.retryAfterSeconds / 60
          )} minutes or reset your password.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(authResult.retryAfterSeconds) },
        }
      );
    }

    const isSecure =
      req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';

    // Only on suspicious anomaly (repeated failed attempts + unrecognized device): request step-up OTP
    if (authResult.status === 'step_up_required') {
      const { clientSecret } = getGoogleOAuthConfig(req);
      const cust = authResult.customer;
      const stepToken = signPendingGooglePayload(
        {
          id: cust.id,
          username: cust.username,
          fullName: cust.fullName,
          email: cust.email,
          phone: cust.phone || '',
          streetAddress: cust.streetAddress || '',
          city: cust.city || '',
          state: cust.state || 'Lagos',
          mode: 'signin',
          otpSent: false,
          exp: Date.now() + 10 * 60 * 1000,
        },
        clientSecret
      );

      const stepRes = NextResponse.json({
        success: false,
        stepUpRequired: true,
        email: cust.email,
        message: 'New device detected after recent failed attempts. Please confirm the code sent to your email.',
      });
      stepRes.cookies.set('deendrip_step_up_pending', stepToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecure,
        path: '/',
        maxAge: 600,
      });
      return stepRes;
    }

    // Normal password sign-in: NO OTP sent — immediate persistent session!
    const customer = authResult.customer;
    const sessionDays = rememberMe ? 30 : 2;
    const sessionToken = createSignedCustomerToken(
      {
        id: customer.id,
        email: customer.email,
        username: customer.username,
        fullName: customer.fullName,
        sessionVersion: customer.sessionVersion ?? 1,
      },
      sessionDays
    );

    const trustedToken = createTrustedDeviceToken(
      {
        customerId: customer.id,
        email: customer.email,
        deviceSig,
        sessionVersion: customer.sessionVersion ?? 1,
      },
      90
    );

    const response = NextResponse.json({
      success: true,
      customer: {
        id: customer.id,
        username: customer.username,
        fullName: customer.fullName,
        email: customer.email,
        phone: customer.phone,
        streetAddress: customer.streetAddress,
        city: customer.city,
        state: customer.state,
      },
    });

    response.cookies.set(CUSTOMER_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: sessionDays * 24 * 60 * 60,
    });
    response.cookies.set(TRUSTED_DEVICE_COOKIE, trustedToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 90 * 24 * 60 * 60,
    });

    return response;
  } catch (err: unknown) {
    return safeServerError('customer-login', err, 'Sign in could not be completed. Please try again.');
  }
}
