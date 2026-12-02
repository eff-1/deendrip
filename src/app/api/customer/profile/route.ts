import { NextRequest, NextResponse } from 'next/server';
import { getCustomerById, updateCustomerAddress } from '@/lib/customer';
import { CUSTOMER_SESSION_COOKIE, verifySignedCustomerToken } from '@/lib/auth';
import { cleanPlainText } from '@/lib/sanitize';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  safeServerError,
} from '@/lib/security';
import { validatePhoneInput } from '@/lib/validation';
import { sendWelcomeAccountEmail } from '@/lib/email';

export async function PATCH(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return createCsrfForbiddenResponse();
    }

    const sessionToken = req.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
    const session = verifySignedCustomerToken(sessionToken);

    if (!session) {
      return NextResponse.json(
        { error: 'Session expired. Please sign in again.' },
        { status: 401 }
      );
    }

    const customer = await getCustomerById(session.id);
    if (!customer || (customer.sessionVersion ?? 1) !== session.sessionVersion) {
      const res = NextResponse.json(
        { error: 'Session is no longer valid. Please sign in again.' },
        { status: 401 }
      );
      res.cookies.delete(CUSTOMER_SESSION_COOKIE);
      return res;
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid profile data.' }, { status: 400 });
    }

    const streetAddress = cleanPlainText(body.streetAddress || '', 250);
    const city = cleanPlainText(body.city || '', 120);
    const state = cleanPlainText(body.state || 'Lagos', 80);

    let normalizedPhone: string | undefined;
    if (body.phone) {
      const phoneCheck = validatePhoneInput(String(body.phone));
      if (!phoneCheck.valid) {
        return NextResponse.json({ error: phoneCheck.error }, { status: 400 });
      }
      normalizedPhone = phoneCheck.normalized;
    }

    if (streetAddress.length < 3 || city.length < 2) {
      return NextResponse.json(
        { error: 'Please provide both your street address and city / LGA.' },
        { status: 400 }
      );
    }

    const wasOnboardingIncomplete =
      !customer.phone || !customer.streetAddress || !customer.city;

    await updateCustomerAddress(customer.id, {
      streetAddress,
      city,
      state,
      phone: normalizedPhone,
    });

    const updated = await getCustomerById(customer.id);

    // Send idempotent Welcome Email right after full onboarding completes for the first time
    if (
      wasOnboardingIncomplete &&
      updated &&
      updated.phone &&
      updated.streetAddress &&
      updated.city
    ) {
      sendWelcomeAccountEmail({
        fullName: updated.fullName,
        email: updated.email,
        username: updated.username,
      }).catch(err => console.error('Welcome email dispatch warning:', err));
    }

    return NextResponse.json({
      success: true,
      customer: updated
        ? {
            id: updated.id,
            username: updated.username,
            fullName: updated.fullName,
            email: updated.email,
            phone: updated.phone,
            streetAddress: updated.streetAddress,
            city: updated.city,
            state: updated.state,
          }
        : null,
    });
  } catch (err: unknown) {
    return safeServerError('customer-profile', err, 'Failed to update profile.');
  }
}
