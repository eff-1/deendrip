import { NextRequest, NextResponse } from 'next/server';
import { completePasswordReset } from '@/lib/passwordReset';
import {
  CUSTOMER_SESSION_COOKIE,
  EMAIL_VERIFIED_COOKIE,
  TRUSTED_DEVICE_COOKIE,
} from '@/lib/auth';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  safeServerError,
} from '@/lib/security';
import {
  evaluatePasswordStrength,
  isValidEmailAddress,
  normalizeEmailInput,
} from '@/lib/validation';

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return createCsrfForbiddenResponse();
    }

    // Rate limit: max 8 reset attempts per 10 minutes per IP
    const rateCheck = checkRateLimit(req, 'customer-reset-pw', 8, 600);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many reset attempts. Please wait a few minutes before trying again.'
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || !body.email || !body.newPassword) {
      return NextResponse.json(
        { error: 'Email, verification token/code, and new password are required.' },
        { status: 400 }
      );
    }

    const cleanEmail = normalizeEmailInput(body.email);
    if (!isValidEmailAddress(cleanEmail)) {
      return NextResponse.json({ error: 'Please provide a valid email address.' }, { status: 400 });
    }

    const newPassword = String(body.newPassword);
    const confirmPassword = body.confirmPassword !== undefined ? String(body.confirmPassword) : newPassword;

    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: 'Passwords do not match.' }, { status: 400 });
    }

    const pwCheck = evaluatePasswordStrength(newPassword);
    if (!pwCheck.isValid) {
      return NextResponse.json(
        { error: pwCheck.feedback || 'Please choose a stronger password.' },
        { status: 400 }
      );
    }

    const result = await completePasswordReset({
      email: cleanEmail,
      token: body.token ? String(body.token) : undefined,
      code: body.code ? String(body.code) : undefined,
      newPassword,
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    // Clear any prior session/device cookies so user logs in cleanly with their new password
    const response = NextResponse.json({
      success: true,
      message: 'Your password has been updated. You can now sign in with your new password.',
    });
    response.cookies.delete(CUSTOMER_SESSION_COOKIE);
    response.cookies.delete(EMAIL_VERIFIED_COOKIE);
    response.cookies.delete(TRUSTED_DEVICE_COOKIE);

    return response;
  } catch (err: unknown) {
    return safeServerError('reset-password', err, 'Password reset could not be completed.');
  }
}
