import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { updateVariantStock } from '@/lib/db';
import { recordAdminAudit } from '@/lib/enterpriseDb';

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'inventory.manage');
  if (!g.ok) return g.response;

  try {
    const body = await request.json().catch(() => null);
    if (!body || !body.variantId || typeof body.newStock !== 'number') {
      return NextResponse.json({ error: 'variantId and numeric newStock required' }, { status: 400 });
    }

    const sanitizedStock = Math.max(0, Math.round(body.newStock));
    const ok = updateVariantStock(String(body.variantId), sanitizedStock);
    if (!ok) {
      return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'UPDATE_STOCK',
      resourceType: 'variant',
      resourceId: String(body.variantId),
      detail: `Stock set to ${sanitizedStock}`,
      ipAddress: g.ip,
    });

    return NextResponse.json({ success: true, variantId: body.variantId, stockQuantity: sanitizedStock });
  } catch {
    return NextResponse.json({ error: 'Failed to update stock' }, { status: 500 });
  }
}
