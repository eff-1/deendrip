import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getDb, getOrdersByCustomerEmailAsync } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { ensureEnterpriseSchemaAsync, recordAdminAudit } from '@/lib/enterpriseDb';
import { cleanPlainText } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ email: string }> }
) {
  const g = await guardAdmin(request, 'customers.view');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { email: rawEmail } = await context.params;
  const cleanEmail = decodeURIComponent(rawEmail).trim().toLowerCase();

  const [orders] = await Promise.all([getOrdersByCustomerEmailAsync(cleanEmail)]);
  const turso = getTursoClient();
  const db = getDb();

  let profile: Record<string, unknown> | null = null;
  let meta: Record<string, unknown> | null = null;
  let notesLog: Array<Record<string, unknown>> = [];

  try {
    if (turso) {
      const [pRes, mRes, nRes] = await Promise.all([
        turso.execute({
          sql: `SELECT id, username, full_name, email, phone, street_address, city, state, auth_provider, locked_until, created_at, updated_at
                FROM customers WHERE LOWER(email) = ? LIMIT 1`,
          args: [cleanEmail],
        }),
        turso
          .execute({ sql: `SELECT * FROM customer_profiles_meta WHERE LOWER(email) = ?`, args: [cleanEmail] })
          .catch(() => ({ rows: [] })),
        turso
          .execute({
            sql: `SELECT * FROM customer_notes_log WHERE LOWER(customer_email) = ? ORDER BY created_at DESC LIMIT 40`,
            args: [cleanEmail],
          })
          .catch(() => ({ rows: [] })),
      ]);
      profile = (pRes.rows[0] as unknown as Record<string, unknown>) || null;
      meta = (mRes.rows[0] as unknown as Record<string, unknown>) || null;
      notesLog = nRes.rows as unknown as Array<Record<string, unknown>>;
    }

    if (!profile) {
      profile =
        (db
          .prepare(
            `SELECT id, username, full_name, email, phone, street_address, city, state, auth_provider, locked_until, created_at, updated_at
             FROM customers WHERE LOWER(email) = ? LIMIT 1`
          )
          .get(cleanEmail) as Record<string, unknown> | undefined) || null;
    }
    if (!meta) {
      meta =
        (db
          .prepare(`SELECT * FROM customer_profiles_meta WHERE LOWER(email) = ?`)
          .get(cleanEmail) as Record<string, unknown> | undefined) || null;
    }
    if (notesLog.length === 0) {
      notesLog = db
        .prepare(`SELECT * FROM customer_notes_log WHERE LOWER(customer_email) = ? ORDER BY created_at DESC LIMIT 40`)
        .all(cleanEmail) as Array<Record<string, unknown>>;
    }
  } catch {}

  let tags: string[] = [];
  try {
    if (meta?.tags_json) tags = JSON.parse(String(meta.tags_json));
  } catch {}

  return NextResponse.json({
    customer: {
      email: cleanEmail,
      isRegistered: Boolean(profile),
      id: profile?.id ? String(profile.id) : null,
      username: profile?.username ? String(profile.username) : null,
      fullName: profile?.full_name
        ? String(profile.full_name)
        : orders[0]?.customerName || 'Guest Collector',
      phone: profile?.phone ? String(profile.phone) : orders[0]?.customerPhone || '',
      streetAddress: profile?.street_address
        ? String(profile.street_address)
        : orders[0]?.deliveryAddress || '',
      city: profile?.city ? String(profile.city) : orders[0]?.deliveryCity || '',
      state: profile?.state ? String(profile.state) : orders[0]?.deliveryState || '',
      authProvider: profile?.auth_provider ? String(profile.auth_provider) : 'guest',
      isSuspended: Number(meta?.is_suspended || 0) === 1,
      isLocked: profile?.locked_until ? Number(profile.locked_until) > Date.now() : false,
      tags: Array.isArray(tags) ? tags : [],
      summaryNote: meta?.notes ? String(meta.notes) : '',
      createdAt: profile?.created_at
        ? String(profile.created_at)
        : orders[orders.length - 1]?.createdAt || '',
    },
    orders,
    notes: notesLog.map((n) => ({
      id: String(n.id),
      note: String(n.note),
      actorName: String(n.actor_name),
      createdAt: String(n.created_at),
    })),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ email: string }> }
) {
  const g = await guardAdmin(request, 'customers.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const { email: rawEmail } = await context.params;
  const cleanEmail = decodeURIComponent(rawEmail).trim().toLowerCase();

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid update payload.' }, { status: 400 });
    }

    const db = getDb();
    const turso = getTursoClient();
    const now = new Date().toISOString();

    // Action: Add customer CRM note
    if (typeof body.newNote === 'string' && body.newNote.trim()) {
      const noteText = cleanPlainText(body.newNote, 800);
      const noteId = `cnote-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      db.prepare(
        `INSERT INTO customer_notes_log (id, customer_email, note, actor_name, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(noteId, cleanEmail, noteText, g.admin.name, now);
      if (turso) {
        await turso.execute({
          sql: `INSERT INTO customer_notes_log (id, customer_email, note, actor_name, created_at)
                VALUES (?, ?, ?, ?, ?)`,
          args: [noteId, cleanEmail, noteText, g.admin.name, now],
        });
      }
      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'ADD_CUSTOMER_NOTE',
        resourceType: 'customer',
        resourceId: cleanEmail,
        detail: noteText.slice(0, 140),
        ipAddress: g.ip,
      });
    }

    // Update permitted customer metadata (tags, summaryNote, suspend/reactivate)
    const existingMeta = db
      .prepare('SELECT notes, tags_json, is_suspended FROM customer_profiles_meta WHERE LOWER(email) = ?')
      .get(cleanEmail) as { notes: string; tags_json: string; is_suspended: number } | undefined;

    const nextNotes =
      typeof body.summaryNote === 'string'
        ? cleanPlainText(body.summaryNote, 600)
        : existingMeta?.notes || '';
    const nextTags = Array.isArray(body.tags)
      ? JSON.stringify(body.tags.map((t: unknown) => cleanPlainText(t, 32)).filter(Boolean).slice(0, 12))
      : existingMeta?.tags_json || '[]';
    const nextSuspended =
      body.isSuspended !== undefined ? (body.isSuspended ? 1 : 0) : existingMeta?.is_suspended ?? 0;

    if (body.summaryNote !== undefined || body.tags !== undefined || body.isSuspended !== undefined) {
      db.prepare(`
        INSERT INTO customer_profiles_meta (email, notes, tags_json, is_suspended, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET
          notes = excluded.notes,
          tags_json = excluded.tags_json,
          is_suspended = excluded.is_suspended,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
      `).run(cleanEmail, nextNotes, nextTags, nextSuspended, g.admin.email, now);

      if (turso) {
        await turso.execute({
          sql: `INSERT OR REPLACE INTO customer_profiles_meta (email, notes, tags_json, is_suspended, updated_by, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [cleanEmail, nextNotes, nextTags, nextSuspended, g.admin.email, now],
        });
      }

      // If suspended, lock login & bump session_version on registered customer account immediately
      if (body.isSuspended !== undefined) {
        const lockVal = body.isSuspended ? Date.now() + 3650 * 86400000 : null;
        db.prepare(
          `UPDATE customers SET locked_until = ?, failed_login_count = 0, session_version = COALESCE(session_version, 1) + 1, updated_at = ? WHERE LOWER(email) = ?`
        ).run(lockVal, now, cleanEmail);
        if (turso) {
          await turso
            .execute({
              sql: `UPDATE customers SET locked_until = ?, failed_login_count = 0, session_version = COALESCE(session_version, 1) + 1, updated_at = ? WHERE LOWER(email) = ?`,
              args: [lockVal, now, cleanEmail],
            })
            .catch(() => {});
        }

        await recordAdminAudit({
          adminId: g.admin.id,
          adminEmail: g.admin.email,
          actorRole: g.admin.role,
          action: body.isSuspended ? 'SUSPEND_CUSTOMER' : 'REACTIVATE_CUSTOMER',
          resourceType: 'customer',
          resourceId: cleanEmail,
          reason: cleanPlainText(body.reason || 'Administrative review', 200),
          ipAddress: g.ip,
        });
      }
    }

    // Update permitted customer address/phone/name fields if explicitly supplied
    if (body.fullName || body.phone || body.streetAddress || body.city || body.state) {
      const updates: string[] = [];
      const args: unknown[] = [];
      if (typeof body.fullName === 'string' && body.fullName.trim()) {
        updates.push('full_name = ?');
        args.push(cleanPlainText(body.fullName, 100));
      }
      if (typeof body.phone === 'string') {
        updates.push('phone = ?');
        args.push(cleanPlainText(body.phone, 32));
      }
      if (typeof body.streetAddress === 'string') {
        updates.push('street_address = ?');
        args.push(cleanPlainText(body.streetAddress, 250));
      }
      if (typeof body.city === 'string') {
        updates.push('city = ?');
        args.push(cleanPlainText(body.city, 100));
      }
      if (typeof body.state === 'string') {
        updates.push('state = ?');
        args.push(cleanPlainText(body.state, 100));
      }

      if (updates.length > 0) {
        updates.push('updated_at = ?');
        args.push(now, cleanEmail);
        const sql = `UPDATE customers SET ${updates.join(', ')} WHERE LOWER(email) = ?`;
        db.prepare(sql).run(...(args as (string | number | null)[]));
        if (turso) {
          await turso.execute({ sql, args: args as (string | number | null)[] }).catch(() => {});
        }
        await recordAdminAudit({
          adminId: g.admin.id,
          adminEmail: g.admin.email,
          actorRole: g.admin.role,
          action: 'UPDATE_CUSTOMER_PROFILE',
          resourceType: 'customer',
          resourceId: cleanEmail,
          detail: 'Updated permitted customer contact/address fields',
          ipAddress: g.ip,
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Customer PATCH error:', error);
    return NextResponse.json({ error: 'Failed to update customer profile.' }, { status: 500 });
  }
}
