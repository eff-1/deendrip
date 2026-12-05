import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getDb, getProductsAsync, deleteProductAsync } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { hasAdminPermission } from '@/lib/adminRbac';
import {
  ensureEnterpriseSchemaAsync,
  recordAdminAudit,
  recordInventoryMovementAsync,
} from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const g = await guardAdmin(request, 'products.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { id } = await context.params;
  const products = await getProductsAsync({ publishedOnly: false });
  const product = products.find((p) => p.id === id);

  if (!product) {
    return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
  }

  return NextResponse.json({ product });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const g = await guardAdmin(request, 'products.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { id } = await context.params;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid update payload.' }, { status: 400 });
    }

    const existingList = await getProductsAsync({ publishedOnly: false });
    const existing = existingList.find((p) => p.id === id);
    if (!existing) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    const db = getDb();
    const turso = getTursoClient();
    const now = new Date().toISOString();

    const setCols: string[] = [];
    const args: unknown[] = [];

    if (typeof body.name === 'string' && body.name.trim()) {
      setCols.push('name = ?');
      args.push(cleanPlainText(body.name, 140));
    }
    if (typeof body.slug === 'string' && body.slug.trim()) {
      const nextSlug = cleanPlainText(body.slug, 120)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-');
      if (nextSlug) {
        setCols.push('slug = ?');
        args.push(nextSlug);
      }
    }
    if (typeof body.description === 'string') {
      setCols.push('description = ?');
      args.push(cleanPlainText(body.description, 4000));
    }
    if (typeof body.shortDescription === 'string') {
      setCols.push('short_description = ?');
      args.push(cleanPlainText(body.shortDescription, 400));
    }
    if (typeof body.category === 'string' && body.category.trim()) {
      setCols.push('category = ?');
      args.push(cleanPlainText(body.category, 60));
    }
    if (typeof body.collection === 'string') {
      setCols.push('collection = ?');
      args.push(cleanPlainText(body.collection, 80));
    }
    if (typeof body.sku === 'string') {
      setCols.push('sku = ?');
      args.push(cleanPlainText(body.sku, 60).toUpperCase());
    }
    if (body.priceKobo !== undefined && Number(body.priceKobo) >= 10000) {
      setCols.push('price_kobo = ?');
      args.push(Math.round(Number(body.priceKobo)));
    }
    if ('salePriceKobo' in body) {
      setCols.push('sale_price_kobo = ?');
      args.push(
        body.salePriceKobo !== null && Number(body.salePriceKobo) > 0
          ? Math.round(Number(body.salePriceKobo))
          : null
      );
    }
    if ('compareAtKobo' in body) {
      setCols.push('compare_at_kobo = ?');
      args.push(
        body.compareAtKobo !== null && Number(body.compareAtKobo) > 0
          ? Math.round(Number(body.compareAtKobo))
          : null
      );
    }
    if ('costKobo' in body && hasAdminPermission(g.admin, 'products.cost_view')) {
      setCols.push('cost_kobo = ?');
      args.push(
        body.costKobo !== null && Number(body.costKobo) >= 0
          ? Math.round(Number(body.costKobo))
          : null
      );
    }

    if (typeof body.status === 'string' && ['active', 'draft', 'archived', 'scheduled'].includes(body.status)) {
      setCols.push('status = ?');
      args.push(body.status);
      setCols.push('is_published = ?');
      args.push(body.status === 'active' ? 1 : 0);
    } else if (body.isPublished !== undefined) {
      setCols.push('is_published = ?');
      args.push(body.isPublished ? 1 : 0);
      setCols.push('status = ?');
      args.push(body.isPublished ? 'active' : 'draft');
    }

    if (body.isFeatured !== undefined) {
      setCols.push('is_featured = ?');
      args.push(body.isFeatured ? 1 : 0);
    }
    if (body.isNewDrop !== undefined) {
      setCols.push('is_new_drop = ?');
      args.push(body.isNewDrop ? 1 : 0);
    }
    if (body.lowStockThreshold !== undefined) {
      setCols.push('low_stock_threshold = ?');
      args.push(Math.max(1, Math.min(200, Math.round(Number(body.lowStockThreshold)))));
    }
    if (typeof body.seoTitle === 'string') {
      setCols.push('seo_title = ?');
      args.push(cleanPlainText(body.seoTitle, 120));
    }
    if (typeof body.seoDescription === 'string') {
      setCols.push('seo_description = ?');
      args.push(cleanPlainText(body.seoDescription, 300));
    }
    if (Array.isArray(body.tags)) {
      const cleanTags = body.tags.map((t: unknown) => cleanPlainText(t, 40)).filter(Boolean).slice(0, 15);
      setCols.push('tags_json = ?');
      args.push(JSON.stringify(cleanTags));
    }
    if ('scheduledPublishAt' in body) {
      setCols.push('scheduled_publish_at = ?');
      args.push(typeof body.scheduledPublishAt === 'string' && body.scheduledPublishAt.trim() ? body.scheduledPublishAt.trim() : null);
    }
    if (
      body.details !== undefined ||
      body.orderType !== undefined ||
      body.productionLeadTime !== undefined ||
      body.customOrderNote !== undefined ||
      body.allowCustomNote !== undefined
    ) {
      const baseDetails = {
        ...(existing.details || {}),
        ...(body.details && typeof body.details === 'object' ? body.details : {}),
      };
      if (body.orderType !== undefined) {
        baseDetails.orderType =
          body.orderType === 'custom_made' || body.orderType === 'preorder'
            ? body.orderType
            : 'ready_stock';
      }
      if (body.productionLeadTime !== undefined) {
        baseDetails.productionLeadTime = cleanPlainText(body.productionLeadTime, 80);
      }
      if (body.customOrderNote !== undefined) {
        baseDetails.customOrderNote = cleanPlainText(body.customOrderNote, 600);
      }
      if (body.allowCustomNote !== undefined) {
        baseDetails.allowCustomNote = Boolean(body.allowCustomNote);
      }
      setCols.push('details_json = ?');
      args.push(JSON.stringify(baseDetails));
    }

    if (setCols.length > 0) {
      setCols.push('updated_at = ?');
      args.push(now, id);
      const sql = `UPDATE products SET ${setCols.join(', ')} WHERE id = ?`;
      db.prepare(sql).run(...(args as (string | number | null)[]));
      if (turso) {
        await turso.execute({ sql, args: args as (string | number | null)[] });
      }
    }

    // FULL IMAGES REPLACEMENT WHEN `images` IS PROVIDED
    if (Array.isArray(body.images)) {
      const cleanImgs = body.images
        .filter((img: unknown) => img && typeof img === 'object' && typeof (img as { imageUrl?: unknown }).imageUrl === 'string' && (img as { imageUrl: string }).imageUrl.trim())
        .map((img: { id?: string; imageUrl: string; altText?: string; isPrimary?: boolean; isAlternate?: boolean; sortOrder?: number }, idx: number) => ({
          id: img.id && !String(img.id).startsWith('temp-') ? String(img.id) : `img-${id}-${Date.now()}-${idx}`,
          imageUrl: img.imageUrl.trim(),
          altText: cleanPlainText(img.altText || `${existing.name} photo ${idx + 1}`, 160),
          isPrimary: Boolean(img.isPrimary),
          isAlternate: Boolean(img.isAlternate),
          sortOrder: idx,
        }));

      if (cleanImgs.length > 0 && !cleanImgs.some((i: { isPrimary: boolean }) => i.isPrimary)) {
        cleanImgs[0].isPrimary = true;
      }

      try {
        db.prepare('DELETE FROM product_images WHERE product_id = ?').run(id);
        const insImg = db.prepare(
          `INSERT INTO product_images (id, product_id, image_url, alt_text, is_primary, is_alternate, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        for (const img of cleanImgs) {
          insImg.run(img.id, id, img.imageUrl, img.altText, img.isPrimary ? 1 : 0, img.isAlternate ? 1 : 0, img.sortOrder);
        }
      } catch (localImgErr) {
        if (!turso) throw localImgErr;
      }

      if (turso) {
        await turso.execute({ sql: 'DELETE FROM product_images WHERE product_id = ?', args: [id] });
        for (const img of cleanImgs) {
          await turso.execute({
            sql: `INSERT INTO product_images (id, product_id, image_url, alt_text, is_primary, is_alternate, sort_order)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [img.id, id, img.imageUrl, img.altText, img.isPrimary ? 1 : 0, img.isAlternate ? 1 : 0, img.sortOrder],
          });
        }
      }
    }

    // FULL VARIANTS UPSERT / DELETE WHEN `variants` IS PROVIDED
    if (Array.isArray(body.variants) && body.variants.length > 0) {
      const incomingIds = new Set<string>();
      const prevMap = new Map(existing.variants.map((v) => [v.id, v]));

      const prepared = body.variants.map(
        (
          v: {
            id?: string;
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
          const vid =
            v.id && prevMap.has(String(v.id))
              ? String(v.id)
              : `var-${id}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}-${idx}`;
          incomingIds.add(vid);
          const size = cleanPlainText(v.size || 'L', 24) || 'L';
          const color = cleanPlainText(v.color || '', 40);
          const sku =
            cleanPlainText(v.sku || '', 64).toUpperCase().replace(/[^A-Z0-9_-]/g, '') ||
            `${existing.slug.slice(0, 8).toUpperCase()}-${size.replace(/\s+/g, '')}-${idx + 1}`;
          return {
            id: vid,
            size,
            color: color || null,
            stockQuantity: Math.max(0, Math.round(Number(v.stockQuantity ?? 0))),
            sku,
            priceOverrideKobo:
              v.priceOverrideKobo !== null && v.priceOverrideKobo !== undefined && Number(v.priceOverrideKobo) > 0
                ? Math.round(Number(v.priceOverrideKobo))
                : null,
            isAvailable: v.isAvailable !== false ? 1 : 0,
            imageUrl: typeof v.imageUrl === 'string' && v.imageUrl.trim() ? v.imageUrl.trim() : null,
          };
        }
      );

      // Delete variants removed in drawer (if referenced by past records, disable & zero stock cleanly)
      for (const oldVar of existing.variants) {
        if (!incomingIds.has(oldVar.id)) {
          try {
            db.prepare('DELETE FROM product_variants WHERE id = ?').run(oldVar.id);
          } catch {
            db.prepare('UPDATE product_variants SET stock_quantity = 0, is_available = 0 WHERE id = ?').run(oldVar.id);
          }
          if (turso) {
            try {
              await turso.execute({ sql: 'DELETE FROM product_variants WHERE id = ?', args: [oldVar.id] });
            } catch {
              await turso.execute({
                sql: 'UPDATE product_variants SET stock_quantity = 0, is_available = 0 WHERE id = ?',
                args: [oldVar.id],
              });
            }
          }
        }
      }

      const upsertVar = db.prepare(`
        INSERT INTO product_variants (id, product_id, size, color, stock_quantity, sku, price_override_kobo, is_available, image_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          size = excluded.size,
          color = excluded.color,
          stock_quantity = excluded.stock_quantity,
          sku = excluded.sku,
          price_override_kobo = excluded.price_override_kobo,
          is_available = excluded.is_available,
          image_url = excluded.image_url
      `);

      for (const v of prepared) {
        try {
          upsertVar.run(v.id, id, v.size, v.color, v.stockQuantity, v.sku, v.priceOverrideKobo, v.isAvailable, v.imageUrl);
        } catch (localVarErr) {
          if (!turso) throw localVarErr;
        }
        if (turso) {
          await turso.execute({
            sql: `INSERT INTO product_variants (id, product_id, size, color, stock_quantity, sku, price_override_kobo, is_available, image_url)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(id) DO UPDATE SET
                    size = excluded.size,
                    color = excluded.color,
                    stock_quantity = excluded.stock_quantity,
                    sku = excluded.sku,
                    price_override_kobo = excluded.price_override_kobo,
                    is_available = excluded.is_available,
                    image_url = excluded.image_url`,
            args: [v.id, id, v.size, v.color, v.stockQuantity, v.sku, v.priceOverrideKobo, v.isAvailable, v.imageUrl],
          });
        }

        const prevQty = prevMap.get(v.id)?.stockQuantity ?? 0;
        if (prevQty !== v.stockQuantity) {
          await recordInventoryMovementAsync({
            productId: id,
            variantId: v.id,
            sku: v.sku,
            productName: typeof body.name === 'string' ? body.name : existing.name,
            variantLabel: `${v.size}${v.color ? ` / ${v.color}` : ''}`,
            previousQty: prevQty,
            changeQty: v.stockQuantity - prevQty,
            newQty: v.stockQuantity,
            reason: prevMap.has(v.id) ? 'Product editor stock update' : 'New variant added',
            referenceType: 'product_edit',
            referenceId: id,
            actorId: g.admin.id,
            actorName: g.admin.name,
          });
        }
      }
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action:
        body.priceKobo !== undefined && Number(body.priceKobo) !== existing.priceKobo
          ? 'PRICE_CHANGED'
          : 'UPDATE_PRODUCT',
      resourceType: 'product',
      resourceId: id,
      detail: `Updated ${existing.name}`,
      before: { priceKobo: existing.priceKobo, isPublished: existing.isPublished },
      after: { priceKobo: body.priceKobo ?? existing.priceKobo, status: body.status },
      ipAddress: g.ip,
    });

    const refreshed = (await getProductsAsync({ publishedOnly: false })).find((p) => p.id === id);
    return NextResponse.json({ success: true, product: refreshed });
  } catch (error) {
    console.error('Admin PATCH product error:', error);
    const raw = error instanceof Error ? error.message : String(error || '');
    let friendly = 'Could not save product changes.';
    if (/products\.slug/i.test(raw)) {
      friendly = 'A product with this URL slug already exists. Change the slug and try again.';
    } else if (/product_variants\.sku|sku/i.test(raw) && /unique|constraint/i.test(raw)) {
      friendly = 'Duplicate variant SKU found. Give each size/variant a unique SKU and save again.';
    } else if (/foreign key/i.test(raw)) {
      friendly = 'This variant is linked to existing orders and cannot be removed directly. Set its stock to 0 instead.';
    } else if (raw) {
      friendly = `Update failed: ${raw.slice(0, 140)}`;
    }
    return NextResponse.json({ error: friendly }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const g = await guardAdmin(request, 'products.delete');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { id } = await context.params;
  const products = await getProductsAsync({ publishedOnly: false });
  const existing = products.find((p) => p.id === id);

  if (!existing) {
    return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
  }

  // Safeguard order history: avoid breaking order references when past orders contain this product
  const turso = getTursoClient();
  let orderCount = 0;
  try {
    if (turso) {
      const res = await turso.execute({
        sql: 'SELECT COUNT(*) AS cnt FROM order_items WHERE product_id = ?',
        args: [id],
      });
      orderCount = Number(res.rows[0]?.cnt || 0);
    } else {
      const db = getDb();
      const row = db
        .prepare('SELECT COUNT(*) AS cnt FROM order_items WHERE product_id = ?')
        .get(id) as { cnt?: number } | undefined;
      orderCount = Number(row?.cnt || 0);
    }
  } catch {
    orderCount = 0;
  }

  if (orderCount > 0) {
    return NextResponse.json(
      {
        error: `"${existing.name}" appears in ${orderCount} recorded order item(s). Archive it instead of permanently deleting so order history stays intact.`,
        hasOrderHistory: true,
        orderCount,
      },
      { status: 409 }
    );
  }

  await deleteProductAsync(id);
  await recordAdminAudit({
    adminId: g.admin.id,
    adminEmail: g.admin.email,
    actorRole: g.admin.role,
    action: 'DELETE_PRODUCT',
    resourceType: 'product',
    resourceId: id,
    detail: `Permanently deleted "${existing.name}"`,
    before: { name: existing.name, slug: existing.slug, priceKobo: existing.priceKobo },
    ipAddress: g.ip,
  });

  return NextResponse.json({ success: true, deletedId: id });
}
