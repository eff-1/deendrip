import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getDb } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import {
  ensureEnterpriseSchemaAsync,
  getPromotionsAsync,
  recordAdminAudit,
} from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, ['discounts.manage', 'dashboard.view']);
  if (!g.ok) return g.response;

  const promotions = await getPromotionsAsync(false);
  return NextResponse.json({ promotions }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'discounts.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const code = cleanPlainText(body?.code || '', 24)
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    const title = cleanPlainText(body?.title || '', 120);
    const description = cleanPlainText(body?.description || '', 300);
    const discountType = ['percentage', 'fixed', 'free_shipping'].includes(String(body?.discountType))
      ? String(body.discountType)
      : 'percentage';
    const discountValue = Math.max(0, Math.round(Number(body?.discountValue || 0)));
    const minOrderKobo = Math.max(0, Math.round(Number(body?.minOrderKobo || 0)));
    const maxDiscountKobo =
      body?.maxDiscountKobo !== null && body?.maxDiscountKobo !== undefined && Number(body.maxDiscountKobo) > 0
        ? Math.round(Number(body.maxDiscountKobo))
        : null;
    const usageLimit =
      body?.usageLimit !== null && body?.usageLimit !== undefined && Number(body.usageLimit) > 0
        ? Math.round(Number(body.usageLimit))
        : null;
    const perCustomerLimit =
      body?.perCustomerLimit !== null &&
      body?.perCustomerLimit !== undefined &&
      Number(body.perCustomerLimit) > 0
        ? Math.round(Number(body.perCustomerLimit))
        : null;
    const appliesToCategories = Array.isArray(body?.appliesToCategories)
      ? body.appliesToCategories.map((c: unknown) => cleanPlainText(c, 40)).filter(Boolean)
      : [];
    const appliesToProducts = Array.isArray(body?.appliesToProducts)
      ? body.appliesToProducts.map((p: unknown) => cleanPlainText(p, 80)).filter(Boolean)
      : [];
    const lagosOnly = body?.lagosOnly ? 1 : 0;
    const campaignTag = cleanPlainText(body?.campaignTag || 'Limited Drop', 60);
    const startsAt = typeof body?.startsAt === 'string' && body.startsAt.trim() ? body.startsAt.trim() : null;
    const expiresAt = typeof body?.expiresAt === 'string' && body.expiresAt.trim() ? body.expiresAt.trim() : null;
    const isActive = body?.isActive !== false ? 1 : 0;

    if (!code || code.length < 3) {
      return NextResponse.json(
        { error: 'Promo code must be 3–24 uppercase letters/numbers.' },
        { status: 400 }
      );
    }
    if (!title) {
      return NextResponse.json({ error: 'Promotion title is required.' }, { status: 400 });
    }
    if (discountType === 'percentage' && (discountValue < 1 || discountValue > 90)) {
      return NextResponse.json({ error: 'Percentage discount must be between 1% and 90%.' }, { status: 400 });
    }
    if (discountType === 'fixed' && discountValue < 10000) {
      return NextResponse.json({ error: 'Fixed discount must be at least ₦100.' }, { status: 400 });
    }

    const db = getDb();
    const turso = getTursoClient();

    const dupLocal = db.prepare('SELECT id FROM promotions WHERE UPPER(code) = ?').get(code);
    if (dupLocal) {
      return NextResponse.json({ error: `Promo code "${code}" already exists.` }, { status: 409 });
    }

    const id = `promo-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO promotions (
        id, code, title, description, discount_type, discount_value, min_order_kobo,
        max_discount_kobo, usage_limit, per_customer_limit, used_count,
        applies_to_categories_json, applies_to_products_json, lagos_only, campaign_tag,
        starts_at, expires_at, is_active, revenue_generated_kobo, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
    `).run(
      id,
      code,
      title,
      description,
      discountType,
      discountValue,
      minOrderKobo,
      maxDiscountKobo,
      usageLimit,
      perCustomerLimit,
      JSON.stringify(appliesToCategories),
      JSON.stringify(appliesToProducts),
      lagosOnly,
      campaignTag,
      startsAt,
      expiresAt,
      isActive,
      g.admin.email,
      now,
      now
    );

    if (turso) {
      await turso.execute({
        sql: `INSERT INTO promotions (
          id, code, title, description, discount_type, discount_value, min_order_kobo,
          max_discount_kobo, usage_limit, per_customer_limit, used_count,
          applies_to_categories_json, applies_to_products_json, lagos_only, campaign_tag,
          starts_at, expires_at, is_active, revenue_generated_kobo, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        args: [
          id,
          code,
          title,
          description,
          discountType,
          discountValue,
          minOrderKobo,
          maxDiscountKobo,
          usageLimit,
          perCustomerLimit,
          JSON.stringify(appliesToCategories),
          JSON.stringify(appliesToProducts),
          lagosOnly,
          campaignTag,
          startsAt,
          expiresAt,
          isActive,
          g.admin.email,
          now,
          now,
        ],
      });
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'CREATE_PROMOTION',
      resourceType: 'promotion',
      resourceId: code,
      detail: `${title} (${discountType}: ${discountValue})`,
      ipAddress: g.ip,
    });

    const promotions = await getPromotionsAsync(false);
    return NextResponse.json({ success: true, promotions }, { status: 201 });
  } catch (error) {
    console.error('Create promo error:', error);
    return NextResponse.json({ error: 'Failed to create promo code.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const g = await guardAdmin(request, 'discounts.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Promotion ID is required.' }, { status: 400 });
    }

    const db = getDb();
    const turso = getTursoClient();
    const now = new Date().toISOString();

    const cols: string[] = [];
    const args: unknown[] = [];

    if (typeof body.title === 'string' && body.title.trim()) {
      cols.push('title = ?');
      args.push(cleanPlainText(body.title, 120));
    }
    if (typeof body.description === 'string') {
      cols.push('description = ?');
      args.push(cleanPlainText(body.description, 300));
    }
    if (['percentage', 'fixed', 'free_shipping'].includes(String(body.discountType))) {
      cols.push('discount_type = ?');
      args.push(String(body.discountType));
    }
    if (body.discountValue !== undefined) {
      cols.push('discount_value = ?');
      args.push(Math.max(0, Math.round(Number(body.discountValue))));
    }
    if (body.minOrderKobo !== undefined) {
      cols.push('min_order_kobo = ?');
      args.push(Math.max(0, Math.round(Number(body.minOrderKobo))));
    }
    if ('maxDiscountKobo' in body) {
      cols.push('max_discount_kobo = ?');
      args.push(body.maxDiscountKobo ? Math.round(Number(body.maxDiscountKobo)) : null);
    }
    if ('usageLimit' in body) {
      cols.push('usage_limit = ?');
      args.push(body.usageLimit ? Math.round(Number(body.usageLimit)) : null);
    }
    if ('perCustomerLimit' in body) {
      cols.push('per_customer_limit = ?');
      args.push(body.perCustomerLimit ? Math.round(Number(body.perCustomerLimit)) : null);
    }
    if (body.lagosOnly !== undefined) {
      cols.push('lagos_only = ?');
      args.push(body.lagosOnly ? 1 : 0);
    }
    if (typeof body.campaignTag === 'string') {
      cols.push('campaign_tag = ?');
      args.push(cleanPlainText(body.campaignTag, 60));
    }
    if ('startsAt' in body) {
      cols.push('starts_at = ?');
      args.push(body.startsAt ? String(body.startsAt) : null);
    }
    if ('expiresAt' in body) {
      cols.push('expires_at = ?');
      args.push(body.expiresAt ? String(body.expiresAt) : null);
    }
    if (body.isActive !== undefined) {
      cols.push('is_active = ?');
      args.push(body.isActive ? 1 : 0);
    }
    if (Array.isArray(body.appliesToCategories)) {
      cols.push('applies_to_categories_json = ?');
      args.push(JSON.stringify(body.appliesToCategories));
    }
    if (Array.isArray(body.appliesToProducts)) {
      cols.push('applies_to_products_json = ?');
      args.push(JSON.stringify(body.appliesToProducts));
    }

    if (cols.length === 0) {
      return NextResponse.json({ error: 'No fields to update.' }, { status: 400 });
    }

    cols.push('updated_at = ?');
    args.push(now, id);
    const sql = `UPDATE promotions SET ${cols.join(', ')} WHERE id = ?`;
    db.prepare(sql).run(...(args as (string | number | null)[]));
    if (turso) {
      await turso.execute({ sql, args: args as (string | number | null)[] });
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'UPDATE_PROMOTION',
      resourceType: 'promotion',
      resourceId: id,
      detail: body.isActive !== undefined ? `Active=${Boolean(body.isActive)}` : 'Updated promotion rules',
      ipAddress: g.ip,
    });

    const promotions = await getPromotionsAsync(false);
    return NextResponse.json({ success: true, promotions });
  } catch (error) {
    console.error('Update promo error:', error);
    return NextResponse.json({ error: 'Failed to update promotion.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const g = await guardAdmin(request, 'discounts.manage');
  if (!g.ok) return g.response;

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get('id') || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'Promotion ID required.' }, { status: 400 });
  }

  const db = getDb();
  const turso = getTursoClient();
  db.prepare('DELETE FROM promotions WHERE id = ?').run(id);
  if (turso) {
    await turso.execute({ sql: 'DELETE FROM promotions WHERE id = ?', args: [id] });
  }

  await recordAdminAudit({
    adminId: g.admin.id,
    adminEmail: g.admin.email,
    actorRole: g.admin.role,
    action: 'DELETE_PROMOTION',
    resourceType: 'promotion',
    resourceId: id,
    ipAddress: g.ip,
  });

  const promotions = await getPromotionsAsync(false);
  return NextResponse.json({ success: true, promotions });
}
