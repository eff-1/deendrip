import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getDb } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { ensureEnterpriseSchemaAsync, recordAdminAudit } from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';

const ALLOWED_MIME = new Set([
  'image/webp',
  'image/jpeg',
  'image/png',
  'image/avif',
]);
const MAX_UPLOAD_BYTES = 2.5 * 1024 * 1024; // 2.5MB after client optimization

export async function GET(request: Request) {
  const g = await guardAdmin(request, ['products.view', 'cms.manage']);
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const turso = getTursoClient();
  const db = getDb();

  let assets: Array<{
    id: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    altText: string;
    url: string;
    createdAt: string;
  }> = [];

  if (turso) {
    try {
      const rs = await turso.execute(
        'SELECT id, filename, mime_type, size_bytes, alt_text, created_at FROM media_assets ORDER BY created_at DESC LIMIT 80'
      );
      assets = rs.rows.map((r) => ({
        id: String(r.id),
        filename: String(r.filename),
        mimeType: String(r.mime_type),
        sizeBytes: Number(r.size_bytes || 0),
        altText: String(r.alt_text || ''),
        url: `/api/media/${String(r.id)}`,
        createdAt: String(r.created_at),
      }));
      return NextResponse.json({ assets });
    } catch {}
  }

  const rows = db
    .prepare(
      'SELECT id, filename, mime_type, size_bytes, alt_text, created_at FROM media_assets ORDER BY created_at DESC LIMIT 80'
    )
    .all() as Array<{
    id: string;
    filename: string;
    mime_type: string;
    size_bytes: number;
    alt_text: string;
    created_at: string;
  }>;

  assets = rows.map((r) => ({
    id: r.id,
    filename: r.filename,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    altText: r.alt_text,
    url: `/api/media/${r.id}`,
    createdAt: r.created_at,
  }));

  return NextResponse.json({ assets });
}

export async function POST(request: Request) {
  const g = await guardAdmin(request, ['products.manage', 'cms.manage']);
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const dataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl.trim() : '';
    const filename = cleanPlainText(body?.filename || 'asset.webp', 120) || 'asset.webp';
    const altText = cleanPlainText(body?.altText || '', 200);

    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return NextResponse.json(
        { error: 'Please upload a valid PNG, JPEG, WEBP or AVIF image.' },
        { status: 400 }
      );
    }

    const mimeType = match[1].toLowerCase();
    const base64Data = match[2];
    if (!ALLOWED_MIME.has(mimeType)) {
      return NextResponse.json(
        { error: `Unsupported image format (${mimeType}). Use WEBP, JPEG, PNG, or AVIF.` },
        { status: 400 }
      );
    }

    const buf = Buffer.from(base64Data, 'base64');
    if (buf.byteLength === 0 || buf.byteLength > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Image size must be under 2.5MB after optimization.' },
        { status: 400 }
      );
    }

    const ext = mimeType.split('/')[1] || 'webp';
    const id = `med-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const now = new Date().toISOString();

    const db = getDb();
    db.prepare(`
      INSERT INTO media_assets (id, filename, mime_type, size_bytes, data_base64, alt_text, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, filename, mimeType, buf.byteLength, base64Data, altText, g.admin.email, now);

    const turso = getTursoClient();
    if (turso) {
      await turso.execute({
        sql: `INSERT INTO media_assets (id, filename, mime_type, size_bytes, data_base64, alt_text, created_by, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [id, filename, mimeType, buf.byteLength, base64Data, altText, g.admin.email, now],
      });
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'UPLOAD_MEDIA',
      resourceType: 'media',
      resourceId: id,
      detail: `${filename} (${Math.round(buf.byteLength / 1024)} KB)`,
      ipAddress: g.ip,
    });

    return NextResponse.json({
      success: true,
      asset: {
        id,
        filename,
        mimeType,
        sizeBytes: buf.byteLength,
        altText,
        url: `/api/media/${id}`,
        createdAt: now,
      },
    });
  } catch (error) {
    console.error('Media upload error:', error);
    return NextResponse.json({ error: 'Failed to store uploaded image.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const g = await guardAdmin(request, ['products.manage', 'cms.manage']);
  if (!g.ok) return g.response;

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get('id') || '').trim();
  if (!id || !/^[a-zA-Z0-9._-]{4,80}$/.test(id)) {
    return NextResponse.json({ error: 'Valid media asset ID required.' }, { status: 400 });
  }

  const db = getDb();
  db.prepare('DELETE FROM media_assets WHERE id = ?').run(id);
  const turso = getTursoClient();
  if (turso) {
    await turso.execute({ sql: 'DELETE FROM media_assets WHERE id = ?', args: [id] }).catch(() => {});
  }

  await recordAdminAudit({
    adminId: g.admin.id,
    adminEmail: g.admin.email,
    actorRole: g.admin.role,
    action: 'DELETE_MEDIA',
    resourceType: 'media',
    resourceId: id,
    ipAddress: g.ip,
  });

  return NextResponse.json({ success: true });
}
