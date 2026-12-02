import { NextRequest, NextResponse } from 'next/server';
import { verifyOtp } from '@/lib/otp';
import { getCustomerById, recordCustomerTrustedLogin } from '@/lib/customer';
import {
  CUSTOMER_SESSION_COOKIE,
  EMAIL_VERIFIED_COOKIE,
  TRUSTED_DEVICE_COOKIE,
  createSignedCustomerToken,
  createSignedEmailProof,
  createTrustedDeviceToken,
  type OtpPurpose,
} from '@/lib/auth';
import { getGoogleOAuthConfig, verifyPendingGooglePayload } from '@/lib/googleOAuth';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  computeDeviceSignature,
  safeServerError,
} from '@/lib/security';
import { isValidEmailAddress, normalizeEmailInput, validateOtpCodeInput } from '@/lib/validation';

const ALLOWED_PURPOSES = new Set<OtpPurpose>(['register', 'google_login', 'step_up']);

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return createCsrfForbiddenResponse();
    }

    // Rate limit: max 10 OTP verification attempts per 5 minutes per IP
    const rateCheck = checkRateLimit(req, 'customer-verify-otp', 10, 300);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(rateCheck, 'Too many attempts. Please wait a few minutes.');
    }

    const body = await req.json().catch(() => null);
    if (!body || !body.email || !body.code) {
      return NextResponse.json({ error: 'Incorrect or expired code' }, { status: 400 });
    }

    const cleanEmail = normalizeEmailInput(body.email);
    const cleanCode = String(body.code).trim();
    if (!isValidEmailAddress(cleanEmail) || !validateOtpCodeInput(cleanCode)) {
      return NextResponse.json({ error: 'Incorrect or expired code' }, { status: 400 });
    }

    const rawPurpose = String(body.purpose || 'register') as OtpPurpose;
    const purpose: OtpPurpose = ALLOWED_PURPOSES.has(rawPurpose) ? rawPurpose : 'register';

    const result = await verifyOtp(cleanEmail, cleanCode, purpose);
    if (!result.success) {
      return NextResponse.json({ error: 'Incorrect or expired code' }, { status: 400 });
    }

    const isSecure =
      req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
    const deviceSig = computeDeviceSignature(req);
    const { clientSecret } = getGoogleOAuthConfig(req);

    // Promote Google OAuth or Step-Up Login directly into a persistent 30-day session + trusted device
    if (purpose === 'google_login' || purpose === 'step_up') {
      const cookieName =
        purpose === 'google_login' ? 'deendrip_google_pending' : 'deendrip_step_up_pending';
      const pendingToken = req.cookies.get(cookieName)?.value;
      const pending = verifyPendingGooglePayload(pendingToken, clientSecret);

      if (!pending || pending.email.toLowerCase() !== cleanEmail) {
        return NextResponse.json(
          { error: 'Verification session expired. Please sign in again.' },
          { status: 403 }
        );
      }

      await recordCustomerTrustedLogin(pending.id, deviceSig);
      const freshCustomer = await getCustomerById(pending.id);
      const sessionVersion = freshCustomer?.sessionVersion ?? 1;

      const customerPayload = freshCustomer
        ? {
            id: freshCustomer.id,
            username: freshCustomer.username,
            fullName: freshCustomer.fullName,
            email: freshCustomer.email,
            phone: freshCustomer.phone,
            streetAddress: freshCustomer.streetAddress,
            city: freshCustomer.city,
            state: freshCustomer.state,
          }
        : {
            id: pending.id,
            username: pending.username,
            fullName: pending.fullName,
            email: pending.email,
            phone: pending.phone,
            streetAddress: pending.streetAddress,
            city: pending.city,
            state: pending.state,
          };

      const sessionToken = createSignedCustomerToken(
        {
          id: customerPayload.id,
          email: customerPayload.email,
          username: customerPayload.username,
          fullName: customerPayload.fullName,
          sessionVersion,
        },
        30
      );

      const trustedToken = createTrustedDeviceToken(
        {
          customerId: customerPayload.id,
          email: customerPayload.email,
          deviceSig,
          sessionVersion,
        },
        90
      );

      const response = NextResponse.json({
        success: true,
        customer: customerPayload,
      });

      response.cookies.delete(cookieName);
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
    }

    // Registration purpose: issue short-lived signed proof for POST /api/customer/register
    const response = NextResponse.json({ success: true });
    response.cookies.set(EMAIL_VERIFIED_COOKIE, createSignedEmailProof(cleanEmail, 'register', 15), {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 15 * 60,
    });

    return response;
  } catch (err: unknown) {
    return safeServerError('verify-otp', err, 'Incorrect or expired code');
  }
}
