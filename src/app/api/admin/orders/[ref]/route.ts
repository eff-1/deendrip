import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import {
  getDb,
  getOrderByReferenceAsync,
  getOrderNotesAsync,
  cancelUnpaidOrderAndRestoreStock,
  flushTursoMirrorWrites,
} from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { ensureEnterpriseSchemaAsync, recordAdminAudit } from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ ref: string }> }
) {
  const g = await guardAdmin(request, 'orders.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { ref } = await context.params;
  const order = await getOrderByReferenceAsync(ref);
  if (!order) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  }

  const turso = getTursoClient();
  const db = getDb();

  const notes = await getOrderNotesAsync(String(order.id));
  let timeline: Array<Record<string, unknown>> = [];
  let emails: Array<Record<string, unknown>> = [];
  let transactions: Array<Record<string, unknown>> = [];
  let refunds: Array<Record<string, unknown>> = [];

  try {
    if (turso) {
      const [histRes, emailRes, txRes, refRes] = await Promise.all([
        turso
          .execute({
            sql: 'SELECT * FROM order_status_history WHERE order_reference = ? ORDER BY created_at ASC',
            args: [order.orderReference],
          })
          .catch(() => ({ rows: [] })),
        turso
          .execute({
            sql: 'SELECT * FROM email_logs WHERE order_reference = ? ORDER BY created_at DESC',
            args: [order.orderReference],
          })
          .catch(() => ({ rows: [] })),
        turso
          .execute({
            sql: 'SELECT * FROM payment_transactions WHERE order_reference = ? ORDER BY created_at DESC',
            args: [order.orderReference],
          })
          .catch(() => ({ rows: [] })),
        turso
          .execute({
            sql: 'SELECT * FROM refunds WHERE order_reference = ? ORDER BY created_at DESC',
            args: [order.orderReference],
          })
          .catch(() => ({ rows: [] })),
      ]);

      timeline = histRes.rows.map((r) => ({
        id: String(r.id),
        fromStatus: r.from_status ? String(r.from_status) : null,
        toStatus: String(r.to_status),
        actor: String(r.actor || 'system'),
        note: String(r.note || ''),
        createdAt: String(r.created_at),
      }));
      emails = emailRes.rows.map((r) => ({
        id: String(r.id),
        recipient: String(r.recipient),
        subject: String(r.subject),
        emailType: String(r.email_type),
        provider: String(r.provider),
        status: String(r.status),
        createdAt: String(r.created_at),
      }));
      transactions = txRes.rows.map((r) => ({
        id: String(r.id),
        providerReference: String(r.provider_reference),
        providerTxId: r.provider_tx_id ? String(r.provider_tx_id) : null,
        amountKobo: Number(r.amount_kobo || 0),
        status: String(r.status),
        channel: r.channel ? String(r.channel) : null,
        gatewayResponse: r.gateway_response ? String(r.gateway_response) : null,
        paidAt: r.paid_at ? String(r.paid_at) : null,
        createdAt: String(r.created_at),
      }));
      refunds = refRes.rows.map((r) => ({
        id: String(r.id),
        amountKobo: Number(r.amount_kobo || 0),
        reason: String(r.reason || ''),
        status: String(r.status),
        paystackRefundId: r.paystack_refund_id ? String(r.paystack_refund_id) : null,
        initiatedByEmail: String(r.initiated_by_email || ''),
        createdAt: String(r.created_at),
      }));
    }

    // Merge local SQLite timeline/tx if Turso had none (local dev/webhook writes)
    if (timeline.length === 0) {
      const localHist = db
        .prepare('SELECT * FROM order_status_history WHERE order_reference = ? ORDER BY created_at ASC')
        .all(order.orderReference) as Array<Record<string, unknown>>;
      timeline = localHist.map((r) => ({
        id: String(r.id),
        fromStatus: r.from_status ? String(r.from_status) : null,
        toStatus: String(r.to_status),
        actor: String(r.actor || 'system'),
        note: String(r.note || ''),
        createdAt: String(r.created_at),
      }));
    }
    if (emails.length === 0) {
      const localEmails = db
        .prepare('SELECT * FROM email_logs WHERE order_reference = ? ORDER BY created_at DESC')
        .all(order.orderReference) as Array<Record<string, unknown>>;
      emails = localEmails.map((r) => ({
        id: String(r.id),
        recipient: String(r.recipient),
        subject: String(r.subject),
        emailType: String(r.email_type),
        provider: String(r.provider),
        status: String(r.status),
        createdAt: String(r.created_at),
      }));
    }
    if (transactions.length === 0) {
      const localTx = db
        .prepare('SELECT * FROM payment_transactions WHERE order_reference = ? ORDER BY created_at DESC')
        .all(order.orderReference) as Array<Record<string, unknown>>;
      transactions = localTx.map((r) => ({
        id: String(r.id),
        providerReference: String(r.provider_reference),
        providerTxId: r.provider_tx_id ? String(r.provider_tx_id) : null,
        amountKobo: Number(r.amount_kobo || 0),
        status: String(r.status),
        channel: r.channel ? String(r.channel) : null,
        gatewayResponse: r.gateway_response ? String(r.gateway_response) : null,
        paidAt: r.paid_at ? String(r.paid_at) : null,
        createdAt: String(r.created_at),
      }));
    }
    if (refunds.length === 0) {
      const localRef = db
        .prepare('SELECT * FROM refunds WHERE order_reference = ? ORDER BY created_at DESC')
        .all(order.orderReference) as Array<Record<string, unknown>>;
      refunds = localRef.map((r) => ({
        id: String(r.id),
        amountKobo: Number(r.amount_kobo || 0),
        reason: String(r.reason || ''),
        status: String(r.status),
        paystackRefundId: r.paystack_refund_id ? String(r.paystack_refund_id) : null,
        initiatedByEmail: String(r.initiated_by_email || ''),
        createdAt: String(r.created_at),
      }));
    }
  } catch {}

  return NextResponse.json(
    { order, notes, timeline, emails, transactions, refunds },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ ref: string }> }
) {
  const g = await guardAdmin(request, 'orders.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { ref } = await context.params;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const order = await getOrderByReferenceAsync(ref);
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const db = getDb();
    const turso = getTursoClient();
    const now = new Date().toISOString();

    // Action 1: Add Internal Operational Note (synced to SQLite + Turso, ZERO status overwrite!)
    const noteText = cleanPlainText(body.note || '', 1000);
    if (body.action === 'add_note' || (noteText && !body.action)) {
      if (!noteText) {
        return NextResponse.json({ error: 'Note text is required.' }, { status: 400 });
      }
      const noteId = `note-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      db.prepare(
        `INSERT INTO order_notes (id, order_id, admin_id, admin_name, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(noteId, order.id, g.admin.id, g.admin.name, noteText, now);

      if (turso) {
        await turso.execute({
          sql: `INSERT INTO order_notes (id, order_id, admin_id, admin_name, note, created_at)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [noteId, order.id, g.admin.id, g.admin.name, noteText, now],
        });
      }

      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'ADD_ORDER_NOTE',
        resourceType: 'order',
        resourceId: order.orderReference,
        detail: noteText.slice(0, 140),
        ipAddress: g.ip,
      });

      return NextResponse.json({ success: true, note: { id: noteId, adminName: g.admin.name, note: noteText, createdAt: now } });
    }

    // Action 2: Controlled Delivery Address Correction (blocked once delivered or cancelled)
    if (body.action === 'update_delivery') {
      if (order.fulfillmentStatus === 'delivered' || order.fulfillmentStatus === 'cancelled') {
        return NextResponse.json(
          { error: `Delivery details cannot be modified after an order is ${order.fulfillmentStatus}.` },
          { status: 400 }
        );
      }

      const nextAddr = cleanPlainText(body.deliveryAddress || order.deliveryAddress, 300);
      const nextCity = cleanPlainText(body.deliveryCity || order.deliveryCity, 100);
      const nextState = cleanPlainText(body.deliveryState || order.deliveryState, 100);
      const nextPhone = cleanPlainText(body.customerPhone || order.customerPhone, 32);
      const nextLandmark = cleanPlainText(body.deliveryLandmark ?? order.deliveryLandmark ?? '', 200) || null;
      const reason = cleanPlainText(body.reason || 'Customer requested address update', 200);

      if (!nextAddr || !nextCity || !nextState) {
        return NextResponse.json({ error: 'Address, city, and state are required.' }, { status: 400 });
      }

      const before = {
        deliveryAddress: order.deliveryAddress,
        deliveryCity: order.deliveryCity,
        deliveryState: order.deliveryState,
        customerPhone: order.customerPhone,
      };
      const after = {
        deliveryAddress: nextAddr,
        deliveryCity: nextCity,
        deliveryState: nextState,
        customerPhone: nextPhone,
      };

      db.prepare(
        `UPDATE orders SET delivery_address = ?, delivery_city = ?, delivery_state = ?, delivery_landmark = ?, customer_phone = ?, updated_at = ?
         WHERE order_reference = ?`
      ).run(nextAddr, nextCity, nextState, nextLandmark, nextPhone, now, order.orderReference);

      if (turso) {
        await turso.execute({
          sql: `UPDATE orders SET delivery_address = ?, delivery_city = ?, delivery_state = ?, delivery_landmark = ?, customer_phone = ?, updated_at = ?
                WHERE order_reference = ?`,
          args: [nextAddr, nextCity, nextState, nextLandmark, nextPhone, now, order.orderReference],
        });
      }

      const noteId = `note-addr-${Date.now()}`;
      const sysNote = `Delivery updated (${reason}): ${nextAddr}, ${nextCity}, ${nextState}`;
      db.prepare(
        `INSERT INTO order_notes (id, order_id, admin_id, admin_name, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(noteId, order.id, g.admin.id, g.admin.name, sysNote, now);
      if (turso) {
        await turso.execute({
          sql: `INSERT INTO order_notes (id, order_id, admin_id, admin_name, note, created_at)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [noteId, order.id, g.admin.id, g.admin.name, sysNote, now],
        });
      }

      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'UPDATE_ORDER_DELIVERY',
        resourceType: 'order',
        resourceId: order.orderReference,
        reason,
        before,
        after,
        ipAddress: g.ip,
      });

      return NextResponse.json({ success: true });
    }

    // Action 3: Cancel Unpaid Order & Restore Stock
    if (body.action === 'cancel_order') {
      const reason = cleanPlainText(body.reason || 'Cancelled by administrator', 200);
      if (order.paymentStatus === 'paid') {
        return NextResponse.json(
          { error: 'Paid orders must go through the Verified Refund workflow in Payments & Refunds so funds are returned cleanly.' },
          { status: 400 }
        );
      }

      const ok = cancelUnpaidOrderAndRestoreStock(order.orderReference, g.admin.email, reason);
      if (!ok) {
        return NextResponse.json({ error: 'Order cannot be cancelled in its current state.' }, { status: 400 });
      }
      await flushTursoMirrorWrites();

      if (turso) {
        await turso
          .execute({
            sql: `UPDATE orders SET payment_status = 'cancelled', order_status = 'cancelled', fulfillment_status = 'cancelled', updated_at = ?
                  WHERE order_reference = ?`,
            args: [now, order.orderReference],
          })
          .catch(() => {});
      }

      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'CANCEL_ORDER',
        resourceType: 'order',
        resourceId: order.orderReference,
        reason,
        ipAddress: g.ip,
      });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unsupported order update action.' }, { status: 400 });
  } catch (error) {
    console.error('Order PATCH error:', error);
    return NextResponse.json({ error: 'Failed to update order.' }, { status: 500 });
  }
}
