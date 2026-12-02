import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getAllOrdersAsync, getDb } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { ensureEnterpriseSchemaAsync } from '@/lib/enterpriseDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'customers.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim().toLowerCase();
  const segmentFilter = (searchParams.get('segment') || 'all').toLowerCase();

  const orders = await getAllOrdersAsync({ limit: 500 });
  const turso = getTursoClient();
  const db = getDb();

  let regRows: Array<Record<string, unknown>> = [];
  let metaRows: Array<Record<string, unknown>> = [];

  try {
    if (turso) {
      const [cRes, mRes] = await Promise.all([
        turso.execute(
          `SELECT id, username, full_name, email, phone, street_address, city, state, auth_provider, locked_until, created_at
           FROM customers`
        ),
        turso.execute(`SELECT * FROM customer_profiles_meta`).catch(() => ({ rows: [] })),
      ]);
      regRows = cRes.rows as unknown as Array<Record<string, unknown>>;
      metaRows = mRes.rows as unknown as Array<Record<string, unknown>>;
    }
    if (regRows.length === 0) {
      regRows = db
        .prepare(
          `SELECT id, username, full_name, email, phone, street_address, city, state, auth_provider, locked_until, created_at
           FROM customers`
        )
        .all() as Array<Record<string, unknown>>;
    }
    if (metaRows.length === 0) {
      metaRows = db.prepare(`SELECT * FROM customer_profiles_meta`).all() as Array<Record<string, unknown>>;
    }
  } catch {}

  const metaMap = new Map<string, { notes: string; tags: string[]; isSuspended: boolean }>();
  for (const m of metaRows) {
    let tags: string[] = [];
    try {
      tags = JSON.parse(String(m.tags_json || '[]'));
    } catch {}
    metaMap.set(String(m.email).toLowerCase(), {
      notes: String(m.notes || ''),
      tags: Array.isArray(tags) ? tags : [],
      isSuspended: Number(m.is_suspended || 0) === 1,
    });
  }

  interface CrmCustomer {
    email: string;
    customerId: string | null;
    username: string | null;
    name: string;
    phone: string;
    city: string;
    state: string;
    streetAddress: string;
    isRegistered: boolean;
    authProvider: string | null;
    status: 'active' | 'suspended' | 'locked';
    totalOrders: number;
    paidOrders: number;
    totalSpentKobo: number;
    averageOrderKobo: number;
    lastOrderRef: string | null;
    lastOrderDate: string | null;
    registeredAt: string;
    segment: 'vip' | 'returning' | 'new' | 'registered_only' | 'suspended';
    tags: string[];
    notes: string;
  }

  const custMap = new Map<string, CrmCustomer>();

  for (const r of regRows) {
    const email = String(r.email).trim().toLowerCase();
    const meta = metaMap.get(email);
    const lockedUntil = r.locked_until ? Number(r.locked_until) : 0;
    const isLocked = lockedUntil > Date.now();
    const status: CrmCustomer['status'] = meta?.isSuspended
      ? 'suspended'
      : isLocked
      ? 'locked'
      : 'active';

    custMap.set(email, {
      email,
      customerId: String(r.id),
      username: r.username ? String(r.username) : null,
      name: String(r.full_name || 'Deen Drip Member'),
      phone: String(r.phone || ''),
      city: String(r.city || ''),
      state: String(r.state || ''),
      streetAddress: String(r.street_address || ''),
      isRegistered: true,
      authProvider: r.auth_provider ? String(r.auth_provider) : 'password',
      status,
      totalOrders: 0,
      paidOrders: 0,
      totalSpentKobo: 0,
      averageOrderKobo: 0,
      lastOrderRef: null,
      lastOrderDate: null,
      registeredAt: String(r.created_at || new Date().toISOString()),
      segment: status === 'suspended' ? 'suspended' : 'registered_only',
      tags: meta?.tags || [],
      notes: meta?.notes || '',
    });
  }

  for (const o of orders) {
    const email = o.customerEmail.trim().toLowerCase();
    const meta = metaMap.get(email);
    let entry = custMap.get(email);
    if (!entry) {
      entry = {
        email,
        customerId: o.customerId || null,
        username: null,
        name: o.customerName,
        phone: o.customerPhone,
        city: o.deliveryCity,
        state: o.deliveryState,
        streetAddress: o.deliveryAddress,
        isRegistered: false,
        authProvider: 'guest',
        status: meta?.isSuspended ? 'suspended' : 'active',
        totalOrders: 0,
        paidOrders: 0,
        totalSpentKobo: 0,
        averageOrderKobo: 0,
        lastOrderRef: null,
        lastOrderDate: null,
        registeredAt: o.createdAt,
        segment: meta?.isSuspended ? 'suspended' : 'new',
        tags: meta?.tags || [],
        notes: meta?.notes || '',
      };
      custMap.set(email, entry);
    }

    entry.totalOrders += 1;
    if (!entry.phone && o.customerPhone) entry.phone = o.customerPhone;
    if (!entry.city && o.deliveryCity) entry.city = o.deliveryCity;
    if (!entry.state && o.deliveryState) entry.state = o.deliveryState;
    if (!entry.streetAddress && o.deliveryAddress) entry.streetAddress = o.deliveryAddress;

    if (o.paymentStatus === 'paid') {
      entry.paidOrders += 1;
      entry.totalSpentKobo += o.totalKobo;
    }

    if (!entry.lastOrderDate || new Date(o.createdAt) > new Date(entry.lastOrderDate)) {
      entry.lastOrderDate = o.createdAt;
      entry.lastOrderRef = o.orderReference;
    }
    if (new Date(o.createdAt) < new Date(entry.registeredAt)) {
      entry.registeredAt = o.createdAt;
    }
  }

  let customers = Array.from(custMap.values()).map((c) => {
    const avg = c.paidOrders > 0 ? Math.round(c.totalSpentKobo / c.paidOrders) : 0;
    let segment: CrmCustomer['segment'] = c.segment;
    if (c.status === 'suspended') {
      segment = 'suspended';
    } else if (c.totalSpentKobo >= 10000000 || c.paidOrders >= 3) {
      segment = 'vip';
    } else if (c.paidOrders >= 2) {
      segment = 'returning';
    } else if (c.totalOrders >= 1) {
      segment = 'new';
    } else {
      segment = 'registered_only';
    }
    return { ...c, averageOrderKobo: avg, segment };
  });

  if (segmentFilter !== 'all') {
    customers = customers.filter((c) => c.segment === segmentFilter);
  }
  if (q) {
    customers = customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q)
    );
  }

  customers.sort((a, b) => b.totalSpentKobo - a.totalSpentKobo || b.totalOrders - a.totalOrders);

  return NextResponse.json(
    {
      customers,
      counts: {
        all: custMap.size,
        vip: Array.from(custMap.values()).filter((c) => c.totalSpentKobo >= 10000000).length,
        returning: Array.from(custMap.values()).filter((c) => c.paidOrders >= 2).length,
        registeredOnly: Array.from(custMap.values()).filter((c) => c.totalOrders === 0).length,
        suspended: Array.from(custMap.values()).filter((c) => c.status === 'suspended').length,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
