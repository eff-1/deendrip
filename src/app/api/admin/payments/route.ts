import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getAllOrdersAsync, getDb, getOrderByReferenceAsync } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { verifyAndReconcileOrderPayment, getPaystackConfig } from '@/lib/payment';
import { ensureEnterpriseSchemaAsync, recordAdminAudit } from '@/lib/enterpriseDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'payments.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { searchParams } = new URL(request.url);
  const channelFilter = (searchParams.get('channel') || 'all').toLowerCase();
  const statusFilter = (searchParams.get('status') || 'all').toLowerCase();
  const q = (searchParams.get('q') || '').trim().toLowerCase();

  const orders = await getAllOrdersAsync({ limit: 400 });
  const turso = getTursoClient();
  const db = getDb();

  let txRows: Array<Record<string, unknown>> = [];
  let webhookRows: Array<Record<string, unknown>> = [];
  let refundRows: Array<Record<string, unknown>> = [];

  try {
    if (turso) {
      const [tRes, wRes, rRes] = await Promise.all([
        turso
          .execute('SELECT * FROM payment_transactions ORDER BY created_at DESC LIMIT 200')
          .catch(() => ({ rows: [] })),
        turso
          .execute('SELECT * FROM webhook_logs ORDER BY processed_at DESC LIMIT 80')
          .catch(() => ({ rows: [] })),
        turso
          .execute('SELECT * FROM refunds ORDER BY created_at DESC LIMIT 100')
          .catch(() => ({ rows: [] })),
      ]);
      txRows = tRes.rows as unknown as Array<Record<string, unknown>>;
      webhookRows = wRes.rows as unknown as Array<Record<string, unknown>>;
      refundRows = rRes.rows as unknown as Array<Record<string, unknown>>;
    }

    if (txRows.length === 0) {
      txRows = db
        .prepare('SELECT * FROM payment_transactions ORDER BY created_at DESC LIMIT 200')
        .all() as Array<Record<string, unknown>>;
    }
    if (webhookRows.length === 0) {
      webhookRows = db
        .prepare('SELECT * FROM webhook_logs ORDER BY processed_at DESC LIMIT 80')
        .all() as Array<Record<string, unknown>>;
    }
    if (refundRows.length === 0) {
      refundRows = db
        .prepare('SELECT * FROM refunds ORDER BY created_at DESC LIMIT 100')
        .all() as Array<Record<string, unknown>>;
    }
  } catch {}

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  let totalVerifiedKobo = 0;
  let todayVerifiedKobo = 0;
  let pendingKobo = 0;
  let failedCount = 0;
  let pendingCount = 0;
  let processingCount = 0;
  let bankTransferCount = 0;
  let cardCount = 0;
  let otherChannelCount = 0;

  for (const o of orders) {
    if (o.paymentStatus === 'paid') {
      totalVerifiedKobo += o.totalKobo;
      const pTs = new Date(o.paidAt || o.createdAt).getTime();
      if (pTs >= startOfToday.getTime()) todayVerifiedKobo += o.totalKobo;

      const ch = (o.paymentChannel || '').toLowerCase();
      if (ch.includes('transfer') || ch === 'bank') bankTransferCount++;
      else if (ch === 'card') cardCount++;
      else otherChannelCount++;
    } else if (o.paymentStatus === 'pending') {
      pendingCount++;
      pendingKobo += o.totalKobo;
    } else if (o.paymentStatus === 'processing') {
      processingCount++;
      pendingKobo += o.totalKobo;
    } else if (o.paymentStatus === 'failed') {
      failedCount++;
    }
  }

  const totalRefundedKobo = refundRows
    .filter((r) => String(r.status) === 'processed')
    .reduce((s, r) => s + Number(r.amount_kobo || 0), 0);

  // Combine real order payment state with transaction records
  const txByOrder = new Map<string, Record<string, unknown>>();
  for (const t of txRows) {
    txByOrder.set(String(t.order_reference), t);
  }

  let ledger = orders.map((o) => {
    const tx = txByOrder.get(o.orderReference);
    return {
      orderReference: o.orderReference,
      customerName: o.customerName,
      customerEmail: o.customerEmail,
      paymentReference: o.paymentReference || (tx?.provider_reference ? String(tx.provider_reference) : null),
      providerTxId: tx?.provider_tx_id ? String(tx.provider_tx_id) : null,
      amountKobo: o.totalKobo,
      paymentStatus: o.paymentStatus,
      channel: o.paymentChannel || (tx?.channel ? String(tx.channel) : null),
      gatewayResponse: tx?.gateway_response ? String(tx.gateway_response) : null,
      paidAt: o.paidAt || null,
      createdAt: o.createdAt,
    };
  });

  if (statusFilter !== 'all') {
    ledger = ledger.filter((l) => l.paymentStatus === statusFilter);
  }
  if (channelFilter !== 'all') {
    ledger = ledger.filter((l) => (l.channel || '').toLowerCase() === channelFilter);
  }
  if (q) {
    ledger = ledger.filter(
      (l) =>
        l.orderReference.toLowerCase().includes(q) ||
        l.customerName.toLowerCase().includes(q) ||
        l.customerEmail.toLowerCase().includes(q) ||
        (l.paymentReference || '').toLowerCase().includes(q)
    );
  }

  const { secretKey, publicKey } = getPaystackConfig();
  const mode = secretKey.startsWith('sk_live_') ? 'live' : secretKey ? 'test' : 'unconfigured';

  return NextResponse.json(
    {
      summary: {
        totalVerifiedKobo,
        todayVerifiedKobo,
        totalRefundedKobo,
        netRevenueKobo: Math.max(0, totalVerifiedKobo - totalRefundedKobo),
        pendingKobo,
        pendingCount,
        processingCount,
        failedCount,
        refundedCount: refundRows.length,
        bankTransferCount,
        cardCount,
        otherChannelCount,
        paystackMode: mode,
        hasPublicKey: Boolean(publicKey),
      },
      ledger: ledger.slice(0, 150),
      webhooks: webhookRows.map((w) => ({
        id: String(w.event_id || w.id),
        eventType: String(w.event_type || ''),
        reference: w.reference ? String(w.reference) : null,
        status: String(w.status || ''),
        signatureValid: Number(w.signature_valid ?? 1) === 1,
        processedAt: String(w.processed_at || ''),
      })),
      refunds: refundRows.map((r) => ({
        id: String(r.id),
        orderReference: String(r.order_reference),
        paymentReference: String(r.payment_reference),
        paystackRefundId: r.paystack_refund_id ? String(r.paystack_refund_id) : null,
        amountKobo: Number(r.amount_kobo || 0),
        reason: String(r.reason || ''),
        restockItems: Number(r.restock_items || 0) === 1,
        status: String(r.status),
        initiatedByEmail: String(r.initiated_by_email || ''),
        createdAt: String(r.created_at),
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * Reconcile / verify an order directly against Paystack API (never blind manual marking).
 */
export async function POST(request: Request) {
  const g = await guardAdmin(request, 'payments.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const orderReference = typeof body?.orderReference === 'string' ? body.orderReference.trim() : '';
    const paymentReference = typeof body?.paymentReference === 'string' ? body.paymentReference.trim() : undefined;

    if (!orderReference) {
      return NextResponse.json({ error: 'orderReference is required.' }, { status: 400 });
    }

    const order = await getOrderByReferenceAsync(orderReference);
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const result = await verifyAndReconcileOrderPayment({
      order,
      paymentReference: paymentReference || order.paymentReference || null,
      actor: 'verify_api',
    });

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'VERIFY_PAYSTACK_PAYMENT',
      resourceType: 'payment',
      resourceId: orderReference,
      detail: `Result: ${result.status} · ${result.message}`,
      ipAddress: g.ip,
    });

    return NextResponse.json({
      success: result.status === 'paid',
      status: result.status,
      message: result.message,
      order: result.order,
      paymentReference: result.paymentReference || null,
      channel: result.channel || null,
    });
  } catch (error) {
    console.error('Admin Paystack verify error:', error);
    return NextResponse.json({ error: 'Verification request failed.' }, { status: 500 });
  }
}
