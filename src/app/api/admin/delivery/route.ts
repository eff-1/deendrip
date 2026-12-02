import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getAllDeliveryZones, getDb } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import {
  ensureEnterpriseSchemaAsync,
  getStoreSettingsAsync,
  recordAdminAudit,
  upsertStoreSettingsAsync,
} from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

async function loadAllZones() {
  await ensureEnterpriseSchemaAsync();
  const turso = getTursoClient();
  const db = getDb();

  if (turso) {
    try {
      const rs = await turso.execute('SELECT * FROM delivery_zones ORDER BY sort_order ASC');
      if (rs.rows.length > 0) {
        return rs.rows.map((z) => ({
          id: String(z.id),
          zoneName: String(z.zone_name),
          stateMatch: String(z.state_match),
          feeKobo: Number(z.fee_kobo || 0),
          freeThresholdKobo:
            z.free_threshold_kobo !== null && z.free_threshold_kobo !== undefined
              ? Number(z.free_threshold_kobo)
              : null,
          estimatedWindow: z.estimated_window ? String(z.estimated_window) : '2–4 Business Days',
          deliveryMethod: z.delivery_method ? String(z.delivery_method) : 'Tracked Doorstep Courier',
          isActive: Number(z.is_active ?? 1) === 1,
          sortOrder: Number(z.sort_order || 0),
        }));
      }
    } catch {}
  }

  const rows = db.prepare('SELECT * FROM delivery_zones ORDER BY sort_order ASC').all() as Array<Record<string, unknown>>;
  return rows.map((z) => ({
    id: String(z.id),
    zoneName: String(z.zone_name),
    stateMatch: String(z.state_match),
    feeKobo: Number(z.fee_kobo || 0),
    freeThresholdKobo:
      z.free_threshold_kobo !== null && z.free_threshold_kobo !== undefined
        ? Number(z.free_threshold_kobo)
        : null,
    estimatedWindow: z.estimated_window ? String(z.estimated_window) : '2–4 Business Days',
    deliveryMethod: z.delivery_method ? String(z.delivery_method) : 'Tracked Doorstep Courier',
    isActive: Number(z.is_active ?? 1) === 1,
    sortOrder: Number(z.sort_order || 0),
  }));
}

