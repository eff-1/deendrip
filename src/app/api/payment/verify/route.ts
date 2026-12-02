import { NextRequest, NextResponse } from 'next/server';
import { getOrderByReferenceAsync } from '@/lib/db';
import { authorizeOrderRequest, verifyAndReconcileOrderPayment } from '@/lib/payment';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import { sanitizeIdentifier, cleanPlainText } from '@/lib/sanitize';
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

    const rateCheck = checkRateLimit(request, 'payment-verify', 25, 300);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many payment verification requests. Please wait a moment.'
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid verification payload.' }, { status: 400 });
    }

    const orderReference = sanitizeIdentifier(body.orderReference, 32);
    const paymentReference = body.paymentReference
      ? cleanPlainText(String(body.paymentReference), 100)
      : null;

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
      return NextResponse.json({
        success: true,
        status: 'paid',
        alreadyPaid: true,
        order,
      });
    }

    const result = await verifyAndReconcileOrderPayment({
      order,
      paymentReference,
      actor: 'verify_api',
    });

    if (result.status === 'paid') {
      return NextResponse.json({
        success: true,
        status: 'paid',
        newlyPaid: result.newlyPaid,
        order: result.order,
        message: result.message,
      });
    }

    if (result.status === 'processing' || result.status === 'pending' || result.status === 'abandoned') {
      return NextResponse.json(
        {
          success: false,
          status: result.status,
          paymentStatus: result.order.paymentStatus,
          paymentReference: result.paymentReference || null,
          message: result.message,
        },
        { status: 202 }
      );
    }

    if (result.status === 'provider_unavailable' || result.status === 'unconfigured') {
      return NextResponse.json(
        {
          success: false,
          status: result.status,
          error: result.message,
        },
        { status: 503 }
      );
    }

    // 'failed' | 'amount_mismatch' | 'currency_mismatch' | 'invalid_reference'
    return NextResponse.json(
      {
        success: false,
        status: result.status,
        error: result.message,
      },
      { status: 400 }
    );
  } catch (error: unknown) {
    return safeServerError(
      'payment-verify',
      error,
      'Payment verification encountered a server error. Your order is safe — please check status again.'
    );
  }
}
