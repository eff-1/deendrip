import { NextRequest, NextResponse } from 'next/server';
import { getOrderByReferenceAsync, getOrdersByCustomerEmailAsync } from '@/lib/db';
import { authorizeOrderRequest } from '@/lib/payment';
import { CUSTOMER_SESSION_COOKIE, verifySignedCustomerToken } from '@/lib/auth';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import { sanitizeEmail, sanitizeIdentifier } from '@/lib/sanitize';
import { safeServerError } from '@/lib/security';
import type { Order } from '@/lib/types';

function maskOrderForVerifiedGuestLookup(order: Order): Order {
  const phone = order.customerPhone || '';
  const maskedPhone =
    phone.length > 4 ? `${'*'.repeat(Math.max(4, phone.length - 4))}${phone.slice(-4)}` : '****';

  const parts = (order.customerName || 'Customer').trim().split(/\s+/);
  const maskedName =
    parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];

  return {
    ...order,
    customerName: maskedName,
    customerPhone: maskedPhone,
    deliveryAddress: `Protected street address • ${order.deliveryCity}`,
    deliveryLandmark: null,
    internalNotes: null,
  };
}

export async function POST(req: NextRequest) {
  try {
    const rateCheck = checkRateLimit(req, 'orders-track', 15, 300);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many order lookup attempts. Please wait a moment.'
      );
    }

    const body = await req.json().catch(() => null);
    const rawQuery = String(body?.query || '').trim();
    const rawEmailVerify = String(body?.email || '').trim();
    const accessToken = body?.accessToken ? String(body.accessToken) : null;

    if (!rawQuery) {
      return NextResponse.json(
        { error: 'Please enter your Order Reference (e.g. DD-XXXXX).' },
        { status: 400 }
      );
    }

    const signedInCustomer = verifySignedCustomerToken(
      req.cookies.get(CUSTOMER_SESSION_COOKIE)?.value
    );

    // Case 1: Lookup by Email Address — ONLY allowed for the signed-in owner of that exact email!
    if (rawQuery.includes('@')) {
      const targetEmail = sanitizeEmail(rawQuery);
      if (!targetEmail) {
        return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
      }

      if (!signedInCustomer) {
        return NextResponse.json(
          {
            error:
              'Please sign in to view all orders for an email address, or search using your specific Order Reference + checkout email.',
            requiresSignInOrRef: true,
          },
          { status: 401 }
        );
      }

      if (signedInCustomer.email.toLowerCase() !== targetEmail.toLowerCase()) {
        return NextResponse.json(
          { error: 'You can only view orders belonging to your signed-in account.' },
          { status: 403 }
        );
      }

      const myOrders = await getOrdersByCustomerEmailAsync(signedInCustomer.email);
      return NextResponse.json({
        orders: myOrders.map(o => ({ ...o, internalNotes: null })),
      });
    }

    // Case 2: Lookup by Order Reference
    const cleanRef = sanitizeIdentifier(rawQuery.toUpperCase(), 32);
    if (!cleanRef) {
      return NextResponse.json({ error: 'Invalid order reference format.' }, { status: 400 });
    }

    const singleOrder = await getOrderByReferenceAsync(cleanRef);
    if (!singleOrder) {
      return NextResponse.json({
        orders: [],
        message: 'No order found matching those details.',
      });
    }

    // Check full cryptographic authorization first (logged-in owner, recent-order cookie, or access token)
    const fullAuth = authorizeOrderRequest(req, singleOrder, accessToken);
    if (fullAuth.authorized) {
      return NextResponse.json({
        orders: [{ ...singleOrder, internalNotes: null }],
      });
    }

    // If a DIFFERENT customer is signed in and doesn't own this order -> strict 403 IDOR block!
    if (
      signedInCustomer &&
      signedInCustomer.email.toLowerCase() !== singleOrder.customerEmail.trim().toLowerCase() &&
      !rawEmailVerify
    ) {
      return NextResponse.json(
        { error: 'You are not authorized to view another customer’s order.' },
        { status: 403 }
      );
    }

    // Guest tracking verification: require matching checkout email before returning masked status
    if (!rawEmailVerify) {
      return NextResponse.json(
        {
          error:
            'For your privacy, please also enter the email address used for this order (or sign in to your account).',
          requiresVerificationEmail: true,
        },
        { status: 401 }
      );
    }

    const verifyMail = sanitizeEmail(rawEmailVerify);
    if (!verifyMail || verifyMail.toLowerCase() !== singleOrder.customerEmail.trim().toLowerCase()) {
      return NextResponse.json({
        orders: [],
        message: 'No order found matching those details.',
      });
    }

    return NextResponse.json({
      orders: [maskOrderForVerifiedGuestLookup(singleOrder)],
    });
  } catch (err: unknown) {
    return safeServerError('orders-track', err, 'Failed to look up orders.');
  }
}
