import { NextRequest, NextResponse } from 'next/server';
import { generateAndSendOtp } from '@/lib/otp';
import { getCustomerByEmail, getCustomerByUsername } from '@/lib/customer';
import type { OtpPurpose } from '@/lib/auth';
import { getGoogleOAuthConfig, verifyPendingGooglePayload } from '@/lib/googleOAuth';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  safeServerError,
} from '@/lib/security';
import {
  isValidEmailAddress,
  normalizeEmailInput,
  validateUsernameInput,
  evaluatePasswordStrength,
} from '@/lib/validation';

const ALLOWED_PURPOSES = new Set<OtpPurpose>(['register', 'google_login', 'step_up']);

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return createCsrfForbiddenResponse();
    }

    const body = await req.json().catch(() => null);
    if (!body || !body.email) {
      return NextResponse.json({ error: 'A valid email address is required.' }, { status: 400 });
    }

    const cleanEmail = normalizeEmailInput(body.email);
    if (!isValidEmailAddress(cleanEmail)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }

    const rawPurpose = String(body.purpose || 'register') as OtpPurpose;
    const purpose: OtpPurpose = ALLOWED_PURPOSES.has(rawPurpose) ? rawPurpose : 'register';
    const isCheckOnly = Boolean(body.checkOnly);

    // Rate limit actual email dispatches: max 5 per 5 minutes per IP
    const rateCheck = checkRateLimit(
      req,
      isCheckOnly ? 'customer-precheck' : 'customer-send-otp',
      isCheckOnly ? 15 : 5,
      300
    );
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many verification requests. Please wait a few minutes before trying again.'
      );
    }

    // For Google or Step-Up OTPs, require matching server-signed pending cookie so outsiders cannot spam arbitrary emails
    if (purpose === 'google_login') {
      const { clientSecret } = getGoogleOAuthConfig(req);
      const pendingToken = req.cookies.get('deendrip_google_pending')?.value;
      const pending = verifyPendingGooglePayload(pendingToken, clientSecret);
      if (!pending || pending.email.toLowerCase() !== cleanEmail) {
        return NextResponse.json(
          { error: 'Google verification session expired. Please sign in with Google again.' },
          { status: 403 }
        );
      }
    } else if (purpose === 'step_up') {
      const { clientSecret } = getGoogleOAuthConfig(req);
      const stepToken = req.cookies.get('deendrip_step_up_pending')?.value;
      const pending = verifyPendingGooglePayload(stepToken, clientSecret);
      if (!pending || pending.email.toLowerCase() !== cleanEmail) {
        return NextResponse.json(
          { error: 'Verification session expired. Please sign in again.' },
          { status: 403 }
        );
      }
    } else if (purpose === 'register') {
      if (body.username) {
        const userCheck = validateUsernameInput(String(body.username));
        if (!userCheck.valid) {
          return NextResponse.json({ error: userCheck.error }, { status: 400 });
        }
        const existingUsername = await getCustomerByUsername(userCheck.normalized);
        if (existingUsername) {
          return NextResponse.json(
            { error: 'This username is unavailable. Please choose another username.' },
            { status: 409 }
          );
        }
      }

      if (body.password) {
        const pwCheck = evaluatePasswordStrength(String(body.password));
        if (!pwCheck.isValid) {
          return NextResponse.json(
            { error: pwCheck.feedback || 'Please choose a stronger password.' },
            { status: 400 }
          );
        }
      }

      const existingEmail = await getCustomerByEmail(cleanEmail);
      if (existingEmail) {
        return NextResponse.json(
          { error: 'Unable to register with this email. If you already have an account, please sign in or reset your password.' },
          { status: 409 }
        );
      }
    }

    if (isCheckOnly) {
      return NextResponse.json({ success: true, available: true });
    }

    const result = await generateAndSendOtp(cleanEmail, purpose);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error || 'Could not dispatch verification email.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      throttled: Boolean(result.throttled),
      cooldownSeconds: result.cooldownSeconds ?? 60,
      message: 'Verification code sent to your email.',
    });
  } catch (err: unknown) {
    return safeServerError('send-otp', err, 'Could not process verification request.');
  }
}
