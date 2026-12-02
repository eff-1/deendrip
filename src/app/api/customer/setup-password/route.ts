import { NextRequest, NextResponse } from 'next/server';
import {
  CUSTOMER_SESSION_COOKIE,
  createSignedCustomerToken,
  verifySignedCustomerToken,
} from '@/lib/auth';
import { getCustomerById, updateCustomerPasswordAndRevokeSessions } from '@/lib/customer';
import { sendPasswordChangedNoticeEmail } from '@/lib/email';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import {
  createCsrfForbiddenResponse,
  safeServerError,
  verifyCsrfOrigin,
} from '@/lib/security';
import { evaluatePasswordStrength } from '@/lib/validation';

/**
 * Allows an authenticated customer whose account was created via Google (without a local password)
 * to add a password to their existing account so they can sign in with either Google or email + password.
 * Never creates a duplicate account.
 */
export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return createCsrfForbiddenResponse();
    }

    const rateCheck = checkRateLimit(req, 'customer-setup-pw', 6, 600);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many password setup attempts. Please wait a few minutes.'
      );
    }

    const token = req.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
    const session = verifySignedCustomerToken(token);
    if (!session) {
      return NextResponse.json(
        { error: 'Please sign in first to set up your password.' },
        { status: 401 }
      );
    }

    const customer = await getCustomerById(session.id);
    if (!customer || (customer.sessionVersion ?? 1) !== session.sessionVersion) {
      return NextResponse.json(
        { error: 'Session expired. Please sign in again.' },
        { status: 401 }
      );
    }

    if (customer.authProvider !== 'google') {
      return NextResponse.json(
        { error: 'Your account already has a password configured. Use Forgot Password or Password Reset if you need to change it.' },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const newPassword = String(body?.newPassword || '');
    const confirmPassword = String(body?.confirmPassword ?? newPassword);

    if (!newPassword) {
      return NextResponse.json({ error: 'Please enter a new password.' }, { status: 400 });
    }
    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: 'Passwords do not match.' }, { status: 400 });
    }

    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.isValid) {
      return NextResponse.json(
        { error: strength.feedback || 'Please choose a stronger password.' },
        { status: 400 }
      );
    }

    const updated = await updateCustomerPasswordAndRevokeSessions(customer.id, newPassword);
    if (!updated.success) {
      return NextResponse.json(
        { error: 'Could not configure your password right now.' },
        { status: 500 }
      );
    }

    // Re-issue current session cookie seamlessly with the bumped sessionVersion so the user stays signed in on this browser
    const refreshedToken = createSignedCustomerToken({
      id: customer.id,
      email: customer.email,
      username: customer.username,
      fullName: customer.fullName,
      sessionVersion: updated.newSessionVersion,
    });

    sendPasswordChangedNoticeEmail({
      email: customer.email,
      fullName: customer.fullName,
    }).catch((err) => {
      console.warn('Could not send password setup confirmation email:', err);
    });

    const res = NextResponse.json(
      {
        success: true,
        message: 'Password configured. You can now sign in with Google or email & password.',
        authProvider: 'both',
        hasLocalPassword: true,
      },
      { headers: { 'Cache-Control': 'no-store, private' } }
    );

    res.cookies.set(CUSTOMER_SESSION_COOKIE, refreshedToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60,
      path: '/',
    });

    return res;
  } catch (error) {
    return safeServerError('Setup password error:', error, 'Could not configure password.');
  }
}
