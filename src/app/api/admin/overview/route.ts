import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getAllOrdersAsync, getProductsAsync } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { getDb } from '@/lib/db';
import { ensureEnterpriseSchemaAsync } from '@/lib/enterpriseDb';
import { hasAdminPermission } from '@/lib/adminRbac';

export const dynamic = 'force-dynamic';

type RangePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

function resolveRange(
  preset: RangePreset,
  customStart?: string | null,
  customEnd?: string | null
): { start: Date; end: Date; prevStart: Date; prevEnd: Date; label: string } {
  const now = new Date();
  let start = new Date(now);
  let end = new Date(now);
  let label = 'Last 30 Days';

  if (preset === 'today') {
    start.setHours(0, 0, 0, 0);
    label = 'Today';
  } else if (preset === 'yesterday') {
    start.setDate(start.getDate() - 1);
    start.setHours(0, 0, 0, 0);
    end = new Date(start);
    end.setHours(23, 59, 59, 999);
    label = 'Yesterday';
  } else if (preset === '7d') {
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    label = 'Last 7 Days';
  } else if (preset === '30d') {
    start.setDate(start.getDate() - 29);
    start.setHours(0, 0, 0, 0);
    label = 'Last 30 Days';
  } else if (preset === 'this_month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    label = 'This Month';
  } else if (preset === 'last_month') {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    label = 'Previous Month';
  } else if (preset === 'this_year') {
    start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    label = 'This Year';
  } else if (preset === 'custom' && customStart && customEnd) {
    const s = new Date(customStart);
    const e = new Date(customEnd);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && s <= e) {
      start = new Date(s);
      start.setHours(0, 0, 0, 0);
      end = new Date(e);
      end.setHours(23, 59, 59, 999);
      label = `${customStart} → ${customEnd}`;
    }
  }

  const durationMs = Math.max(86400000, end.getTime() - start.getTime());
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs);

  return { start, end, prevStart, prevEnd, label };
}

