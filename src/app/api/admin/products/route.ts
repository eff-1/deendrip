import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getDb, getProductsAsync } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { hasAdminPermission } from '@/lib/adminRbac';
import {
  ensureEnterpriseSchemaAsync,
  recordAdminAudit,
  recordInventoryMovementAsync,
} from '@/lib/enterpriseDb';
import {
  ensureCategoriesSchemaAsync,
  getCategoriesAsync,
  upsertCategoryAsync,
} from '@/lib/categories';
import { cleanPlainText } from '@/lib/sanitize';
import type { Category, ProductOrderType } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function loadProductExtendedMap(): Promise<Map<string, Record<string, unknown>>> {
  const map = new Map<string, Record<string, unknown>>();
  const turso = getTursoClient();
  const db = getDb();

  try {
    const rows = turso
      ? (await turso.execute(
          `SELECT id, short_description, collection, sku, compare_at_kobo, cost_kobo,
                  status, low_stock_threshold, seo_title, seo_description, tags_json, scheduled_publish_at
           FROM products`
        )).rows
      : (db
          .prepare(
            `SELECT id, short_description, collection, sku, compare_at_kobo, cost_kobo,
                    status, low_stock_threshold, seo_title, seo_description, tags_json, scheduled_publish_at
             FROM products`
          )
          .all() as Array<Record<string, unknown>>);

    for (const r of rows) {
      map.set(String(r.id), r as unknown as Record<string, unknown>);
    }
  } catch {}
  return map;
}

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'products.view');
  if (!g.ok) return g.response;

  await Promise.all([ensureEnterpriseSchemaAsync(), ensureCategoriesSchemaAsync()]);
  const { searchParams } = new URL(request.url);
  const category = (searchParams.get('category') || 'all') as Category | 'all';
  const publishedParam = searchParams.get('published');
  const publishedOnly = publishedParam === 'true';
  const searchQuery = searchParams.get('q') || undefined;

  const [baseProducts, extMap, categories] = await Promise.all([
    getProductsAsync({ category, publishedOnly, searchQuery }),
    loadProductExtendedMap(),
    getCategoriesAsync({ activeOnly: false }),
  ]);

  const canSeeCost = hasAdminPermission(g.admin, 'products.cost_view');

  const products = baseProducts.map((p) => {
    const ext = extMap.get(p.id) || {};
    let tags: string[] = [];
    try {
      if (ext.tags_json) tags = JSON.parse(String(ext.tags_json));
    } catch {}

    return {
      ...p,
      shortDescription: ext.short_description ? String(ext.short_description) : '',
      collection: ext.collection ? String(ext.collection) : 'AW-26 Core',
      sku: ext.sku ? String(ext.sku) : p.variants[0]?.sku?.split('-').slice(0, -1).join('-') || p.slug.toUpperCase(),
      compareAtKobo:
        ext.compare_at_kobo !== null && ext.compare_at_kobo !== undefined
          ? Number(ext.compare_at_kobo)
          : p.salePriceKobo && p.salePriceKobo > p.priceKobo
          ? p.salePriceKobo
          : null,
      costKobo: canSeeCost && ext.cost_kobo !== null && ext.cost_kobo !== undefined ? Number(ext.cost_kobo) : null,
      status: ext.status ? String(ext.status) : p.isPublished ? 'active' : 'draft',
      lowStockThreshold: ext.low_stock_threshold ? Number(ext.low_stock_threshold) : 5,
      seoTitle: ext.seo_title ? String(ext.seo_title) : '',
      seoDescription: ext.seo_description ? String(ext.seo_description) : '',
      tags: Array.isArray(tags) ? tags : [],
      scheduledPublishAt: ext.scheduled_publish_at ? String(ext.scheduled_publish_at) : null,
      orderType: p.orderType || p.details?.orderType || 'ready_stock',
      productionLeadTime: p.productionLeadTime || p.details?.productionLeadTime || '',
      customOrderNote: p.customOrderNote || p.details?.customOrderNote || '',
      allowCustomNote:
        p.allowCustomNote !== undefined
          ? p.allowCustomNote
          : p.details?.allowCustomNote !== undefined
          ? p.details.allowCustomNote
          : (p.orderType || p.details?.orderType) === 'custom_made',
    };
  });

  return NextResponse.json({ products, categories, canSeeCost }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'products.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid product payload.' }, { status: 400 });
    }

    const name = cleanPlainText(body.name, 140);
    const description = cleanPlainText(body.description || body.shortDescription || '', 4000);
    const shortDescription = cleanPlainText(body.shortDescription || '', 400);
    const category = String(body.category || 'tees').trim();
    const collection = cleanPlainText(body.collection || 'AW-26 Core', 80);
    const priceKobo = Math.round(Number(body.priceKobo || 0));
    const compareAtKobo =
      body.compareAtKobo !== null && body.compareAtKobo !== undefined && Number(body.compareAtKobo) > 0
        ? Math.round(Number(body.compareAtKobo))
        : null;
    const salePriceKobo =
      body.salePriceKobo !== null && body.salePriceKobo !== undefined && Number(body.salePriceKobo) > 0
        ? Math.round(Number(body.salePriceKobo))
        : null;
    const canEditCost = hasAdminPermission(g.admin, 'products.cost_view');
    const costKobo =
      canEditCost && body.costKobo !== null && body.costKobo !== undefined && Number(body.costKobo) >= 0
        ? Math.round(Number(body.costKobo))
        : null;

    const status = ['active', 'draft', 'archived', 'scheduled'].includes(String(body.status))
      ? String(body.status)
      : body.isPublished === false
      ? 'draft'
      : 'active';
    const isPublished = status === 'active' ? 1 : 0;
    const isFeatured = body.isFeatured ? 1 : 0;
    const isNewDrop = body.isNewDrop !== false ? 1 : 0;
    const lowStockThreshold = Math.max(1, Math.min(200, Math.round(Number(body.lowStockThreshold || 5))));
    const seoTitle = cleanPlainText(body.seoTitle || '', 120);
    const seoDescription = cleanPlainText(body.seoDescription || '', 300);
    const tags = Array.isArray(body.tags)
      ? body.tags.map((t: unknown) => cleanPlainText(t, 40)).filter(Boolean).slice(0, 15)
      : [];
    const scheduledPublishAt =
      typeof body.scheduledPublishAt === 'string' && body.scheduledPublishAt.trim()
        ? body.scheduledPublishAt.trim()
        : null;

    const cleanCategorySlug = category
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Product name must be at least 2 characters.' }, { status: 400 });
    }
    if (!cleanCategorySlug || cleanCategorySlug === 'all') {
      return NextResponse.json({ error: 'Invalid product category.' }, { status: 400 });
    }
    if (!Number.isFinite(priceKobo) || priceKobo < 10000) {
      return NextResponse.json({ error: 'Base price must be at least ₦100.' }, { status: 400 });
    }

    // Ensure custom category exists in store_categories if newly typed
    const existingCats = await getCategoriesAsync({ activeOnly: false });
    if (!existingCats.some((c) => c.slug === cleanCategorySlug)) {
      const prettyCatName = cleanCategorySlug
        .replace(/-/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
      await upsertCategoryAsync({
        slug: cleanCategorySlug,
        name: prettyCatName,
        sortOrder: existingCats.length + 1,
      });
    }

    const orderType: ProductOrderType =
      body.orderType === 'custom_made' || body.orderType === 'preorder'
        ? body.orderType
        : 'ready_stock';
    const productionLeadTime = cleanPlainText(body.productionLeadTime || '', 80);
    const customOrderNote = cleanPlainText(body.customOrderNote || '', 600);
    const allowCustomNote =
      body.allowCustomNote !== undefined
        ? Boolean(body.allowCustomNote)
        : orderType === 'custom_made';

    const mergedDetails = {
      ...(body.details && typeof body.details === 'object' ? body.details : {}),
      orderType,
      ...(productionLeadTime ? { productionLeadTime } : {}),
      ...(customOrderNote ? { customOrderNote } : {}),
      allowCustomNote,
    };

    const rawSlug = cleanPlainText(body.slug || name, 120)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || `drop-${Date.now()}`;

    const db = getDb();
    const turso = getTursoClient();

    // Ensure unique slug even on duplicate product names
    let slug = rawSlug;
    let suffix = 2;
    while (true) {
      const existsLocal = db.prepare('SELECT id FROM products WHERE slug = ? LIMIT 1').get(slug);
      let existsTurso = false;
      if (!existsLocal && turso) {
        const rs = await turso
          .execute({ sql: 'SELECT id FROM products WHERE slug = ? LIMIT 1', args: [slug] })
          .catch(() => ({ rows: [] }));
        existsTurso = rs.rows.length > 0;
      }
      if (!existsLocal && !existsTurso) break;
      slug = `${rawSlug}-${suffix++}`;
    }

    const id = `prod-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const baseSku =
      cleanPlainText(body.sku || '', 48).toUpperCase().replace(/[^A-Z0-9_-]/g, '') ||
      `DD-${slug.slice(0, 8).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    const detailsJson = JSON.stringify(mergedDetails);
    const tagsJson = JSON.stringify(tags);

    const imagesInput: Array<{
      imageUrl: string;
      altText: string;
      isPrimary: boolean;
      isAlternate: boolean;
      sortOrder: number;
    }> = Array.isArray(body.images)
      ? body.images
          .filter((img: unknown) => img && typeof img === 'object' && typeof (img as { imageUrl?: unknown }).imageUrl === 'string')
          .map((img: { imageUrl: string; altText?: string; isPrimary?: boolean; isAlternate?: boolean; sortOrder?: number }, idx: number) => ({
            imageUrl: img.imageUrl.trim(),
            altText: cleanPlainText(img.altText || `${name} photo ${idx + 1}`, 160),
            isPrimary: idx === 0 || Boolean(img.isPrimary),
            isAlternate: idx === 1 || Boolean(img.isAlternate),
            sortOrder: typeof img.sortOrder === 'number' ? img.sortOrder : idx,
          }))
      : [];

    // Ensure strictly one primary
    if (imagesInput.length > 0 && !imagesInput.some((i) => i.isPrimary)) {
      imagesInput[0].isPrimary = true;
    }

    const variantsInput: Array<{
      size: string;
      color?: string;
      stockQuantity: number;
      sku: string;
      priceOverrideKobo?: number | null;
      isAvailable?: boolean;
      imageUrl?: string | null;
    }> = Array.isArray(body.variants) && body.variants.length > 0
      ? body.variants.map(
          (
            v: {
              size?: string;
              color?: string;
              stockQuantity?: number;
              sku?: string;
              priceOverrideKobo?: number | null;
              isAvailable?: boolean;
              imageUrl?: string | null;
            },
            idx: number
          ) => {
            const size = cleanPlainText(v.size || 'L', 24) || 'L';
            const color = cleanPlainText(v.color || '', 40);
            const cleanSku =
              cleanPlainText(v.sku || '', 64).toUpperCase().replace(/[^A-Z0-9_-]/g, '') ||
              `${baseSku}-${size.replace(/\s+/g, '')}-${idx + 1}`;
            return {
              size,
              color: color || undefined,
              stockQuantity: Math.max(0, Math.round(Number(v.stockQuantity ?? 10))),
              sku: cleanSku,
              priceOverrideKobo:
                v.priceOverrideKobo !== null && v.priceOverrideKobo !== undefined && Number(v.priceOverrideKobo) > 0
                  ? Math.round(Number(v.priceOverrideKobo))
                  : null,
              isAvailable: v.isAvailable !== false,
              imageUrl: typeof v.imageUrl === 'string' && v.imageUrl.trim() ? v.imageUrl.trim() : null,
            };
          }
        )
      : [
          { size: 'M', stockQuantity: 10, sku: `${baseSku}-M`, isAvailable: true },
          { size: 'L', stockQuantity: 10, sku: `${baseSku}-L`, isAvailable: true },
        ];

    db.exec('BEGIN TRANSACTION;');
    try {
      db.prepare(`
        INSERT INTO products (
          id, slug, name, description, short_description, category, collection, sku,
          price_kobo, sale_price_kobo, compare_at_kobo, cost_kobo,
          is_published, is_featured, is_new_drop, status, low_stock_threshold,
          seo_title, seo_description, tags_json, scheduled_publish_at, details_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        slug,
        name,
        description,
        shortDescription,
        cleanCategorySlug,
        collection,
        baseSku,
        priceKobo,
        salePriceKobo,
        compareAtKobo,
        costKobo,
        isPublished,
        isFeatured,
        isNewDrop,
        status,
        lowStockThreshold,
        seoTitle,
        seoDescription,
        tagsJson,
        scheduledPublishAt,
        detailsJson,
        now,
        now
      );

      const insImg = db.prepare(`
        INSERT INTO product_images (id, product_id, image_url, alt_text, is_primary, is_alternate, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      imagesInput.forEach((img, idx) => {
        insImg.run(
          `img-${id}-${idx}`,
          id,
          img.imageUrl,
          img.altText,
          img.isPrimary ? 1 : 0,
          img.isAlternate ? 1 : 0,
          img.sortOrder
        );
      });

      const insVar = db.prepare(`
        INSERT INTO product_variants (id, product_id, size, color, stock_quantity, sku, price_override_kobo, is_available, image_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      variantsInput.forEach((v, idx) => {
        insVar.run(
          `var-${id}-${idx}`,
          id,
          v.size,
          v.color || null,
          v.stockQuantity,
          v.sku,
          v.priceOverrideKobo ?? null,
          v.isAvailable !== false ? 1 : 0,
          v.imageUrl || null
        );
      });

      db.exec('COMMIT;');
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }

    if (turso) {
      await turso.execute({
        sql: `INSERT OR REPLACE INTO products (
          id, slug, name, description, short_description, category, collection, sku,
          price_kobo, sale_price_kobo, compare_at_kobo, cost_kobo,
          is_published, is_featured, is_new_drop, status, low_stock_threshold,
          seo_title, seo_description, tags_json, scheduled_publish_at, details_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          slug,
          name,
          description,
          shortDescription,
          category,
          collection,
          baseSku,
          priceKobo,
          salePriceKobo,
          compareAtKobo,
          costKobo,
          isPublished,
          isFeatured,
          isNewDrop,
          status,
          lowStockThreshold,
          seoTitle,
          seoDescription,
          tagsJson,
          scheduledPublishAt,
          detailsJson,
          now,
          now,
        ],
      });

      for (let idx = 0; idx < imagesInput.length; idx++) {
        const img = imagesInput[idx];
        await turso.execute({
          sql: `INSERT OR REPLACE INTO product_images (id, product_id, image_url, alt_text, is_primary, is_alternate, sort_order)
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `img-${id}-${idx}`,
            id,
            img.imageUrl,
            img.altText,
            img.isPrimary ? 1 : 0,
            img.isAlternate ? 1 : 0,
            img.sortOrder,
          ],
        });
      }

      for (let idx = 0; idx < variantsInput.length; idx++) {
        const v = variantsInput[idx];
        await turso.execute({
          sql: `INSERT OR REPLACE INTO product_variants (id, product_id, size, color, stock_quantity, sku, price_override_kobo, is_available, image_url)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `var-${id}-${idx}`,
            id,
            v.size,
            v.color || null,
            v.stockQuantity,
            v.sku,
            v.priceOverrideKobo ?? null,
            v.isAvailable !== false ? 1 : 0,
            v.imageUrl || null,
          ],
        });
      }
    }

    for (let idx = 0; idx < variantsInput.length; idx++) {
      const v = variantsInput[idx];
      if (v.stockQuantity > 0) {
        await recordInventoryMovementAsync({
          productId: id,
          variantId: `var-${id}-${idx}`,
          sku: v.sku,
          productName: name,
          variantLabel: `${v.size}${v.color ? ` / ${v.color}` : ''}`,
          previousQty: 0,
          changeQty: v.stockQuantity,
          newQty: v.stockQuantity,
          reason: 'Initial stock creation',
          referenceType: 'product_create',
          referenceId: id,
          actorId: g.admin.id,
          actorName: g.admin.name,
        });
      }
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'CREATE_PRODUCT',
      resourceType: 'product',
      resourceId: id,
      detail: `${name} (${variantsInput.length} variants, status: ${status})`,
      after: { name, slug, priceKobo, status },
      ipAddress: g.ip,
    });

    const created = (await getProductsAsync({ publishedOnly: false })).find((p) => p.id === id);
    return NextResponse.json({ success: true, product: created }, { status: 201 });
  } catch (error) {
    console.error('Admin create product error:', error);
    return NextResponse.json({ error: 'Failed to create product.' }, { status: 500 });
  }
}
