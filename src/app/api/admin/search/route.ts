import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getAllOrdersAsync, getProductsAsync, getDb } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { hasAdminPermission } from '@/lib/adminRbac';
import { ensureEnterpriseSchemaAsync, getPromotionsAsync } from '@/lib/enterpriseDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'dashboard.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim().toLowerCase();

  if (!q) {
    return NextResponse.json({
      orders: [],
      products: [],
      customers: [],
      promotions: [],
      transactions: [],
      staff: [],
    });
  }

  const results: Record<string, unknown[]> = {
    orders: [],
    products: [],
    customers: [],
    promotions: [],
    transactions: [],
    staff: [],
  };

  const canOrders = hasAdminPermission(g.admin, 'orders.view');
  const canProducts = hasAdminPermission(g.admin, 'products.view');
  const canCustomers = hasAdminPermission(g.admin, 'customers.view');
  const canPromos = hasAdminPermission(g.admin, 'discounts.manage');
  const canPayments = hasAdminPermission(g.admin, 'payments.view');
  const canStaff = hasAdminPermission(g.admin, 'staff.manage');

  const [orders, products] = await Promise.all([
    canOrders || canCustomers || canPayments ? getAllOrdersAsync({ limit: 300 }) : Promise.resolve([]),
    canProducts ? getProductsAsync({ publishedOnly: false }) : Promise.resolve([]),
  ]);

  if (canOrders) {
    results.orders = orders
      .filter(
        (o) =>
          o.orderReference.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerEmail.toLowerCase().includes(q) ||
          (o.trackingReference || '').toLowerCase().includes(q)
      )
      .slice(0, 8)
      .map((o) => ({
        orderReference: o.orderReference,
        customerName: o.customerName,
        customerEmail: o.customerEmail,
        totalKobo: o.totalKobo,
        paymentStatus: o.paymentStatus,
        fulfillmentStatus: o.fulfillmentStatus,
      }));
  }

  if (canProducts) {
    results.products = products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.variants.some((v) => v.sku.toLowerCase().includes(q))
      )
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        category: p.category,
        priceKobo: p.priceKobo,
        totalStock: p.variants.reduce((s, v) => s + v.stockQuantity, 0),
        isPublished: p.isPublished,
      }));
  }

  if (canCustomers) {
    const custMap = new Map<string, { name: string; email: string; phone: string }>();
    for (const o of orders) {
      const em = o.customerEmail.toLowerCase();
      if (!custMap.has(em)) {
        custMap.set(em, { name: o.customerName, email: em, phone: o.customerPhone });
      }
    }
    const turso = getTursoClient();
    const db = getDb();
    try {
      const rows = turso
        ? (await turso.execute('SELECT full_name, email, phone FROM customers')).rows
        : (db.prepare('SELECT full_name, email, phone FROM customers').all() as Array<Record<string, unknown>>);
      for (const r of rows) {
        const em = String(r.email).toLowerCase();
        if (!custMap.has(em)) {
          custMap.set(em, {
            name: String(r.full_name || 'Member'),
            email: em,
            phone: String(r.phone || ''),
          });
        }
      }
    } catch {}

    results.customers = Array.from(custMap.values())
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }

  if (canPayments) {
    results.transactions = orders
      .filter(
        (o) =>
          o.paymentReference &&
          (o.paymentReference.toLowerCase().includes(q) ||
            o.orderReference.toLowerCase().includes(q))
      )
      .slice(0, 6)
      .map((o) => ({
        orderReference: o.orderReference,
        paymentReference: o.paymentReference,
        totalKobo: o.totalKobo,
        paymentStatus: o.paymentStatus,
        channel: o.paymentChannel,
      }));
  }

  if (canPromos) {
    const promos = await getPromotionsAsync(false);
    results.promotions = promos
      .filter((p) => p.code.toLowerCase().includes(q) || p.title.toLowerCase().includes(q))
      .slice(0, 5)
      .map((p) => ({ id: p.id, code: p.code, title: p.title, isActive: p.isActive }));
  }

  if (canStaff) {
    const turso = getTursoClient();
    const db = getDb();
    try {
      const rows = turso
        ? (await turso.execute('SELECT id, name, email, role FROM admins')).rows
        : (db.prepare('SELECT id, name, email, role FROM admins').all() as Array<Record<string, unknown>>);
      results.staff = rows
        .map((r) => ({
          id: String(r.id),
          name: String(r.name),
          email: String(r.email),
          role: String(r.role),
        }))
        .filter((s) => s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q))
        .slice(0, 5);
    } catch {}
  }

  return NextResponse.json(results, { headers: { 'Cache-Control': 'no-store' } });
}
