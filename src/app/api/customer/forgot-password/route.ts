import { NextRequest, NextResponse } from 'next/server';
import { requestPasswordReset } from '@/lib/passwordReset';
import { getGoogleOAuthConfig } from '@/lib/googleOAuth';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  safeServerError,
} from '@/lib/security';
import { isValidEmailAddress, normalizeEmailInput } from '@/lib/validation';

const NEUTRAL_MESSAGE =
  'Password reset instructions have been sent to your email.';

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return createCsrfForbiddenResponse();
    }

    // Strict rate limiting: max 4 reset requests per 10 minutes per IP
    const rateCheck = checkRateLimit(req, 'customer-forgot-pw', 4, 600);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many password reset requests. Please wait a few minutes before trying again.'
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || !body.email) {
      return NextResponse.json({ error: 'Please enter your email address.' }, { status: 400 });
    }

    const cleanEmail = normalizeEmailInput(body.email);
    if (!isValidEmailAddress(cleanEmail)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }

    const { siteUrl } = getGoogleOAuthConfig(req);
    await requestPasswordReset(cleanEmail, siteUrl);

    // Always return identical neutral response regardless of whether account exists
    return NextResponse.json({
      success: true,
      message: NEUTRAL_MESSAGE,
    });
  } catch (err: unknown) {
    return safeServerError('forgot-password', err, 'Could not process password reset request.');
  }
}
