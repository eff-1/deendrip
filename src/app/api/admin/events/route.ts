import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getAllOrdersAsync, getProductsAsync, getContactInquiriesAsync } from '@/lib/db';

export const dynamic = 'force-dynamic';

export interface AdminLiveEvent {
  id: string;
  type: 'new_order' | 'payment_confirmed' | 'payment_pending' | 'low_stock' | 'support_inquiry';
  title: string;
  subtitle: string;
  tab: string;
  targetId?: string;
  timestamp: string;
  severity: 'info' | 'success' | 'warning' | 'danger';
}

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'dashboard.view');
  if (!g.ok) return g.response;

  const [orders, products, inquiries] = await Promise.all([
    getAllOrdersAsync({ limit: 40 }),
    getProductsAsync({ publishedOnly: false }),
    getContactInquiriesAsync(15),
  ]);

  const events: AdminLiveEvent[] = [];

  for (const o of orders.slice(0, 12)) {
    if (o.paymentStatus === 'processing') {
      events.push({
        id: `evt-proc-${o.orderReference}`,
        type: 'payment_pending',
        title: `Transfer verifying: #${o.orderReference}`,
        subtitle: `${o.customerName} · ₦${Math.round(o.totalKobo / 100).toLocaleString()}`,
        tab: 'payments',
        targetId: o.orderReference,
        timestamp: o.updatedAt || o.createdAt,
        severity: 'warning',
      });
    } else if (o.paymentStatus === 'paid' && o.fulfillmentStatus === 'pending') {
      events.push({
        id: `evt-paid-${o.orderReference}`,
        type: 'payment_confirmed',
        title: `Paid order awaiting packing: #${o.orderReference}`,
        subtitle: `${o.customerName} (${o.deliveryCity}, ${o.deliveryState})`,
        tab: 'orders',
        targetId: o.orderReference,
        timestamp: o.paidAt || o.createdAt,
        severity: 'success',
      });
    }
  }

  for (const p of products) {
    for (const v of p.variants) {
      if (v.stockQuantity <= 2) {
        events.push({
          id: `evt-stk-${v.id}`,
          type: 'low_stock',
          title:
            v.stockQuantity === 0
              ? `Sold out: ${p.name} (${v.size})`
              : `Low stock (${v.stockQuantity} left): ${p.name} (${v.size})`,
          subtitle: `SKU: ${v.sku}`,
          tab: 'inventory',
          targetId: p.id,
          timestamp: p.updatedAt || p.createdAt,
          severity: v.stockQuantity === 0 ? 'danger' : 'warning',
        });
      }
    }
  }

  for (const inq of inquiries.slice(0, 5)) {
    events.push({
      id: `evt-inq-${inq.id}`,
      type: 'support_inquiry',
      title: `Inquiry from ${inq.name}`,
      subtitle: inq.message.slice(0, 72),
      tab: 'comms',
      targetId: inq.id,
      timestamp: inq.createdAt,
      severity: 'info',
    });
  }

  events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return NextResponse.json(
    {
      events: events.slice(0, 20),
      counts: {
        awaitingDispatch: orders.filter(
          (o) => o.paymentStatus === 'paid' && o.fulfillmentStatus === 'pending'
        ).length,
        verifyingPayments: orders.filter((o) => o.paymentStatus === 'processing').length,
        stockAlerts: products.reduce(
          (acc, p) => acc + p.variants.filter((v) => v.stockQuantity <= 2).length,
          0
        ),
        openInquiries: inquiries.length,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
