import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { ensureEnterpriseSchemaAsync, ensureLocalEnterpriseSchema } from '@/lib/enterpriseDb';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !/^[a-zA-Z0-9._-]{4,80}$/.test(id)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  ensureLocalEnterpriseSchema();
  let mimeType = 'image/webp';
  let dataBase64 = '';

  const db = getDb();
  const local = db
    .prepare('SELECT mime_type, data_base64 FROM media_assets WHERE id = ? LIMIT 1')
    .get(id) as { mime_type: string; data_base64: string } | undefined;

  if (local?.data_base64) {
    mimeType = local.mime_type || 'image/webp';
    dataBase64 = local.data_base64;
  } else {
    const turso = getTursoClient();
    if (turso) {
      await ensureEnterpriseSchemaAsync();
      try {
        const rs = await turso.execute({
          sql: 'SELECT mime_type, data_base64 FROM media_assets WHERE id = ? LIMIT 1',
          args: [id],
        });
        if (rs.rows.length > 0) {
          mimeType = String(rs.rows[0].mime_type || 'image/webp');
          dataBase64 = String(rs.rows[0].data_base64 || '');
        }
      } catch {}
    }
  }

  if (!dataBase64) {
    return NextResponse.json({ error: 'Media asset not found' }, { status: 404 });
  }

  const bytes = Buffer.from(dataBase64, 'base64');
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: `"${id}"`,
    },
  });
}
