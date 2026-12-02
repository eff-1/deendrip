import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getDb } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { ensureEnterpriseSchemaAsync } from '@/lib/enterpriseDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'audit.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { searchParams } = new URL(request.url);
  const actionFilter = (searchParams.get('action') || 'all').toUpperCase();
  const q = (searchParams.get('q') || '').trim().toLowerCase();

  const turso = getTursoClient();
  const db = getDb();

  let rows: Array<Record<string, unknown>> = [];
  try {
    if (turso) {
      const rs = await turso.execute(
        'SELECT * FROM admin_audit_log ORDER BY created_at DESC LIMIT 250'
      );
      rows = rs.rows as unknown as Array<Record<string, unknown>>;
    }
    if (rows.length === 0) {
      rows = db
        .prepare('SELECT * FROM admin_audit_log ORDER BY created_at DESC LIMIT 250')
        .all() as Array<Record<string, unknown>>;
    }
  } catch {}

  let logs = rows.map((r) => ({
    id: String(r.id),
    adminId: String(r.admin_id),
    adminEmail: String(r.admin_email),
    actorRole: r.actor_role ? String(r.actor_role) : null,
    action: String(r.action),
    resourceType: r.resource_type ? String(r.resource_type) : null,
    resourceId: r.resource_id ? String(r.resource_id) : null,
    detail: r.detail ? String(r.detail) : null,
    reason: r.reason ? String(r.reason) : null,
    beforeJson: r.before_json ? String(r.before_json) : null,
    afterJson: r.after_json ? String(r.after_json) : null,
    ipAddress: r.ip_address ? String(r.ip_address) : null,
    createdAt: String(r.created_at),
  }));

  if (actionFilter !== 'ALL') {
    logs = logs.filter((l) => l.action.toUpperCase() === actionFilter);
  }
  if (q) {
    logs = logs.filter(
      (l) =>
        l.adminEmail.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        (l.resourceId || '').toLowerCase().includes(q) ||
        (l.detail || '').toLowerCase().includes(q)
    );
  }

  return NextResponse.json({ logs }, { headers: { 'Cache-Control': 'no-store' } });
}
