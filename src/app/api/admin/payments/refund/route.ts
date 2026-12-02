import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  guardAdmin,
  isRecentlyAuthenticated,
  recentAuthRequiredResponse,
} from '@/lib/adminAuth';
import { getDb, getOrderByReferenceAsync } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { getPaystackConfig } from '@/lib/payment';
import { sendOrderRefundEmail } from '@/lib/email';
import {
  ensureEnterpriseSchemaAsync,
  recordAdminAudit,
  recordInventoryMovementAsync,
} from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'payments.refund');
  if (!g.ok) return g.response;

  // Enforce recent authentication (30 min window) for financial refunds
  if (!isRecentlyAuthenticated(g.admin, 30)) {
    return recentAuthRequiredResponse();
  }

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const orderReference = typeof body?.orderReference === 'string' ? body.orderReference.trim() : '';
    const reason = cleanPlainText(body?.reason || '', 240);
    const restockItems = Boolean(body?.restockItems);
    const requestedAmountKobo =
      body?.amountKobo !== undefined && body?.amountKobo !== null
        ? Math.round(Number(body.amountKobo))
        : null;

    if (!orderReference || !reason || reason.length < 4) {
      return NextResponse.json(
        { error: 'Order reference and a clear refund reason (minimum 4 characters) are required.' },
        { status: 400 }
      );
    }

    const order = await getOrderByReferenceAsync(orderReference);
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    if (order.paymentStatus !== 'paid') {
      return NextResponse.json(
        { error: `Only paid orders can be refunded (current status: ${order.paymentStatus}).` },
        { status: 400 }
      );
    }

    if (!order.paymentReference) {
      return NextResponse.json(
        { error: 'No Paystack transaction reference is attached to this order.' },
        { status: 400 }
      );
    }

    const { secretKey } = getPaystackConfig();
    if (!secretKey) {
      return NextResponse.json(
        { error: 'Payment gateway is not currently available for refunds.' },
        { status: 503 }
      );
    }

    const db = getDb();
    const turso = getTursoClient();

    // Check prior refunds to prevent double-refunding past totalKobo
    let alreadyRefundedKobo = 0;
    try {
      const priorRows = turso
        ? (
            await turso.execute({
              sql: `SELECT amount_kobo FROM refunds WHERE order_reference = ? AND status = 'processed'`,
              args: [order.orderReference],
            })
          ).rows
        : (db
            .prepare(`SELECT amount_kobo FROM refunds WHERE order_reference = ? AND status = 'processed'`)
            .all(order.orderReference) as Array<{ amount_kobo: number }>);

      alreadyRefundedKobo = priorRows.reduce((s, r) => s + Number(r.amount_kobo || 0), 0);
    } catch {}

    const maxRefundableKobo = Math.max(0, order.totalKobo - alreadyRefundedKobo);
    if (maxRefundableKobo <= 0) {
      return NextResponse.json({ error: 'This order has already been fully refunded.' }, { status: 400 });
    }

    const amountKobo = requestedAmountKobo !== null ? requestedAmountKobo : maxRefundableKobo;
    if (!Number.isFinite(amountKobo) || amountKobo < 10000 || amountKobo > maxRefundableKobo) {
      return NextResponse.json(
        {
          error: `Refund amount must be between ₦100 and remaining refundable balance (₦${Math.round(
            maxRefundableKobo / 100
          ).toLocaleString()}).`,
        },
        { status: 400 }
      );
    }

    // Call official Paystack Refund API
    const paystackRes = await fetch('https://api.paystack.co/refund', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        transaction: order.paymentReference,
        amount: amountKobo,
        currency: 'NGN',
        customer_note: reason,
        merchant_note: `Refund by ${g.admin.email}: ${reason}`,
      }),
    });

    const paystackJson = await paystackRes.json().catch(() => null);
    const refundId = `ref-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date().toISOString();

    if (!paystackRes.ok || !paystackJson?.status) {
      const errMsg =
        paystackJson?.message || 'Paystack rejected this refund request. Verify the transaction in Paystack.';
      db.prepare(`
        INSERT INTO refunds (
          id, order_id, order_reference, payment_reference, paystack_refund_id,
          amount_kobo, reason, restock_items, status, initiated_by, initiated_by_email,
          provider_response, created_at, updated_at
        ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 'failed', ?, ?, ?, ?, ?)
      `).run(
        refundId,
        order.id,
        order.orderReference,
        order.paymentReference,
        amountKobo,
        reason,
        restockItems ? 1 : 0,
        g.admin.id,
        g.admin.email,
        JSON.stringify(paystackJson || {}),
        now,
        now
      );

      if (turso) {
        await turso
          .execute({
            sql: `INSERT INTO refunds (
              id, order_id, order_reference, payment_reference, paystack_refund_id,
              amount_kobo, reason, restock_items, status, initiated_by, initiated_by_email,
              provider_response, created_at, updated_at
            ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 'failed', ?, ?, ?, ?, ?)`,
            args: [
              refundId,
              order.id,
              order.orderReference,
              order.paymentReference,
              amountKobo,
              reason,
              restockItems ? 1 : 0,
              g.admin.id,
              g.admin.email,
              JSON.stringify(paystackJson || {}),
              now,
              now,
            ],
          })
          .catch(() => {});
      }

      return NextResponse.json({ error: errMsg }, { status: 400 });
    }

    const paystackRefundId = paystackJson.data?.id ? String(paystackJson.data.id) : null;
    const isFullRefund = alreadyRefundedKobo + amountKobo >= order.totalKobo;

    db.prepare(`
      INSERT INTO refunds (
        id, order_id, order_reference, payment_reference, paystack_refund_id,
        amount_kobo, reason, restock_items, status, initiated_by, initiated_by_email,
        provider_response, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'processed', ?, ?, ?, ?, ?)
    `).run(
      refundId,
      order.id,
      order.orderReference,
      order.paymentReference,
      paystackRefundId,
      amountKobo,
      reason,
      restockItems ? 1 : 0,
      g.admin.id,
      g.admin.email,
      JSON.stringify(paystackJson.data || {}),
      now,
      now
    );

    if (turso) {
      await turso.execute({
        sql: `INSERT INTO refunds (
          id, order_id, order_reference, payment_reference, paystack_refund_id,
          amount_kobo, reason, restock_items, status, initiated_by, initiated_by_email,
          provider_response, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'processed', ?, ?, ?, ?, ?)`,
        args: [
          refundId,
          order.id,
          order.orderReference,
          order.paymentReference,
          paystackRefundId,
          amountKobo,
          reason,
          restockItems ? 1 : 0,
          g.admin.id,
          g.admin.email,
          JSON.stringify(paystackJson.data || {}),
          now,
          now,
        ],
      });
    }

    if (isFullRefund) {
      db.prepare(
        `UPDATE orders SET payment_status = 'refunded', order_status = 'refunded', updated_at = ? WHERE order_reference = ?`
      ).run(now, order.orderReference);
      if (turso) {
        await turso.execute({
          sql: `UPDATE orders SET payment_status = 'refunded', order_status = 'refunded', updated_at = ? WHERE order_reference = ?`,
          args: [now, order.orderReference],
        });
      }
    }

    const histId = `hist-ref-${Date.now()}`;
    const histNote = `Refunded ₦${Math.round(amountKobo / 100).toLocaleString()} (${reason})${
      restockItems ? ' + items restocked' : ''
    }`;
    db.prepare(
      `INSERT INTO order_status_history (id, order_id, order_reference, from_status, to_status, actor, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(histId, order.id, order.orderReference, order.paymentStatus, isFullRefund ? 'refunded' : 'paid', g.admin.name, histNote, now);
    if (turso) {
      await turso
        .execute({
          sql: `INSERT INTO order_status_history (id, order_id, order_reference, from_status, to_status, actor, note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [histId, order.id, order.orderReference, order.paymentStatus, isFullRefund ? 'refunded' : 'paid', g.admin.name, histNote, now],
        })
        .catch(() => {});
    }

    // Optional atomic item restock
    if (restockItems && order.items && order.items.length > 0) {
      for (const item of order.items) {
        const varRow = db
          .prepare('SELECT stock_quantity, sku FROM product_variants WHERE id = ?')
          .get(item.variantId) as { stock_quantity: number; sku: string } | undefined;
        const prevQty = varRow?.stock_quantity ?? 0;
        const newQty = prevQty + item.quantity;

        db.prepare('UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?').run(
          item.quantity,
          item.variantId
        );
        if (turso) {
          await turso.execute({
            sql: 'UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?',
            args: [item.quantity, item.variantId],
          });
        }

        await recordInventoryMovementAsync({
          productId: String(item.productId),
          variantId: String(item.variantId),
          sku: varRow?.sku || String(item.variantId),
          productName: item.productNameSnapshot,
          variantLabel: item.variantNameSnapshot,
          previousQty: prevQty,
          changeQty: item.quantity,
          newQty,
          reason: `Refund restock (#${order.orderReference})`,
          referenceType: 'refund',
          referenceId: order.orderReference,
          actorId: g.admin.id,
          actorName: g.admin.name,
        });
      }
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'PROCESS_REFUND',
      resourceType: 'payment',
      resourceId: order.orderReference,
      detail: `₦${Math.round(amountKobo / 100).toLocaleString()} refunded via Paystack (${paystackRefundId || 'n/a'})`,
      reason,
      after: { amountKobo, isFullRefund, restockItems, paystackRefundId },
      ipAddress: g.ip,
    });

    sendOrderRefundEmail({ order, refundAmountKobo: amountKobo, reason }).catch(() => {});

    return NextResponse.json({
      success: true,
      refundId,
      paystackRefundId,
      amountKobo,
      isFullRefund,
    });
  } catch (error) {
    console.error('Admin refund error:', error);
    return NextResponse.json({ error: 'Unable to process refund right now.' }, { status: 500 });
  }
}
