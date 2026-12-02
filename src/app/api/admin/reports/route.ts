import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getAllOrdersAsync, getProductsAsync, getDb } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import {
  ensureEnterpriseSchemaAsync,
  getPromotionsAsync,
  recordAdminAudit,
} from '@/lib/enterpriseDb';

export const dynamic = 'force-dynamic';

/** Prevent CSV spreadsheet formula injection (=, +, -, @, \t, \r) */
function csvCell(raw: unknown): string {
  let str = String(raw ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function buildCsv(headers: string[], rows: unknown[][]): string {
  return [
    headers.map(csvCell).join(','),
    ...rows.map((r) => r.map(csvCell).join(',')),
  ].join('\r\n');
}

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'reports.export');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  const { searchParams } = new URL(request.url);
  const type = (searchParams.get('type') || 'orders').toLowerCase();
  const startParam = searchParams.get('start');
  const endParam = searchParams.get('end');
  const statusParam = (searchParams.get('status') || 'all').toLowerCase();

  const startMs = startParam ? new Date(`${startParam}T00:00:00`).getTime() : 0;
  const endMs = endParam ? new Date(`${endParam}T23:59:59`).getTime() : Number.MAX_SAFE_INTEGER;

  let csv = '';
  let filename = `deendrip-${type}-${new Date().toISOString().slice(0, 10)}.csv`;

  if (type === 'orders' || type === 'sales' || type === 'shipping') {
    let orders = await getAllOrdersAsync({ limit: 500 });
    orders = orders.filter((o) => {
      const ts = new Date(o.createdAt).getTime();
      const dateOk = ts >= startMs && ts <= endMs;
      const statusOk =
        statusParam === 'all' ||
        o.fulfillmentStatus === statusParam ||
        o.paymentStatus === statusParam;
      return dateOk && statusOk;
    });

    csv = buildCsv(
      [
        'Order Reference',
        'Created At',
        'Customer Name',
        'Customer Email',
        'Phone',
        'City',
        'State',
        'Delivery Fee (NGN)',
        'Discount Code',
        'Discount (NGN)',
        'Subtotal (NGN)',
        'Total (NGN)',
        'Payment Status',
        'Channel',
        'Fulfillment Status',
        'Tracking Reference',
      ],
      orders.map((o) => [
        o.orderReference,
        o.createdAt,
        o.customerName,
        o.customerEmail,
        o.customerPhone,
        o.deliveryCity,
        o.deliveryState,
        (o.deliveryFeeKobo / 100).toFixed(2),
        o.discountCode || '',
        ((o.discountKobo || 0) / 100).toFixed(2),
        (o.subtotalKobo / 100).toFixed(2),
        (o.totalKobo / 100).toFixed(2),
        o.paymentStatus,
        o.paymentChannel || '',
        o.fulfillmentStatus,
        o.trackingReference || '',
      ])
    );
  } else if (type === 'products' || type === 'inventory') {
    const products = await getProductsAsync({ publishedOnly: false });
    const rows: unknown[][] = [];
    for (const p of products) {
      for (const v of p.variants) {
        rows.push([
          p.id,
          p.name,
          p.category,
          p.isPublished ? 'Active' : 'Draft',
          v.sku,
          v.size,
          v.color || '',
          v.stockQuantity,
          ((v.priceOverrideKobo ?? p.priceKobo) / 100).toFixed(2),
          ((v.stockQuantity * (v.priceOverrideKobo ?? p.priceKobo)) / 100).toFixed(2),
        ]);
      }
    }
    csv = buildCsv(
      ['Product ID', 'Product Name', 'Category', 'Status', 'SKU', 'Size', 'Color', 'Available Stock', 'Unit Price (NGN)', 'Retail Valuation (NGN)'],
      rows
    );
  } else if (type === 'customers') {
    const orders = await getAllOrdersAsync({ limit: 500 });
    const map = new Map<string, { name: string; email: string; phone: string; city: string; state: string; orders: number; spentKobo: number; lastDate: string }>();
    for (const o of orders) {
      const em = o.customerEmail.toLowerCase();
      const cur = map.get(em) || {
        name: o.customerName,
        email: em,
        phone: o.customerPhone,
        city: o.deliveryCity,
        state: o.deliveryState,
        orders: 0,
        spentKobo: 0,
        lastDate: o.createdAt,
      };
      cur.orders += 1;
      if (o.paymentStatus === 'paid') cur.spentKobo += o.totalKobo;
      if (o.createdAt > cur.lastDate) cur.lastDate = o.createdAt;
      map.set(em, cur);
    }
    csv = buildCsv(
      ['Name', 'Email', 'Phone', 'City', 'State', 'Total Orders', 'Verified Spend (NGN)', 'Last Order'],
      Array.from(map.values()).map((c) => [
        c.name,
        c.email,
        c.phone,
        c.city,
        c.state,
        c.orders,
        (c.spentKobo / 100).toFixed(2),
        c.lastDate,
      ])
    );
  } else if (type === 'promotions') {
    const promos = await getPromotionsAsync(false);
    csv = buildCsv(
      ['Code', 'Title', 'Type', 'Value', 'Min Order (NGN)', 'Used Count', 'Usage Limit', 'Revenue Generated (NGN)', 'Active'],
      promos.map((p) => [
        p.code,
        p.title,
        p.discountType,
        p.discountType === 'fixed' ? (p.discountValue / 100).toFixed(2) : p.discountValue,
        (p.minOrderKobo / 100).toFixed(2),
        p.usedCount,
        p.usageLimit ?? 'Unlimited',
        (p.revenueGeneratedKobo / 100).toFixed(2),
        p.isActive ? 'Yes' : 'No',
      ])
    );
  } else if (type === 'payments' || type === 'refunds') {
    const turso = getTursoClient();
    const db = getDb();
    if (type === 'refunds') {
      const rows = turso
        ? (await turso.execute('SELECT * FROM refunds ORDER BY created_at DESC')).rows
        : (db.prepare('SELECT * FROM refunds ORDER BY created_at DESC').all() as Array<Record<string, unknown>>);
      csv = buildCsv(
        ['Refund ID', 'Order Reference', 'Payment Reference', 'Paystack Refund ID', 'Amount (NGN)', 'Reason', 'Restocked', 'Status', 'Initiated By', 'Date'],
        rows.map((r) => [
          r.id,
          r.order_reference,
          r.payment_reference,
          r.paystack_refund_id || '',
          (Number(r.amount_kobo || 0) / 100).toFixed(2),
          r.reason,
          Number(r.restock_items || 0) === 1 ? 'Yes' : 'No',
          r.status,
          r.initiated_by_email,
          r.created_at,
        ])
      );
    } else {
      const orders = await getAllOrdersAsync({ limit: 500 });
      csv = buildCsv(
        ['Order Reference', 'Payment Reference', 'Amount (NGN)', 'Payment Status', 'Channel', 'Paid At', 'Created At'],
        orders.map((o) => [
          o.orderReference,
          o.paymentReference || '',
          (o.totalKobo / 100).toFixed(2),
          o.paymentStatus,
          o.paymentChannel || '',
          o.paidAt || '',
          o.createdAt,
        ])
      );
    }
  } else {
    return NextResponse.json({ error: 'Unsupported report type.' }, { status: 400 });
  }

  await recordAdminAudit({
    adminId: g.admin.id,
    adminEmail: g.admin.email,
    actorRole: g.admin.role,
    action: 'EXPORT_REPORT_CSV',
    resourceType: 'report',
    resourceId: type,
    detail: `Exported ${filename}`,
    ipAddress: g.ip,
  });

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
