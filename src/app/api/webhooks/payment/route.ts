import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  getDb,
  getOrderByReferenceAsync,
  getPaymentAttemptByReference,
  markOrderPaidAtomic,
  markOrderPaymentState,
  updatePaymentAttemptStatus,
} from '@/lib/db';
import { getPaystackConfig, verifyWebhookSignature } from '@/lib/payment';
import { sendOrderConfirmationEmail, sendAdminOrderAlertEmail } from '@/lib/email';

export async function POST(request: Request) {
  try {
    const { secretKey } = getPaystackConfig();
    if (!secretKey) {
      console.error('[paystack-webhook] Missing PAYSTACK_SECRET_KEY on server');
      return NextResponse.json(
        { error: 'Service unavailable' },
        { status: 503 }
      );
    }

    const rawBody = await request.text();
    const signature = request.headers.get('x-paystack-signature') || '';

    // Strict constant-time HMAC-SHA512 verification
    const isValid = verifyWebhookSignature(rawBody, signature, secretKey);
    if (!isValid) {
      return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
    }

    let event: any;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Malformed JSON payload' }, { status: 400 });
    }

    const eventName = String(event?.event || 'unknown');
    const data = event?.data || {};
    const txRef = data?.reference ? String(data.reference) : '';
    const txId = data?.id ? String(data.id) : '';
    const bodyDigest = crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 16);
    const eventKey = `${eventName}:${txId || txRef || bodyDigest}`;

    const db = getDb();
    const now = new Date().toISOString();

    // Atomic webhook replay protection via UNIQUE constraint on event_id
    const insertWebhook = db
      .prepare(
        `INSERT OR IGNORE INTO webhook_logs (id, event_id, event_type, reference, signature_valid, payload, status, processed_at)
         VALUES (?, ?, ?, ?, 1, ?, 'processing', ?)`
      )
      .run(
        `wh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        eventKey,
        eventName,
        txRef || null,
        JSON.stringify({
          event: eventName,
          id: txId,
          reference: txRef,
          amount: data?.amount,
          currency: data?.currency,
          status: data?.status,
          channel: data?.channel,
        }),
        now
      );

    if (insertWebhook.changes === 0) {
      return NextResponse.json(
        { received: true, duplicate: true },
        { status: 200 }
      );
    }

    // Resolve authoritative Deen Drip orderReference
    const metaOrderRef = data?.metadata?.orderReference
      ? String(data.metadata.orderReference)
      : null;
    const attemptLookup = txRef ? getPaymentAttemptByReference(txRef) : null;
    const resolvedOrderRef = metaOrderRef || attemptLookup?.orderReference || txRef;

    if (!resolvedOrderRef) {
      db.prepare('UPDATE webhook_logs SET status = ? WHERE event_id = ?').run(
        'ignored_no_reference',
        eventKey
      );
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const order = await getOrderByReferenceAsync(resolvedOrderRef);
    if (!order) {
      db.prepare('UPDATE webhook_logs SET status = ? WHERE event_id = ?').run(
        'ignored_order_not_found',
        eventKey
      );
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const channel = data?.channel ? String(data.channel) : null;
    const gatewayResponse = data?.gateway_response ? String(data.gateway_response) : null;

    if (eventName === 'charge.success') {
      const currency = String(data?.currency || 'NGN').toUpperCase();
      const amountKobo = Number(data?.amount);

      if (currency !== 'NGN' || !Number.isFinite(amountKobo) || amountKobo !== order.totalKobo) {
        db.prepare('UPDATE webhook_logs SET status = ? WHERE event_id = ?').run(
          'rejected_amount_or_currency_mismatch',
          eventKey
        );
        if (txRef) {
          updatePaymentAttemptStatus(txRef, 'failed', channel, 'Webhook amount/currency mismatch');
        }
        return NextResponse.json(
          { error: 'Transaction amount or currency mismatch' },
          { status: 400 }
        );
      }

      const settled = markOrderPaidAtomic({
        orderReference: order.orderReference,
        providerReference: txRef || order.orderReference,
        providerTxId: txId || null,
        amountKobo,
        currency,
        channel,
        gatewayResponse,
        paidAt: data?.paid_at ? String(data.paid_at) : now,
        actor: 'webhook',
        rawSummary: JSON.stringify({
          id: txId,
          reference: txRef,
          channel,
          gateway_response: gatewayResponse,
        }),
      });

      await import('@/lib/db').then(m => m.flushTursoMirrorWrites());

      // Only send confirmation & admin emails if THIS webhook call was the exact atomic winner!
      if (settled.newlyPaid && settled.order) {
        if (settled.order.discountCode) {
          import('@/lib/enterpriseDb')
            .then(({ recordPromotionRedemptionAsync }) =>
              recordPromotionRedemptionAsync({
                code: settled.order!.discountCode!,
                orderReference: settled.order!.orderReference,
                customerEmail: settled.order!.customerEmail,
                discountKobo: settled.order!.discountKobo || 0,
                orderTotalKobo: settled.order!.totalKobo,
              })
            )
            .catch(() => {});
        }
        sendOrderConfirmationEmail(settled.order).catch(err =>
          console.error('[webhook] Confirmation email error:', err)
        );
        sendAdminOrderAlertEmail(settled.order).catch(err =>
          console.error('[webhook] Admin alert email error:', err)
        );
      }
    } else if (eventName === 'charge.failed') {
      if (txRef) {
        updatePaymentAttemptStatus(txRef, 'failed', channel, gatewayResponse);
      }
      markOrderPaymentState({
        orderReference: order.orderReference,
        paymentStatus: 'failed',
        paymentReference: txRef || null,
        channel,
        actor: 'webhook',
        note: gatewayResponse || 'Paystack charge.failed webhook',
      });
    } else if (eventName === 'refund.processed') {
      markOrderPaymentState({
        orderReference: order.orderReference,
        paymentStatus: 'refunded',
        paymentReference: txRef || null,
        channel,
        actor: 'webhook',
        note: 'Paystack refund.processed webhook',
      });
    }

    db.prepare('UPDATE webhook_logs SET status = ? WHERE event_id = ?').run('processed', eventKey);
    return NextResponse.json({ received: true }, { status: 200 });
  } catch (error: unknown) {
    console.error('[paystack-webhook] Processing error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 });
  }
}
