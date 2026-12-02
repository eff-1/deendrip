import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getAllOrdersAsync } from '@/lib/db';
import { ensureEnterpriseSchemaAsync } from '@/lib/enterpriseDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, ['orders.view', 'payments.view', 'customers.view']);
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const { searchParams } = new URL(request.url);
    const filter = (searchParams.get('filter') || 'all').trim().toLowerCase();
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const sort = (searchParams.get('sort') || 'newest').trim().toLowerCase();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(5, parseInt(searchParams.get('pageSize') || '25', 10) || 25));

    const allOrders = await getAllOrdersAsync({ limit: 500 });

    const counts = {
      all: allOrders.length,
      newPaid: allOrders.filter((o) => o.paymentStatus === 'paid' && o.fulfillmentStatus === 'pending').length,
      awaitingPayment: allOrders.filter((o) => o.paymentStatus === 'pending' || o.paymentStatus === 'processing').length,
      paid: allOrders.filter((o) => o.paymentStatus === 'paid').length,
      processing: allOrders.filter((o) => o.fulfillmentStatus === 'processing').length,
      readyToShip: allOrders.filter((o) => o.paymentStatus === 'paid' && o.fulfillmentStatus === 'processing').length,
      shipped: allOrders.filter((o) => o.fulfillmentStatus === 'shipped' || o.fulfillmentStatus === 'out_for_delivery').length,
      delivered: allOrders.filter((o) => o.fulfillmentStatus === 'delivered').length,
      cancelled: allOrders.filter((o) => o.fulfillmentStatus === 'cancelled' || o.paymentStatus === 'cancelled' || o.paymentStatus === 'expired').length,
      failedPayment: allOrders.filter((o) => o.paymentStatus === 'failed').length,
      refunded: allOrders.filter((o) => o.paymentStatus === 'refunded').length,
    };

    let filtered = allOrders;
    if (filter === 'new') {
      filtered = allOrders.filter((o) => o.paymentStatus === 'paid' && o.fulfillmentStatus === 'pending');
    } else if (filter === 'awaiting_payment') {
      filtered = allOrders.filter((o) => o.paymentStatus === 'pending' || o.paymentStatus === 'processing');
    } else if (filter === 'paid') {
      filtered = allOrders.filter((o) => o.paymentStatus === 'paid');
    } else if (filter === 'processing') {
      filtered = allOrders.filter((o) => o.fulfillmentStatus === 'processing');
    } else if (filter === 'shipped') {
      filtered = allOrders.filter((o) => o.fulfillmentStatus === 'shipped' || o.fulfillmentStatus === 'out_for_delivery');
    } else if (filter === 'delivered') {
      filtered = allOrders.filter((o) => o.fulfillmentStatus === 'delivered');
    } else if (filter === 'cancelled') {
      filtered = allOrders.filter((o) => o.fulfillmentStatus === 'cancelled' || o.paymentStatus === 'cancelled' || o.paymentStatus === 'expired');
    } else if (filter === 'failed') {
      filtered = allOrders.filter((o) => o.paymentStatus === 'failed');
    } else if (filter === 'refunded') {
      filtered = allOrders.filter((o) => o.paymentStatus === 'refunded');
    }

    if (q) {
      filtered = filtered.filter(
        (o) =>
          o.orderReference.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerEmail.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          (o.paymentReference || '').toLowerCase().includes(q) ||
          (o.trackingReference || '').toLowerCase().includes(q)
      );
    }

    if (sort === 'oldest') {
      filtered = [...filtered].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    } else if (sort === 'total_desc') {
      filtered = [...filtered].sort((a, b) => b.totalKobo - a.totalKobo);
    } else if (sort === 'total_asc') {
      filtered = [...filtered].sort((a, b) => a.totalKobo - b.totalKobo);
    } else {
      filtered = [...filtered].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

    return NextResponse.json(
      {
        orders: paged,
        total,
        page: safePage,
        pageSize,
        totalPages,
        counts,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Admin orders GET error:', error);
    return NextResponse.json({ error: 'Failed to load orders.' }, { status: 500 });
  }
}
