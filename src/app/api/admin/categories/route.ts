import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import {
  getCategoriesAsync,
  upsertCategoryAsync,
  deleteCategoryAsync,
} from '@/lib/categories';
import { recordAdminAudit } from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'products.view');
  if (!g.ok) return g.response;

  const categories = await getCategoriesAsync({ activeOnly: false });
  return NextResponse.json(
    { categories },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'products.manage');
  if (!g.ok) return g.response;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid category payload.' }, { status: 400 });
    }

    const name = cleanPlainText(body.name, 60);
    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Category name must be at least 2 characters.' }, { status: 400 });
    }

    const rawSlug = cleanPlainText(body.slug || name, 48)
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    if (!rawSlug || rawSlug === 'all') {
      return NextResponse.json({ error: 'Please choose a valid category name.' }, { status: 400 });
    }

    const saved = await upsertCategoryAsync({
      slug: rawSlug,
      name,
      shortLabel: body.shortLabel ? cleanPlainText(body.shortLabel, 24) : undefined,
      tag: body.tag ? cleanPlainText(body.tag, 60) : undefined,
      title: body.title ? cleanPlainText(body.title, 90) : name,
      description: body.description ? cleanPlainText(body.description, 320) : undefined,
      imageUrl: typeof body.imageUrl === 'string' && body.imageUrl.trim() ? body.imageUrl.trim() : undefined,
      sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) : 10,
      isActive: body.isActive !== false,
      showOnHome: body.showOnHome !== false,
    });

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'category.upsert',
      resourceType: 'category',
      resourceId: saved.slug,
      detail: `Saved category "${saved.name}" (${saved.slug})`,
    });

    const categories = await getCategoriesAsync({ activeOnly: false });
    return NextResponse.json({ category: saved, categories });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not save category.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  return POST(request);
}

export async function DELETE(request: Request) {
  const g = await guardAdmin(request, 'products.manage');
  if (!g.ok) return g.response;

  try {
    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const slug = String(searchParams.get('slug') || body?.slug || '').trim().toLowerCase();
    const reassignToSlug = body?.reassignToSlug ? String(body.reassignToSlug).trim().toLowerCase() : undefined;

    if (!slug) {
      return NextResponse.json({ error: 'Category slug is required.' }, { status: 400 });
    }

    const res = await deleteCategoryAsync(slug, reassignToSlug);
    if (!res.deleted) {
      return NextResponse.json(
        { error: res.error || 'Could not delete category.', productCount: res.productCount || 0 },
        { status: 409 }
      );
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'category.delete',
      resourceType: 'category',
      resourceId: slug,
      detail: `Deleted category "${slug}"`,
    });

    const categories = await getCategoriesAsync({ activeOnly: false });
    return NextResponse.json({ deleted: true, categories });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not delete category.' },
      { status: 500 }
    );
  }
}
