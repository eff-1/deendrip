import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import {
  updateOrderFulfillmentAsync,
  getOrderByReferenceAsync,
  cancelUnpaidOrderAndRestoreStock,
  flushTursoMirrorWrites,
  getDb,
} from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { sendOrderShippedEmail, sendOrderDeliveredEmail } from '@/lib/email';
import {
  ensureEnterpriseSchemaAsync,
  recordAdminAudit,
  validateFulfillmentTransition,
} from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';
import type { FulfillmentStatus } from '@/lib/types';

const VALID_STATUSES = new Set([
  'pending',
  'processing',
  'packed',
  'shipped',
  'dispatched',
  'out_for_delivery',
  'delivered',
  'cancelled',
]);

function normalizeStatus(raw: string): FulfillmentStatus {
  if (raw === 'processing' || raw === 'packed') return 'processing';
  if (raw === 'shipped' || raw === 'dispatched') return 'shipped';
  if (raw === 'out_for_delivery') return 'out_for_delivery';
  if (raw === 'delivered') return 'delivered';
  if (raw === 'cancelled') return 'cancelled';
  return 'pending';
}

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'orders.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    if (!body) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

    const references: string[] = Array.isArray(body.orderReferences)
      ? body.orderReferences.map((r: unknown) => String(r).trim()).filter(Boolean)
      : body.orderReference
        ? [String(body.orderReference).trim()]
        : [];

    const rawStatus = String(body.fulfillmentStatus || '').trim();
    const trackingReference = cleanPlainText(body.trackingReference || '', 80);
    const carrier = cleanPlainText(body.carrier || '', 80);
    const note = cleanPlainText(body.note || '', 400);
    const shouldSendEmail = body.sendEmail !== false;

    if (references.length === 0 || !rawStatus) {
      return NextResponse.json(
        { error: 'Order reference(s) and fulfillment status are required.' },
        { status: 400 }
      );
    }

    if (!VALID_STATUSES.has(rawStatus)) {
      return NextResponse.json({ error: `Invalid fulfillment status: ${rawStatus}` }, { status: 400 });
    }

    const normalizedStatus = normalizeStatus(rawStatus);
    const results: Array<{ orderReference: string; ok: boolean; emailSent: boolean; error?: string }> = [];

    const db = getDb();
    const turso = getTursoClient();

    for (const ref of references.slice(0, 50)) {
      const order = await getOrderByReferenceAsync(ref);
      if (!order) {
        results.push({ orderReference: ref, ok: false, emailSent: false, error: 'Order not found' });
        continue;
      }

      // Enforced business workflow guard
      const transition = validateFulfillmentTransition(
        order.fulfillmentStatus,
        normalizedStatus,
        order.paymentStatus
      );
      if (!transition.allowed) {
        results.push({
          orderReference: ref,
          ok: false,
          emailSent: false,
          error: transition.error,
        });
        continue;
      }

      // Paid orders cannot be casually cancelled from status dropdown without refund
      if (normalizedStatus === 'cancelled' && order.paymentStatus === 'paid') {
        results.push({
          orderReference: ref,
          ok: false,
          emailSent: false,
          error: 'Paid orders require the verified Paystack Refund workflow rather than direct cancellation.',
        });
        continue;
      }

      if (normalizedStatus === 'cancelled' && ['pending', 'failed'].includes(order.paymentStatus)) {
        cancelUnpaidOrderAndRestoreStock(ref, g.admin.email, note || 'Cancelled by administrator');
        await flushTursoMirrorWrites();
      } else {
        await updateOrderFulfillmentAsync(
          ref,
          normalizedStatus,
          trackingReference || undefined,
          carrier || undefined,
          note || undefined,
          g.admin.name
        );
      }

      // Persist clean chronological entry into order_status_history (both SQLite & Turso)
      const histId = `hist-adm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const histNote =
        note ||
        `Updated to ${normalizedStatus}${carrier ? ` via ${carrier}` : ''}${trackingReference ? ` (${trackingReference})` : ''}`;

      try {
        db.prepare(
          `INSERT INTO order_status_history (id, order_id, order_reference, from_status, to_status, actor, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(histId, order.id, ref, order.fulfillmentStatus, normalizedStatus, g.admin.name, histNote, nowIso);
      } catch { }

      if (turso) {
        await turso
          .execute({
            sql: `INSERT INTO order_status_history (id, order_id, order_reference, from_status, to_status, actor, note, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [histId, order.id, ref, order.fulfillmentStatus, normalizedStatus, g.admin.name, histNote, nowIso],
          })
          .catch(() => { });
      }

      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'UPDATE_ORDER_STATUS',
        resourceType: 'order',
        resourceId: ref,
        detail: `${order.fulfillmentStatus} → ${normalizedStatus}${trackingReference ? ` | Waybill: ${trackingReference}` : ''}`,
        before: { fulfillmentStatus: order.fulfillmentStatus },
        after: { fulfillmentStatus: normalizedStatus, trackingReference: trackingReference || null },
        reason: note || null,
        ipAddress: g.ip,
      });

      let emailSent = false;
      if (
        shouldSendEmail &&
        (normalizedStatus === 'shipped' ||
          normalizedStatus === 'out_for_delivery' ||
          normalizedStatus === 'delivered')
      ) {
        try {
          const updatedOrder = await getOrderByReferenceAsync(ref);
          if (updatedOrder?.customerEmail) {
            if (normalizedStatus === 'delivered') {
              emailSent = await sendOrderDeliveredEmail(updatedOrder);
            } else {
              const displayTracking =
                carrier && trackingReference
                  ? `${carrier} (${trackingReference})`
                  : trackingReference || carrier || undefined;
              emailSent = await sendOrderShippedEmail(updatedOrder, displayTracking);
            }
          }
        } catch (emailErr) {
          console.error('Failed to dispatch status email:', emailErr);
        }
      }

      results.push({ orderReference: ref, ok: true, emailSent });
    }

    // For single-order requests, return clear HTTP error if validation blocked transition
    if (references.length === 1 && !results[0].ok) {
      return NextResponse.json({ error: results[0].error || 'Order update rejected.' }, { status: 400 });
    }

    return NextResponse.json({
      success: results.some((r) => r.ok),
      fulfillmentStatus: normalizedStatus,
      carrier: carrier || null,
      trackingReference: trackingReference || null,
      emailSent: results.some((r) => r.emailSent),
      results,
    });
  } catch (error) {
    console.error('Order status POST error:', error);
    return NextResponse.json({ error: 'Failed to update order status.' }, { status: 500 });
  }
}
