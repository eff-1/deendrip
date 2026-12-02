import { NextRequest, NextResponse } from 'next/server';
import {
  getOrderByReferenceAsync,
  getLatestPaymentAttempt,
  cancelUnpaidOrderAndRestoreStock,
  expireStalePendingOrders,
} from '@/lib/db';
import { authorizeOrderRequest, getPaystackConfig, verifyAndReconcileOrderPayment } from '@/lib/payment';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import { sanitizeIdentifier } from '@/lib/sanitize';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  safeServerError,
} from '@/lib/security';

export async function GET(request: NextRequest) {
  try {
    const rateCheck = checkRateLimit(request, 'payment-status-poll', 45, 300);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Checking status too rapidly. Please wait a few seconds.'
      );
    }

    expireStalePendingOrders();

    const orderReference = sanitizeIdentifier(
      request.nextUrl.searchParams.get('orderReference') || '',
      32
    );
    const token = request.nextUrl.searchParams.get('token') || null;
    const reconcile = request.nextUrl.searchParams.get('reconcile') !== '0';

    if (!orderReference) {
      return NextResponse.json({ error: 'Order reference is required.' }, { status: 400 });
    }

    const order = await getOrderByReferenceAsync(orderReference);
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const authCheck = authorizeOrderRequest(request, order, token);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.reason || 'Unauthorized access to order.' },
        { status: 403 }
      );
    }

    const latestAttempt = getLatestPaymentAttempt(order.orderReference);

    // Terminal states need no external Paystack call
    if (['paid', 'cancelled', 'expired', 'refunded'].includes(order.paymentStatus)) {
      return NextResponse.json({
        status: order.paymentStatus,
        paymentStatus: order.paymentStatus,
        orderStatus: order.orderStatus || order.paymentStatus,
        fulfillmentStatus: order.fulfillmentStatus,
        orderReference: order.orderReference,
        totalKobo: order.totalKobo,
        paidAt: order.paidAt || null,
        paymentReference: order.paymentReference || null,
        paymentChannel: order.paymentChannel || null,
        terminal: true,
        message:
          order.paymentStatus === 'paid'
            ? 'Payment confirmed.'
            : `Order is ${order.paymentStatus}.`,
      });
    }

    // Reconcile against Paystack if an attempt exists and caller requested live check
    if (reconcile && latestAttempt) {
      const result = await verifyAndReconcileOrderPayment({
        order,
        paymentReference: latestAttempt.attemptReference,
        actor: 'status_poll',
      });

      const updated = result.order;
      const isTerminal = ['paid', 'cancelled', 'expired', 'refunded'].includes(
        updated.paymentStatus
      );

      return NextResponse.json({
        status: result.status,
        paymentStatus: updated.paymentStatus,
        orderStatus: updated.orderStatus || updated.paymentStatus,
        fulfillmentStatus: updated.fulfillmentStatus,
        orderReference: updated.orderReference,
        totalKobo: updated.totalKobo,
        paidAt: updated.paidAt || null,
        paymentReference: updated.paymentReference || latestAttempt.attemptReference,
        paymentChannel: updated.paymentChannel || result.channel || null,
        authorizationUrl: latestAttempt.authorizationUrl,
        accessCode: latestAttempt.accessCode,
        terminal: isTerminal,
        canRetry:
          result.status === 'failed' ||
          result.status === 'abandoned' ||
          updated.paymentStatus === 'failed',
        message: result.message,
      });
    }

    return NextResponse.json({
      status: order.paymentStatus,
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus || 'pending_payment',
      fulfillmentStatus: order.fulfillmentStatus,
      orderReference: order.orderReference,
      totalKobo: order.totalKobo,
      paymentReference: latestAttempt?.attemptReference || order.paymentReference || null,
      authorizationUrl: latestAttempt?.authorizationUrl || null,
      accessCode: latestAttempt?.accessCode || null,
      terminal: false,
      canRetry: true,
      message: 'Awaiting payment completion.',
    });
  } catch (error: unknown) {
    return safeServerError('payment-status-get', error, 'Could not check payment status.');
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!verifyCsrfOrigin(request)) {
      return createCsrfForbiddenResponse();
    }

    const body = await request.json().catch(() => null);
    const orderReference = sanitizeIdentifier(body?.orderReference || '', 32);
    const token = body?.accessToken ? String(body.accessToken) : null;

    if (!orderReference) {
      return NextResponse.json({ error: 'Order reference is required.' }, { status: 400 });
    }

    const order = await getOrderByReferenceAsync(orderReference);
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const authCheck = authorizeOrderRequest(request, order, token);
    if (!authCheck.authorized) {
      return NextResponse.json({ error: 'Unauthorized order action.' }, { status: 403 });
    }

    // Reconcile first so we never accidentally cancel a just-paid or processing transfer
    const latestAttempt = getLatestPaymentAttempt(order.orderReference);
    if (latestAttempt && getPaystackConfig().secretKey) {
      const check = await verifyAndReconcileOrderPayment({
        order,
        paymentReference: latestAttempt.attemptReference,
        actor: 'status_poll',
      });
      if (check.status === 'paid') {
        return NextResponse.json(
          { error: 'Payment has already been received for this order!', alreadyPaid: true },
          { status: 409 }
        );
      }
      if (check.status === 'processing') {
        return NextResponse.json(
          {
            error:
              'A bank transfer or payment is currently processing for this order and cannot be cancelled while in flight.',
          },
          { status: 409 }
        );
      }
    }

    const cancelled = cancelUnpaidOrderAndRestoreStock(
      order.orderReference,
      'customer',
      'Cancelled by customer to edit checkout'
    );

    if (!cancelled) {
      return NextResponse.json(
        { error: 'Order cannot be cancelled in its current state.' },
        { status: 409 }
      );
    }

    return NextResponse.json({ success: true, cancelled: true });
  } catch (error: unknown) {
    return safeServerError('payment-status-delete', error, 'Could not cancel pending order.');
  }
}
