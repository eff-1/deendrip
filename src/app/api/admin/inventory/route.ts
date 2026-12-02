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
import { cleanPlainText } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'inventory.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const products = await getProductsAsync({ publishedOnly: false });
  const canSeeCost = hasAdminPermission(g.admin, 'products.cost_view');
  const turso = getTursoClient();
  const db = getDb();

  // Pull product cost/thresholds + reserved counts + recent movement history
  const prodCostMap = new Map<string, { costKobo: number | null; lowStockThreshold: number }>();
  const varMetaMap = new Map<string, { reservedQty: number; lowStockThreshold: number }>();
  let movements: Array<Record<string, unknown>> = [];

  try {
    const prodRows = turso
      ? (await turso.execute('SELECT id, cost_kobo, low_stock_threshold FROM products')).rows
      : (db.prepare('SELECT id, cost_kobo, low_stock_threshold FROM products').all() as Array<Record<string, unknown>>);
    for (const r of prodRows) {
      prodCostMap.set(String(r.id), {
        costKobo: canSeeCost && r.cost_kobo ? Number(r.cost_kobo) : null,
        lowStockThreshold: Number(r.low_stock_threshold || 5),
      });
    }

    const varRows = turso
      ? (await turso.execute('SELECT id, reserved_quantity, low_stock_threshold FROM product_variants')).rows
      : (db.prepare('SELECT id, reserved_quantity, low_stock_threshold FROM product_variants').all() as Array<Record<string, unknown>>);
    for (const r of varRows) {
      varMetaMap.set(String(r.id), {
        reservedQty: Number(r.reserved_quantity || 0),
        lowStockThreshold: Number(r.low_stock_threshold || 3),
      });
    }

    const movRows = turso
      ? (await turso.execute('SELECT * FROM inventory_movements ORDER BY created_at DESC LIMIT 80')).rows
      : (db
          .prepare('SELECT * FROM inventory_movements ORDER BY created_at DESC LIMIT 80')
          .all() as Array<Record<string, unknown>>);

    movements = movRows.map((m) => ({
      id: String(m.id),
      productId: String(m.product_id),
      variantId: String(m.variant_id),
      sku: String(m.sku),
      productName: String(m.product_name),
      variantLabel: String(m.variant_label),
      previousQty: Number(m.previous_qty || 0),
      changeQty: Number(m.change_qty || 0),
      newQty: Number(m.new_qty || 0),
      reason: String(m.reason || ''),
      actorName: String(m.actor_name || 'System'),
      createdAt: String(m.created_at || ''),
    }));
  } catch {}

  let totalUnits = 0;
  let totalRetailValuationKobo = 0;
  let totalCostValuationKobo = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  const variants: Array<Record<string, unknown>> = [];

  for (const p of products) {
    const pMeta = prodCostMap.get(p.id);
    const img = p.images.find((i) => i.isPrimary)?.imageUrl || p.images[0]?.imageUrl || null;
    for (const v of p.variants) {
      const vMeta = varMetaMap.get(v.id);
      const threshold = vMeta?.lowStockThreshold ?? 3;
      const reservedQty = vMeta?.reservedQty ?? 0;
      const unitRetail = v.priceOverrideKobo ?? p.priceKobo;

      totalUnits += v.stockQuantity;
      totalRetailValuationKobo += v.stockQuantity * unitRetail;
      if (pMeta?.costKobo) {
        totalCostValuationKobo += v.stockQuantity * pMeta.costKobo;
      }

      if (v.stockQuantity <= 0) outOfStockCount++;
      else if (v.stockQuantity <= threshold) lowStockCount++;

      variants.push({
        variantId: v.id,
        productId: p.id,
        productName: p.name,
        category: p.category,
        imageUrl: img,
        size: v.size,
        color: v.color || null,
        sku: v.sku,
        stockQuantity: v.stockQuantity,
        reservedQuantity: reservedQty,
        lowStockThreshold: threshold,
        unitPriceKobo: unitRetail,
        costKobo: pMeta?.costKobo ?? null,
        status:
          v.stockQuantity <= 0
            ? 'out_of_stock'
            : v.stockQuantity <= threshold
            ? 'low_stock'
            : 'in_stock',
      });
    }
  }

  return NextResponse.json(
    {
      variants,
      movements,
      summary: {
        totalVariants: variants.length,
        totalUnits,
        lowStockCount,
        outOfStockCount,
        totalRetailValuationKobo,
        totalCostValuationKobo: canSeeCost ? totalCostValuationKobo : null,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'inventory.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const adjustments: Array<{
      variantId: string;
      newQuantity?: number;
      delta?: number;
      lowStockThreshold?: number;
    }> = Array.isArray(body?.adjustments)
      ? body.adjustments
      : body?.variantId
      ? [
          {
            variantId: String(body.variantId),
            newQuantity: body.newQuantity !== undefined ? Number(body.newQuantity) : undefined,
            delta: body.delta !== undefined ? Number(body.delta) : undefined,
            lowStockThreshold:
              body.lowStockThreshold !== undefined ? Number(body.lowStockThreshold) : undefined,
          },
        ]
      : [];

    const reason = cleanPlainText(body?.reason || 'Manual stock adjustment', 140) || 'Manual stock adjustment';
    if (adjustments.length === 0) {
      return NextResponse.json({ error: 'No variant adjustments supplied.' }, { status: 400 });
    }

    const db = getDb();
    const turso = getTursoClient();
    const products = await getProductsAsync({ publishedOnly: false });
    const variantLookup = new Map<
      string,
      { productId: string; productName: string; sku: string; size: string; color?: string; currentStock: number }
    >();
    for (const p of products) {
      for (const v of p.variants) {
        variantLookup.set(v.id, {
          productId: p.id,
          productName: p.name,
          sku: v.sku,
          size: v.size,
          color: v.color,
          currentStock: v.stockQuantity,
        });
      }
    }

    const results: Array<{ variantId: string; previousQty: number; newQty: number }> = [];

    for (const adj of adjustments) {
      const info = variantLookup.get(adj.variantId);
      if (!info) continue;

      const prevQty = info.currentStock;
      const computedNew =
        adj.newQuantity !== undefined
          ? Math.max(0, Math.round(adj.newQuantity))
          : adj.delta !== undefined
          ? Math.max(0, prevQty + Math.round(adj.delta))
          : prevQty;

      const thresholdUpdate =
        adj.lowStockThreshold !== undefined
          ? Math.max(0, Math.min(100, Math.round(adj.lowStockThreshold)))
          : null;

      if (thresholdUpdate !== null) {
        db.prepare(
          'UPDATE product_variants SET stock_quantity = ?, low_stock_threshold = ? WHERE id = ?'
        ).run(computedNew, thresholdUpdate, adj.variantId);
        if (turso) {
          await turso.execute({
            sql: 'UPDATE product_variants SET stock_quantity = ?, low_stock_threshold = ? WHERE id = ?',
            args: [computedNew, thresholdUpdate, adj.variantId],
          });
        }
      } else {
        db.prepare('UPDATE product_variants SET stock_quantity = ? WHERE id = ?').run(
          computedNew,
          adj.variantId
        );
        if (turso) {
          await turso.execute({
            sql: 'UPDATE product_variants SET stock_quantity = ? WHERE id = ?',
            args: [computedNew, adj.variantId],
          });
        }
      }

      if (computedNew !== prevQty) {
        await recordInventoryMovementAsync({
          productId: info.productId,
          variantId: adj.variantId,
          sku: info.sku,
          productName: info.productName,
          variantLabel: `${info.size}${info.color ? ` / ${info.color}` : ''}`,
          previousQty: prevQty,
          changeQty: computedNew - prevQty,
          newQty: computedNew,
          reason,
          referenceType: 'manual_adjustment',
          referenceId: g.admin.id,
          actorId: g.admin.id,
          actorName: g.admin.name,
        });
      }

      results.push({ variantId: adj.variantId, previousQty: prevQty, newQty: computedNew });
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'ADJUST_INVENTORY',
      resourceType: 'inventory',
      resourceId: results.map((r) => r.variantId).join(',').slice(0, 80),
      detail: `${results.length} variant(s) updated · Reason: ${reason}`,
      reason,
      after: results,
      ipAddress: g.ip,
    });

    return NextResponse.json({ success: true, updated: results });
  } catch (error) {
    console.error('Inventory update error:', error);
    return NextResponse.json({ error: 'Failed to update inventory.' }, { status: 500 });
  }
}
