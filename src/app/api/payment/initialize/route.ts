import { NextRequest, NextResponse } from 'next/server';
import {
  getOrderByReferenceAsync,
  getLatestPaymentAttempt,
  recordPaymentAttempt,
} from '@/lib/db';
import {
  authorizeOrderRequest,
  generatePaymentAttemptReference,
  getPaystackConfig,
  verifyAndReconcileOrderPayment,
} from '@/lib/payment';
import { createOrderAccessToken } from '@/lib/auth';
import { sanitizeIdentifier } from '@/lib/sanitize';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  safeServerError,
} from '@/lib/security';

export async function POST(request: NextRequest) {
  try {
    if (!verifyCsrfOrigin(request)) {
      return createCsrfForbiddenResponse();
    }

    const rateCheck = checkRateLimit(request, 'payment-init', 15, 300);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many payment initialization attempts. Please wait a moment.'
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid payment request.' }, { status: 400 });
    }

    const orderReference = sanitizeIdentifier(body.orderReference, 32);
    if (!orderReference) {
      return NextResponse.json({ error: 'Order reference is required.' }, { status: 400 });
    }

    const order = await getOrderByReferenceAsync(orderReference);
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const accessCheck = authorizeOrderRequest(
      request,
      order,
      body.accessToken ? String(body.accessToken) : null
    );
    if (!accessCheck.authorized) {
      return NextResponse.json(
        { error: accessCheck.reason || 'Unauthorized order access.' },
        { status: 403 }
      );
    }

    if (order.paymentStatus === 'paid') {
      return NextResponse.json(
        {
          error: 'This order has already been paid.',
          alreadyPaid: true,
          orderReference: order.orderReference,
        },
        { status: 409 }
      );
    }

    if (order.paymentStatus === 'cancelled' || order.paymentStatus === 'expired') {
      return NextResponse.json(
        {
          error: `This order is ${order.paymentStatus} and can no longer be paid. Please place a fresh order.`,
          orderClosed: true,
        },
        { status: 400 }
      );
    }

    const { secretKey: paystackSecret, publicKey: paystackPublic } = getPaystackConfig();
    if (!paystackSecret) {
      console.error('[payment-init] Missing PAYSTACK_SECRET_KEY on server');
      return NextResponse.json(
        {
          error:
            'Online payment is temporarily unavailable. Your order has been saved — please try again shortly.',
          configured: false,
        },
        { status: 503 }
      );
    }

    // Reconcile any previous unresolved attempt BEFORE initiating a new transaction
    // so we NEVER charge twice if a bank transfer is already paid or actively processing!
    const latestAttempt = getLatestPaymentAttempt(order.orderReference);
    if (latestAttempt) {
      const reconciled = await verifyAndReconcileOrderPayment({
        order,
        paymentReference: latestAttempt.attemptReference,
        actor: 'verify_api',
      });

      if (reconciled.status === 'paid') {
        return NextResponse.json(
          {
            error: 'Payment was already received for this order.',
            alreadyPaid: true,
            orderReference: order.orderReference,
          },
          { status: 409 }
        );
      }

      if (reconciled.status === 'processing') {
        return NextResponse.json({
          success: true,
          alreadyProcessing: true,
          reference: latestAttempt.attemptReference,
          authorizationUrl: latestAttempt.authorizationUrl,
          accessCode: latestAttempt.accessCode,
          message: reconciled.message,
        });
      }

      // Reuse fresh initialized session (< 20 minutes old) when user merely closed & reopened the window
      const ageMs = Date.now() - new Date(latestAttempt.createdAt).getTime();
      if (
        !body.forceNewAttempt &&
        latestAttempt.status === 'initialized' &&
        latestAttempt.amountKobo === order.totalKobo &&
        latestAttempt.authorizationUrl &&
        ageMs >= 0 &&
        ageMs < 20 * 60 * 1000
      ) {
        return NextResponse.json({
          success: true,
          reusedAttempt: true,
          authorizationUrl: latestAttempt.authorizationUrl,
          accessCode: latestAttempt.accessCode,
          reference: latestAttempt.attemptReference,
          amountKobo: order.totalKobo,
          currency: 'NGN',
          publicKey: paystackPublic || null,
        });
      }
    }

    const reqOrigin =
      process.env.NEXT_PUBLIC_SITE_URL ||
      `${request.nextUrl.protocol}//${request.headers.get('host') || 'localhost:3000'}`;
    const orderToken = createOrderAccessToken(order.orderReference, order.customerEmail);
    const callbackUrl = `${reqOrigin.replace(/\/$/, '')}/order/${encodeURIComponent(
      order.orderReference
    )}?token=${encodeURIComponent(orderToken)}`;

    const attemptReference = generatePaymentAttemptReference(order.orderReference);

    const paystackPayload: Record<string, unknown> = {
      email: order.customerEmail,
      amount: order.totalKobo,
      currency: 'NGN',
      reference: attemptReference,
      callback_url: callbackUrl,
      metadata: {
        orderReference: order.orderReference,
        orderId: order.id,
        attemptReference,
        custom_fields: [
          {
            display_name: 'Order Reference',
            variable_name: 'order_reference',
            value: order.orderReference,
          },
          {
            display_name: 'Customer Name',
            variable_name: 'customer_name',
            value: order.customerName,
          },
          {
            display_name: 'Phone Number',
            variable_name: 'phone_number',
            value: order.customerPhone,
          },
          {
            display_name: 'Delivery City & State',
            variable_name: 'delivery_location',
            value: `${order.deliveryCity}, ${order.deliveryState}`,
          },
        ],
      },
    };

    const paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystackSecret}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(paystackPayload),
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    });

    const paystackData = await paystackRes.json().catch(() => null);
    if (!paystackRes.ok || !paystackData?.status || !paystackData?.data?.authorization_url) {
      return NextResponse.json(
        {
          error:
            paystackData?.message ||
            'Unable to initialize Paystack checkout right now. Your order is saved — please retry in a moment.',
        },
        { status: paystackRes.status >= 500 ? 503 : 400 }
      );
    }

    const authorizationUrl = String(paystackData.data.authorization_url);
    const accessCode = String(paystackData.data.access_code || '');
    const returnedRef = String(paystackData.data.reference || attemptReference);

    recordPaymentAttempt({
      orderId: order.id,
      orderReference: order.orderReference,
      attemptReference: returnedRef,
      accessCode,
      authorizationUrl,
      amountKobo: order.totalKobo,
      currency: 'NGN',
      status: 'initialized',
      channel: body.preferredChannel ? String(body.preferredChannel).slice(0, 32) : null,
    });

    return NextResponse.json({
      success: true,
      authorizationUrl,
      accessCode,
      reference: returnedRef,
      amountKobo: order.totalKobo,
      currency: 'NGN',
      publicKey: process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || null,
    });
  } catch (error: unknown) {
    return safeServerError(
      'payment-init',
      error,
      'Could not connect to payment gateway. Your order is safe — please retry.'
    );
  }
}
