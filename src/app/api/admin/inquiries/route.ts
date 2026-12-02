import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getDb, getContactInquiriesAsync } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { sendAdminCustomEmail } from '@/lib/email';
import { ensureEnterpriseSchemaAsync, recordAdminAudit } from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'notifications.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const base = await getContactInquiriesAsync(100);
  const turso = getTursoClient();
  const db = getDb();

  const statusMap = new Map<string, { status: string; adminReply: string | null; repliedAt: string | null }>();
  try {
    const rows = turso
      ? (await turso.execute('SELECT id, status, admin_reply, replied_at FROM contact_inquiries')).rows
      : (db.prepare('SELECT id, status, admin_reply, replied_at FROM contact_inquiries').all() as Array<
          Record<string, unknown>
        >);
    for (const r of rows) {
      statusMap.set(String(r.id), {
        status: r.status ? String(r.status) : 'open',
        adminReply: r.admin_reply ? String(r.admin_reply) : null,
        repliedAt: r.replied_at ? String(r.replied_at) : null,
      });
    }
  } catch {}

  const inquiries = base.map((inq) => {
    const meta = statusMap.get(inq.id);
    return {
      ...inq,
      status: meta?.status || 'open',
      adminReply: meta?.adminReply || null,
      repliedAt: meta?.repliedAt || null,
    };
  });

  return NextResponse.json({ inquiries }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(request: Request) {
  const g = await guardAdmin(request, 'notifications.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const replyMessage = cleanPlainText(body?.replyMessage || '', 2500);
    const status = body?.status === 'resolved' || replyMessage ? 'resolved' : 'open';

    if (!id) {
      return NextResponse.json({ error: 'Inquiry ID is required.' }, { status: 400 });
    }

    const db = getDb();
    const turso = getTursoClient();
    const now = new Date().toISOString();

    let targetEmail = '';
    let targetName = '';
    let orderRef: string | null = null;

    if (turso) {
      const rs = await turso.execute({ sql: 'SELECT * FROM contact_inquiries WHERE id = ?', args: [id] });
      if (rs.rows.length > 0) {
        targetEmail = String(rs.rows[0].email || '');
        targetName = String(rs.rows[0].name || '');
        orderRef = rs.rows[0].order_ref ? String(rs.rows[0].order_ref) : null;
      }
    }
    if (!targetEmail) {
      const local = db.prepare('SELECT * FROM contact_inquiries WHERE id = ?').get(id) as
        | { email: string; name: string; order_ref: string | null }
        | undefined;
      if (local) {
        targetEmail = local.email;
        targetName = local.name;
        orderRef = local.order_ref;
      }
    }

    if (!targetEmail) {
      return NextResponse.json({ error: 'Inquiry not found.' }, { status: 404 });
    }

    if (replyMessage) {
      await sendAdminCustomEmail({
        toEmail: targetEmail,
        subject: `Re: Your Deen Drip Inquiry${orderRef ? ` (#${orderRef})` : ''}`,
        headline: 'DEEN DRIP CONCIERGE RESPONSE.',
        bodyText: `Salam ${targetName || 'there'},\n\n${replyMessage}\n\nWarm regards,\n${g.admin.name} · Deen Drip Support Desk`,
        ctaLabel: 'VISIT DEEN DRIP',
        ctaUrl: '/',
        orderReference: orderRef,
      });

      db.prepare(`UPDATE contact_inquiries SET status = 'resolved', admin_reply = ?, replied_at = ? WHERE id = ?`).run(
        replyMessage,
        now,
        id
      );
      if (turso) {
        await turso.execute({
          sql: `UPDATE contact_inquiries SET status = 'resolved', admin_reply = ?, replied_at = ? WHERE id = ?`,
          args: [replyMessage, now, id],
        });
      }
    } else {
      db.prepare(`UPDATE contact_inquiries SET status = ? WHERE id = ?`).run(status, id);
      if (turso) {
        await turso.execute({ sql: `UPDATE contact_inquiries SET status = ? WHERE id = ?`, args: [status, id] });
      }
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: replyMessage ? 'REPLY_SUPPORT_INQUIRY' : 'UPDATE_INQUIRY_STATUS',
      resourceType: 'inquiry',
      resourceId: id,
      detail: `Target: ${targetEmail} | Status: ${status}`,
      ipAddress: g.ip,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Inquiry PATCH error:', error);
    return NextResponse.json({ error: 'Failed to update inquiry.' }, { status: 500 });
  }
}