function pctDelta(curr: number, prev: number): number | null {
  if (prev <= 0) return curr > 0 ? null : 0;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'dashboard.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { searchParams } = new URL(request.url);
  const preset = (searchParams.get('range') || '30d') as RangePreset;
  const customStart = searchParams.get('start');
  const customEnd = searchParams.get('end');

  const { start, end, prevStart, prevEnd, label } = resolveRange(
    preset,
    customStart,
    customEnd
  );

  const [orders, products] = await Promise.all([
    getAllOrdersAsync({ limit: 500 }),
    getProductsAsync({ publishedOnly: false }),
  ]);

  const turso = getTursoClient();
  const db = getDb();

  // Pull real registered customers & refunds from DB
  let totalRegisteredCustomers = 0;
  let refundRows: Array<{ amount_kobo: number; status: string; created_at: string }> = [];
  let registeredEmails = new Map<string, string>(); // email -> createdAt

  try {
    if (turso) {
      const [custRes, refRes] = await Promise.all([
        turso.execute('SELECT email, created_at FROM customers'),
        turso.execute('SELECT amount_kobo, status, created_at FROM refunds').catch(() => ({ rows: [] })),
      ]);
      totalRegisteredCustomers = custRes.rows.length;
      for (const r of custRes.rows) {
        registeredEmails.set(String(r.email).toLowerCase(), String(r.created_at || ''));
      }
      refundRows = refRes.rows.map((r) => ({
        amount_kobo: Number(r.amount_kobo || 0),
        status: String(r.status || 'pending'),
        created_at: String(r.created_at || ''),
      }));
    } else {
      const custs = db.prepare('SELECT email, created_at FROM customers').all() as Array<{
        email: string;
        created_at: string;
      }>;
      totalRegisteredCustomers = custs.length;
      for (const c of custs) {
        registeredEmails.set(c.email.toLowerCase(), c.created_at || '');
      }
      refundRows = db
        .prepare('SELECT amount_kobo, status, created_at FROM refunds')
        .all() as Array<{ amount_kobo: number; status: string; created_at: string }>;
    }
  } catch {}

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfWeek = new Date(now);
  startOfWeek.setDate(startOfWeek.getDate() - 6);
  startOfWeek.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

  // Compute lifetime + period metrics strictly from real DB orders
  let totalRevenueAllTime = 0;
  let revenueToday = 0;
  let revenueWeek = 0;
  let revenueMonth = 0;

  let pendingCount = 0;
  let paidCount = 0;
  let processingCount = 0;
  let shippedCount = 0;
  let deliveredCount = 0;
  let cancelledCount = 0;
  let refundedCount = 0;
  let pendingPaymentCount = 0;
  let unresolvedVerifyCount = 0;

  // Map earliest paid/placed order date per customer email
  const customerFirstOrder = new Map<string, number>();
  const customerOrderCount = new Map<string, number>();

  for (const o of orders) {
    const email = o.customerEmail.toLowerCase();
    const ts = new Date(o.createdAt).getTime();
    const prevFirst = customerFirstOrder.get(email);
    if (prevFirst === undefined || ts < prevFirst) {
      customerFirstOrder.set(email, ts);
    }
    customerOrderCount.set(email, (customerOrderCount.get(email) || 0) + 1);

    if (o.paymentStatus === 'paid') {
      totalRevenueAllTime += o.totalKobo;
      paidCount++;
      const paidTs = new Date(o.paidAt || o.createdAt).getTime();
      if (paidTs >= startOfToday.getTime()) revenueToday += o.totalKobo;
      if (paidTs >= startOfWeek.getTime()) revenueWeek += o.totalKobo;
      if (paidTs >= startOfMonth.getTime()) revenueMonth += o.totalKobo;
    } else if (o.paymentStatus === 'pending') {
      pendingPaymentCount++;
    } else if (o.paymentStatus === 'processing') {
      unresolvedVerifyCount++;
    } else if (o.paymentStatus === 'refunded') {
      refundedCount++;
    }

    if (o.fulfillmentStatus === 'pending') pendingCount++;
    else if (o.fulfillmentStatus === 'processing') processingCount++;
    else if (o.fulfillmentStatus === 'shipped' || o.fulfillmentStatus === 'out_for_delivery') shippedCount++;
    else if (o.fulfillmentStatus === 'delivered') deliveredCount++;
    else if (o.fulfillmentStatus === 'cancelled') cancelledCount++;
  }

  // Range-filtered analytics
  const inRangeOrders = orders.filter((o) => {
    const ts = new Date(o.createdAt).getTime();
    return ts >= start.getTime() && ts <= end.getTime();
  });
  const prevRangeOrders = orders.filter((o) => {
    const ts = new Date(o.createdAt).getTime();
    return ts >= prevStart.getTime() && ts <= prevEnd.getTime();
  });

  const paidInRange = inRangeOrders.filter((o) => o.paymentStatus === 'paid');
  const paidPrevRange = prevRangeOrders.filter((o) => o.paymentStatus === 'paid');

  const rangeRevenueKobo = paidInRange.reduce((s, o) => s + o.totalKobo, 0);
  const prevRangeRevenueKobo = paidPrevRange.reduce((s, o) => s + o.totalKobo, 0);
  const rangeRefundedKobo = refundRows
    .filter((r) => r.status === 'processed' && new Date(r.created_at).getTime() >= start.getTime() && new Date(r.created_at).getTime() <= end.getTime())
    .reduce((s, r) => s + r.amount_kobo, 0);

  const aovKobo = paidInRange.length > 0 ? Math.round(rangeRevenueKobo / paidInRange.length) : 0;
  const prevAovKobo = paidPrevRange.length > 0 ? Math.round(prevRangeRevenueKobo / paidPrevRange.length) : 0;

  // Customer acquisition metrics
  const allUniqueBuyerEmails = new Set(orders.map((o) => o.customerEmail.toLowerCase()));
  const totalCustomers = new Set([...allUniqueBuyerEmails, ...registeredEmails.keys()]).size;

  const newCustomersInRange = Array.from(
    new Set([
      ...inRangeOrders.map((o) => o.customerEmail.toLowerCase()),
      ...Array.from(registeredEmails.entries())
        .filter(([, dt]) => {
          const t = new Date(dt).getTime();
          return t >= start.getTime() && t <= end.getTime();
        })
        .map(([em]) => em),
    ])
  ).filter((email) => {
    const regAt = registeredEmails.get(email);
    const firstOrd = customerFirstOrder.get(email);
    const createdTs = Math.min(
      regAt ? new Date(regAt).getTime() : Number.MAX_SAFE_INTEGER,
      firstOrd ?? Number.MAX_SAFE_INTEGER
    );
    return createdTs >= start.getTime() && createdTs <= end.getTime();
  }).length;

  const returningCustomers = Array.from(customerOrderCount.values()).filter((c) => c > 1).length;

  // Build real chronological time-series buckets across selected range
  const totalDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000));
  const useMonthlyBuckets = totalDays > 60;
  const bucketMap = new Map<
    string,
    { label: string; revenueKobo: number; orders: number; paidOrders: number; newCustomers: number }
  >();

  if (useMonthlyBuckets) {
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cursor <= end) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
      bucketMap.set(key, {
        label: cursor.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        revenueKobo: 0,
        orders: 0,
        paidOrders: 0,
        newCustomers: 0,
      });
      cursor.setMonth(cursor.getMonth() + 1);
    }
  } else {
    const cursor = new Date(start);
    cursor.setHours(0, 0, 0, 0);
    while (cursor <= end) {
      const key = cursor.toISOString().slice(0, 10);
      bucketMap.set(key, {
        label: cursor.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        revenueKobo: 0,
        orders: 0,
        paidOrders: 0,
        newCustomers: 0,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  for (const o of inRangeOrders) {
    const d = new Date(o.createdAt);
    const key = useMonthlyBuckets
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      : d.toISOString().slice(0, 10);
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.orders += 1;
      if (o.paymentStatus === 'paid') {
        bucket.paidOrders += 1;
        bucket.revenueKobo += o.totalKobo;
      }
    }
  }

  for (const [email, firstTs] of customerFirstOrder.entries()) {
    const regTs = registeredEmails.get(email)
      ? new Date(registeredEmails.get(email)!).getTime()
      : firstTs;
    const minTs = Math.min(firstTs, regTs);
    if (minTs >= start.getTime() && minTs <= end.getTime()) {
      const d = new Date(minTs);
      const key = useMonthlyBuckets
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        : d.toISOString().slice(0, 10);
      const b = bucketMap.get(key);
      if (b) b.newCustomers += 1;
    }
  }

  // Product & Category performance from real order items in range
  const productPerf = new Map<
    string,
    { productId: string; name: string; unitsSold: number; revenueKobo: number; category: string }
  >();
  const productCatLookup = new Map<string, string>(products.map((p) => [p.id, p.category]));
  for (const p of products) {
    productPerf.set(p.id, {
      productId: p.id,
      name: p.name,
      unitsSold: 0,
      revenueKobo: 0,
      category: p.category,
    });
  }

  const categoryPerf = new Map<string, { category: string; unitsSold: number; revenueKobo: number }>();
  const channelCounts = new Map<string, { channel: string; count: number; revenueKobo: number }>();
  const statusCounts = new Map<string, number>();

  for (const o of inRangeOrders) {
    statusCounts.set(o.fulfillmentStatus, (statusCounts.get(o.fulfillmentStatus) || 0) + 1);
    if (o.paymentStatus === 'paid') {
      const ch = o.paymentChannel || 'paystack';
      const prevCh = channelCounts.get(ch) || { channel: ch, count: 0, revenueKobo: 0 };
      prevCh.count += 1;
      prevCh.revenueKobo += o.totalKobo;
      channelCounts.set(ch, prevCh);

      for (const item of o.items || []) {
        const cat = productCatLookup.get(item.productId) || 'other';
        const existingProd = productPerf.get(item.productId) || {
          productId: item.productId,
          name: item.productNameSnapshot,
          unitsSold: 0,
          revenueKobo: 0,
          category: cat,
        };
        existingProd.unitsSold += item.quantity;
        existingProd.revenueKobo += item.subtotalKobo;
        productPerf.set(item.productId, existingProd);

        const existingCat = categoryPerf.get(cat) || {
          category: cat,
          unitsSold: 0,
          revenueKobo: 0,
        };
        existingCat.unitsSold += item.quantity;
        existingCat.revenueKobo += item.subtotalKobo;
        categoryPerf.set(cat, existingCat);
      }
    }
  }

  const sortedByRevenue = Array.from(productPerf.values()).sort(
    (a, b) => b.revenueKobo - a.revenueKobo
  );
  const topProducts = sortedByRevenue.filter((p) => p.unitsSold > 0).slice(0, 6);
  const lowPerformingProducts = [...sortedByRevenue]
    .reverse()
    .filter((p) => products.some((pr) => pr.id === p.productId && pr.isPublished))
    .slice(0, 6);

  // Inventory health
  let lowStockProducts = 0;
  let outOfStockProducts = 0;
  let lowStockVariantsCount = 0;
  let outOfStockVariantsCount = 0;
  const stockAlerts: Array<{
    productId: string;
    productName: string;
    variantId: string;
    size: string;
    sku: string;
    stock: number;
  }> = [];

  for (const p of products) {
    const totalStock = p.variants.reduce((s, v) => s + v.stockQuantity, 0);
    if (totalStock <= 0) outOfStockProducts++;
    else if (totalStock <= 5) lowStockProducts++;

    for (const v of p.variants) {
      if (v.stockQuantity <= 0) {
        outOfStockVariantsCount++;
        stockAlerts.push({
          productId: p.id,
          productName: p.name,
          variantId: v.id,
          size: v.size,
          sku: v.sku,
          stock: v.stockQuantity,
        });
      } else if (v.stockQuantity <= 3) {
        lowStockVariantsCount++;
        stockAlerts.push({
          productId: p.id,
          productName: p.name,
          variantId: v.id,
          size: v.size,
          sku: v.sku,
          stock: v.stockQuantity,
        });
      }
    }
  }

  const canViewFinance =
    hasAdminPermission(g.admin, 'analytics.view') ||
    hasAdminPermission(g.admin, 'payments.view');

  return NextResponse.json(
    {
      range: {
        preset,
        label,
        start: start.toISOString(),
        end: end.toISOString(),
      },
      summary: {
        totalRevenueAllTimeKobo: canViewFinance ? totalRevenueAllTime : 0,
        revenueTodayKobo: canViewFinance ? revenueToday : 0,
        revenueWeekKobo: canViewFinance ? revenueWeek : 0,
        revenueMonthKobo: canViewFinance ? revenueMonth : 0,
        rangeRevenueKobo: canViewFinance ? rangeRevenueKobo : 0,
        rangeNetRevenueKobo: canViewFinance
          ? Math.max(0, rangeRevenueKobo - rangeRefundedKobo)
          : 0,
        rangeRevenueDeltaPct: canViewFinance
          ? pctDelta(rangeRevenueKobo, prevRangeRevenueKobo)
          : null,
        totalOrders: orders.length,
        rangeOrdersCount: inRangeOrders.length,
        rangeOrdersDeltaPct: pctDelta(inRangeOrders.length, prevRangeOrders.length),
        paidOrders: paidCount,
        pendingOrders: pendingCount,
        processingOrders: processingCount,
        shippedOrders: shippedCount,
        deliveredOrders: deliveredCount,
        cancelledOrders: cancelledCount,
        refundedOrders: refundedCount,
        pendingPayments: pendingPaymentCount,
        unresolvedPaymentVerification: unresolvedVerifyCount,
        refundRequestsCount: refundRows.filter((r) => r.status === 'pending').length,
        aovKobo: canViewFinance ? aovKobo : 0,
        aovDeltaPct: canViewFinance ? pctDelta(aovKobo, prevAovKobo) : null,
        checkoutCompletionRatePct:
          inRangeOrders.length > 0
            ? Number(((paidInRange.length / inRangeOrders.length) * 100).toFixed(1))
            : null,
        totalCustomers,
        totalRegisteredCustomers,
        newCustomers: newCustomersInRange,
        returningCustomers,
        lowStockProducts,
        outOfStockProducts,
        lowStockVariantsCount,
        outOfStockVariantsCount,
      },
      series: Array.from(bucketMap.values()),
      topProducts,
      lowPerformingProducts,
      salesByCategory: Array.from(categoryPerf.values()).sort(
        (a, b) => b.revenueKobo - a.revenueKobo
      ),
      paymentChannels: Array.from(channelCounts.values()),
      orderStatusDistribution: Array.from(statusCounts.entries()).map(([status, count]) => ({
        status,
        count,
      })),
      stockAlerts: stockAlerts.slice(0, 12),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
