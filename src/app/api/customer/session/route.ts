import { NextRequest, NextResponse } from 'next/server';
import { getCustomerById, revokeCustomerSessions } from '@/lib/customer';
import {
  CUSTOMER_SESSION_COOKIE,
  EMAIL_VERIFIED_COOKIE,
  TRUSTED_DEVICE_COOKIE,
  verifySignedCustomerToken,
} from '@/lib/auth';
import { verifyCsrfOrigin, createCsrfForbiddenResponse } from '@/lib/security';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

export async function GET(req: NextRequest) {
  const token = req.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
  const session = verifySignedCustomerToken(token);

  if (!session) {
    return NextResponse.json(
      { authenticated: false, customer: null },
      { headers: NO_STORE_HEADERS }
    );
  }

  try {
    const customer = await getCustomerById(session.id);
    // Revoke session immediately if customer was deleted, signed out, or password was reset
    if (!customer || (customer.sessionVersion ?? 1) !== session.sessionVersion) {
      const res = NextResponse.json(
        { authenticated: false, customer: null },
        { headers: NO_STORE_HEADERS }
      );
      res.cookies.delete(CUSTOMER_SESSION_COOKIE);
      return res;
    }

    return NextResponse.json(
      {
        authenticated: true,
        customer: {
          id: customer.id,
          username: customer.username,
          fullName: customer.fullName,
          email: customer.email,
          phone: customer.phone,
          streetAddress: customer.streetAddress,
          city: customer.city,
          state: customer.state,
          authProvider: customer.authProvider || 'password',
          hasLocalPassword: customer.hasLocalPassword !== false,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { authenticated: false, customer: null },
      { headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return createCsrfForbiddenResponse();
  }

  const token = req.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
  const session = verifySignedCustomerToken(token);

  // Server-side revocation: bump session_version so copied cookies or open tabs immediately become invalid
  if (session?.id) {
    try {
      await revokeCustomerSessions(session.id);
    } catch (err) {
      console.warn('Could not bump customer session_version on logout:', err);
    }
  }

  const res = NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  res.cookies.delete(CUSTOMER_SESSION_COOKIE);
  res.cookies.delete(EMAIL_VERIFIED_COOKIE);
  res.cookies.delete(TRUSTED_DEVICE_COOKIE);
  res.cookies.delete('deendrip_google_pending');
  res.cookies.delete('deendrip_step_up_pending');
  return res;
}
