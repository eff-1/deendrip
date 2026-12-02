import { NextRequest, NextResponse } from 'next/server';
import {
  createCustomer,
  getCustomerByEmail,
  getCustomerByUsername,
} from '@/lib/customer';
import {
  CUSTOMER_SESSION_COOKIE,
  EMAIL_VERIFIED_COOKIE,
  TRUSTED_DEVICE_COOKIE,
  createSignedCustomerToken,
  createTrustedDeviceToken,
  verifySignedEmailProof,
} from '@/lib/auth';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import { cleanPlainText } from '@/lib/sanitize';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  computeDeviceSignature,
  safeServerError,
} from '@/lib/security';
import {
  evaluatePasswordStrength,
  isValidEmailAddress,
  normalizeEmailInput,
  validatePhoneInput,
  validateUsernameInput,
} from '@/lib/validation';
import { sendWelcomeAccountEmail } from '@/lib/email';

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return createCsrfForbiddenResponse();
    }

    // 1. Rate Limiting: 5 registrations per 10 minutes per IP
    const rateCheck = checkRateLimit(req, 'customer-register', 5, 600);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many registration attempts from this connection. Please try again shortly.'
      );
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid registration data.' }, { status: 400 });
    }

    const {
      username,
      fullName,
      email,
      phone,
      streetAddress,
      city,
      state,
      password,
    } = body;

    const cleanEmail = normalizeEmailInput(email);
    if (!isValidEmailAddress(cleanEmail)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }

    // 2. Enforce cryptographic proof of real OTP email verification for 'register'
    const emailProofToken = req.cookies.get(EMAIL_VERIFIED_COOKIE)?.value;
    if (!verifySignedEmailProof(emailProofToken, cleanEmail, 'register')) {
      return NextResponse.json(
        { error: 'Email verification expired or missing. Please verify the 6-digit code sent to your email.' },
        { status: 403 }
      );
    }

    const usernameCheck = validateUsernameInput(String(username || ''));
    if (!usernameCheck.valid) {
      return NextResponse.json({ error: usernameCheck.error }, { status: 400 });
    }

    const cleanName = cleanPlainText(fullName, 100);
    if (cleanName.length < 2) {
      return NextResponse.json({ error: 'Please enter your full name.' }, { status: 400 });
    }

    const phoneCheck = validatePhoneInput(String(phone || ''));
    if (!phoneCheck.valid) {
      return NextResponse.json({ error: phoneCheck.error }, { status: 400 });
    }

    const cleanAddress = cleanPlainText(streetAddress, 300);
    const cleanCity = cleanPlainText(city, 100);
    const cleanState = cleanPlainText(state || 'Lagos', 100);

    if (cleanAddress.length < 3 || cleanCity.length < 2) {
      return NextResponse.json(
        { error: 'Please provide your delivery street address and city / LGA.' },
        { status: 400 }
      );
    }

    const pwCheck = evaluatePasswordStrength(String(password || ''));
    if (!pwCheck.isValid) {
      return NextResponse.json(
        { error: pwCheck.feedback || 'Password does not meet security requirements.' },
        { status: 400 }
      );
    }

    // 3. Enforce duplicate account checks
    const existingEmail = await getCustomerByEmail(cleanEmail);
    if (existingEmail) {
      return NextResponse.json(
        { error: 'Unable to create account with these details. Please sign in if you already registered.' },
        { status: 409 }
      );
    }

    const existingUsername = await getCustomerByUsername(usernameCheck.normalized);
    if (existingUsername) {
      return NextResponse.json(
        { error: 'This username is already taken. Please choose another username.' },
        { status: 409 }
      );
    }

    const deviceSig = computeDeviceSignature(req);
    const customer = await createCustomer({
      username: usernameCheck.normalized,
      fullName: cleanName,
      email: cleanEmail,
      phone: phoneCheck.normalized,
      streetAddress: cleanAddress,
      city: cleanCity,
      state: cleanState,
      password: String(password),
      authProvider: 'password',
      deviceSig,
    });

    sendWelcomeAccountEmail({
      fullName: customer.fullName,
      email: customer.email,
      username: customer.username,
    }).catch(err => console.error('Welcome email dispatch warning:', err));

    const isSecure =
      req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';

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

    response.cookies.delete(EMAIL_VERIFIED_COOKIE);
    response.cookies.set(CUSTOMER_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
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
    return safeServerError('customer-register', err, 'Registration could not be completed. Please try again.');
  }
}