export async function GET(request: Request) {
  const g = await guardAdmin(request, ['shipping.manage', 'orders.view']);
  if (!g.ok) return g.response;

  const [zones, settings] = await Promise.all([loadAllZones(), getStoreSettingsAsync()]);
  return NextResponse.json(
    {
      zones: zones.length > 0 ? zones : getAllDeliveryZones(),
      freeShippingThresholdKobo: Number(settings.free_shipping_threshold_kobo || 12000000),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(request: Request) {
  const g = await guardAdmin(request, 'shipping.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    if (!body) return NextResponse.json({ error: 'Invalid shipping update payload.' }, { status: 400 });

    // Optional update to global free shipping threshold
    if (body.freeShippingThresholdKobo !== undefined) {
      const thresh = Math.max(0, Math.round(Number(body.freeShippingThresholdKobo)));
      await upsertStoreSettingsAsync({ free_shipping_threshold_kobo: String(thresh) });
      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'UPDATE_FREE_SHIPPING_THRESHOLD',
        resourceType: 'shipping',
        detail: `Global threshold set to ₦${Math.round(thresh / 100).toLocaleString()}`,
        ipAddress: g.ip,
      });
    }

    if (body.id) {
      const id = String(body.id).trim();
      const db = getDb();
      const turso = getTursoClient();
      const now = new Date().toISOString();

      const cols: string[] = [];
      const args: unknown[] = [];

      if (typeof body.zoneName === 'string' && body.zoneName.trim()) {
        cols.push('zone_name = ?');
        args.push(cleanPlainText(body.zoneName, 120));
      }
      if (typeof body.stateMatch === 'string') {
        cols.push('state_match = ?');
        args.push(cleanPlainText(body.stateMatch, 220));
      }
      if (body.feeKobo !== undefined) {
        cols.push('fee_kobo = ?');
        args.push(Math.max(0, Math.round(Number(body.feeKobo))));
      }
      if ('freeThresholdKobo' in body) {
        cols.push('free_threshold_kobo = ?');
        args.push(
          body.freeThresholdKobo !== null && body.freeThresholdKobo !== ''
            ? Math.max(0, Math.round(Number(body.freeThresholdKobo)))
            : null
        );
      }
      if (typeof body.estimatedWindow === 'string') {
        cols.push('estimated_window = ?');
        args.push(cleanPlainText(body.estimatedWindow, 80));
      }
      if (typeof body.deliveryMethod === 'string') {
        cols.push('delivery_method = ?');
        args.push(cleanPlainText(body.deliveryMethod, 100));
      }
      if (body.isActive !== undefined) {
        cols.push('is_active = ?');
        args.push(body.isActive ? 1 : 0);
      }

      if (cols.length > 0) {
        cols.push('updated_at = ?');
        args.push(now, id);
        const sql = `UPDATE delivery_zones SET ${cols.join(', ')} WHERE id = ?`;
        db.prepare(sql).run(...(args as (string | number | null)[]));
        if (turso) {
          await turso.execute({ sql, args: args as (string | number | null)[] });
        }

        await recordAdminAudit({
          adminId: g.admin.id,
          adminEmail: g.admin.email,
          actorRole: g.admin.role,
          action: 'UPDATE_DELIVERY_ZONE',
          resourceType: 'delivery_zone',
          resourceId: id,
          detail: `Updated shipping rate / delivery settings`,
          ipAddress: g.ip,
        });
      }
    }

    const zones = await loadAllZones();
    const settings = await getStoreSettingsAsync();
    return NextResponse.json({
      success: true,
      zones,
      freeShippingThresholdKobo: Number(settings.free_shipping_threshold_kobo || 12000000),
    });
  } catch (error) {
    console.error('Delivery PATCH error:', error);
    return NextResponse.json({ error: 'Failed to update delivery configuration.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'shipping.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const zoneName = cleanPlainText(body?.zoneName || '', 120);
    const stateMatch = cleanPlainText(body?.stateMatch || '', 220);
    const feeKobo = Math.max(0, Math.round(Number(body?.feeKobo || 0)));
    const freeThresholdKobo =
      body?.freeThresholdKobo ? Math.max(0, Math.round(Number(body.freeThresholdKobo))) : null;
    const estimatedWindow = cleanPlainText(body?.estimatedWindow || '2–4 Business Days', 80);
    const deliveryMethod = cleanPlainText(body?.deliveryMethod || 'Tracked Doorstep Courier', 100);

    if (!zoneName || !stateMatch) {
      return NextResponse.json({ error: 'Zone name and state/area coverage are required.' }, { status: 400 });
    }

    const id = `zone-${Date.now()}`;
    const now = new Date().toISOString();
    const db = getDb();
    const turso = getTursoClient();

    db.prepare(`
      INSERT INTO delivery_zones (id, zone_name, state_match, fee_kobo, free_threshold_kobo, estimated_window, delivery_method, is_active, sort_order, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 20, ?)
    `).run(id, zoneName, stateMatch, feeKobo, freeThresholdKobo, estimatedWindow, deliveryMethod, now);

    if (turso) {
      await turso.execute({
        sql: `INSERT INTO delivery_zones (id, zone_name, state_match, fee_kobo, free_threshold_kobo, estimated_window, delivery_method, is_active, sort_order, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 1, 20, ?)`,
        args: [id, zoneName, stateMatch, feeKobo, freeThresholdKobo, estimatedWindow, deliveryMethod, now],
      });
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'CREATE_DELIVERY_ZONE',
      resourceType: 'delivery_zone',
      resourceId: id,
      detail: `${zoneName} (₦${Math.round(feeKobo / 100).toLocaleString()})`,
      ipAddress: g.ip,
    });

    const zones = await loadAllZones();
    return NextResponse.json({ success: true, zones }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Failed to create delivery zone.' }, { status: 500 });
  }
}
