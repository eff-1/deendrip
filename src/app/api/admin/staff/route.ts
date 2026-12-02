import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  guardAdmin,
  isRecentlyAuthenticated,
  recentAuthRequiredResponse,
} from '@/lib/adminAuth';
import { getDb } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';
import { ADMIN_COOKIE_NAME, createSignedAdminToken, hashPassword } from '@/lib/auth';
import {
  ALL_ADMIN_PERMISSIONS,
  PERMISSION_METADATA,
  ROLE_DEFINITIONS,
  normalizeAdminRole,
  resolveAdminPermissions,
} from '@/lib/adminRbac';
import {
  ensureEnterpriseSchemaAsync,
  recordAdminAudit,
  revokeAllSessionsForAdmin,
} from '@/lib/enterpriseDb';
import { cleanPlainText, sanitizeEmail } from '@/lib/sanitize';
import { evaluatePasswordStrength } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'staff.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();
  const turso = getTursoClient();
  const db = getDb();

  let rows: Array<Record<string, unknown>> = [];
  if (turso) {
    try {
      const rs = await turso.execute(
        `SELECT id, email, name, role, is_active, permissions_json, session_version, last_login_at, invited_by, created_at
         FROM admins ORDER BY created_at ASC`
      );
      rows = rs.rows as unknown as Array<Record<string, unknown>>;
    } catch {}
  }
  if (rows.length === 0) {
    rows = db
      .prepare(
        `SELECT id, email, name, role, is_active, permissions_json, session_version, last_login_at, invited_by, created_at
         FROM admins ORDER BY created_at ASC`
      )
      .all() as Array<Record<string, unknown>>;
  }

  const staff = rows.map((r) => {
    const role = normalizeAdminRole(String(r.role));
    const permissionsJson = r.permissions_json ? String(r.permissions_json) : null;
    return {
      id: String(r.id),
      email: String(r.email),
      name: String(r.name),
      role,
      roleLabel: ROLE_DEFINITIONS[role]?.label || role,
      isActive: Number(r.is_active ?? 1) === 1,
      permissions: resolveAdminPermissions(role, permissionsJson),
      permissionsJson,
      sessionVersion: Number(r.session_version || 1),
      lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
      invitedBy: r.invited_by ? String(r.invited_by) : null,
      createdAt: String(r.created_at || ''),
    };
  });

  return NextResponse.json(
    {
      staff,
      roles: Object.values(ROLE_DEFINITIONS),
      allPermissions: ALL_ADMIN_PERMISSIONS.map((id) => ({ id, ...PERMISSION_METADATA[id] })),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'staff.manage');
  if (!g.ok) return g.response;

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const email = sanitizeEmail(String(body?.email || ''));
    const name = cleanPlainText(body?.name || '', 100);
    const role = normalizeAdminRole(String(body?.role || 'order_manager'));
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !name || name.length < 2) {
      return NextResponse.json({ error: 'Valid staff name and email are required.' }, { status: 400 });
    }

    const strength = evaluatePasswordStrength(password);
    if (!strength.isValid) {
      return NextResponse.json(
        { error: strength.feedback || 'Choose a stronger password for this staff account.' },
        { status: 400 }
      );
    }

    const db = getDb();
    const turso = getTursoClient();

    const dup = db.prepare('SELECT id FROM admins WHERE LOWER(email) = ?').get(email);
    if (dup) {
      return NextResponse.json({ error: 'A staff member with this email already exists.' }, { status: 409 });
    }

    const { hash, salt } = hashPassword(password);
    const id = `adm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date().toISOString();
    const permissionsJson = body?.permissionsOverride ? JSON.stringify(body.permissionsOverride) : null;

    db.prepare(`
      INSERT INTO admins (id, email, password_hash, salt, name, role, is_active, permissions_json, session_version, invited_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)
    `).run(id, email, hash, salt, name, role, permissionsJson, g.admin.email, now);

    if (turso) {
      await turso.execute({
        sql: `INSERT INTO admins (id, email, password_hash, salt, name, role, is_active, permissions_json, session_version, invited_by, created_at)
              VALUES (?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)`,
        args: [id, email, hash, salt, name, role, permissionsJson, g.admin.email, now],
      });
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'CREATE_STAFF',
      resourceType: 'staff',
      resourceId: email,
      detail: `Role: ${role}`,
      ipAddress: g.ip,
    });

    return NextResponse.json({ success: true, id }, { status: 201 });
  } catch (error) {
    console.error('Staff POST error:', error);
    return NextResponse.json({ error: 'Failed to create staff member.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const g = await guardAdmin(request, 'staff.manage');
  if (!g.ok) return g.response;

  if (!isRecentlyAuthenticated(g.admin, 30)) {
    return recentAuthRequiredResponse();
  }

  await ensureEnterpriseSchemaAsync();

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Staff ID is required.' }, { status: 400 });
    }

    if (id === g.admin.id && body?.isActive === false) {
      return NextResponse.json({ error: 'You cannot suspend your own owner account.' }, { status: 400 });
    }

    const db = getDb();
    const turso = getTursoClient();

    if (body?.action === 'revoke_sessions') {
      await revokeAllSessionsForAdmin(id);
      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'REVOKE_STAFF_SESSIONS',
        resourceType: 'staff',
        resourceId: id,
        ipAddress: g.ip,
      });
      return NextResponse.json({ success: true });
    }

    const cols: string[] = [];
    const args: unknown[] = [];

    if (typeof body?.name === 'string' && body.name.trim()) {
      cols.push('name = ?');
      args.push(cleanPlainText(body.name, 100));
    }
    if (typeof body?.role === 'string') {
      cols.push('role = ?');
      args.push(normalizeAdminRole(body.role));
    }
    if (body?.isActive !== undefined) {
      cols.push('is_active = ?');
      args.push(body.isActive ? 1 : 0);
    }
    if ('permissionsOverride' in body) {
      cols.push('permissions_json = ?');
      args.push(body.permissionsOverride ? JSON.stringify(body.permissionsOverride) : null);
    }
    if (typeof body?.newPassword === 'string' && body.newPassword.length > 0) {
      const strength = evaluatePasswordStrength(body.newPassword);
      if (!strength.isValid) {
        return NextResponse.json(
          { error: strength.feedback || 'Weak password.' },
          { status: 400 }
        );
      }
      const { hash, salt } = hashPassword(body.newPassword);
      cols.push('password_hash = ?, salt = ?');
      args.push(hash, salt);
    }

    if (cols.length === 0) {
      return NextResponse.json({ error: 'No updates supplied.' }, { status: 400 });
    }

    args.push(id);
    const sql = `UPDATE admins SET ${cols.join(', ')} WHERE id = ?`;
    db.prepare(sql).run(...(args as (string | number | null)[]));
    if (turso) {
      await turso.execute({ sql, args: args as (string | number | null)[] });
    }

    // Always force immediate permission/suspension/password refresh by rotating session_version
    await revokeAllSessionsForAdmin(id);

    const isPasswordChange = typeof body?.newPassword === 'string' && body.newPassword.length > 0;
    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: isPasswordChange
        ? 'CHANGE_STAFF_PASSWORD'
        : body?.isActive === false
        ? 'SUSPEND_STAFF'
        : 'UPDATE_STAFF_PERMISSIONS',
      resourceType: 'staff',
      resourceId: id,
      detail: isPasswordChange
        ? 'Password updated and all prior sessions revoked'
        : 'Updated staff role/status/permissions',
      after: { role: body?.role, isActive: body?.isActive, passwordChanged: isPasswordChange },
      ipAddress: g.ip,
    });

    const response = NextResponse.json({ success: true });

    // If the signed-in admin updated their own account (e.g., rotating password to kick old devices),
    // mint a fresh single session for this browser so they stay logged in cleanly.
    if (id === g.admin.id && body?.isActive !== false) {
      const freshRow = db
        .prepare('SELECT id, email, name, role, session_version FROM admins WHERE id = ? LIMIT 1')
        .get(id) as
        | { id: string; email: string; name: string; role: string; session_version: number }
        | undefined;
      if (freshRow) {
        const freshToken = createSignedAdminToken(
          {
            id: freshRow.id,
            email: freshRow.email,
            name: freshRow.name,
            role: freshRow.role,
            sessionVersion: freshRow.session_version || 1,
          },
          7
        );
        const nowIso = new Date().toISOString();
        const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
        const sessId = `asess-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
        db.prepare(
          `INSERT INTO admin_sessions (id, admin_id, token, ip_address, user_agent, last_seen_at, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(sessId, freshRow.id, freshToken, g.ip, request.headers.get('user-agent')?.slice(0, 240) || null, nowIso, nowIso, expiresAt);
        if (turso) {
          await turso
            .execute({
              sql: `INSERT OR REPLACE INTO admin_sessions (id, admin_id, token, ip_address, user_agent, last_seen_at, created_at, expires_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              args: [sessId, freshRow.id, freshToken, g.ip, request.headers.get('user-agent')?.slice(0, 240) || null, nowIso, nowIso, expiresAt],
            })
            .catch(() => {});
        }
        const isLocalhost = request.url.includes('localhost') || request.url.includes('127.0.0.1');
        const isProduction = process.env.NODE_ENV === 'production' && !isLocalhost;
        response.cookies.set(ADMIN_COOKIE_NAME, freshToken, {
          httpOnly: true,
          secure: isProduction,
          sameSite: 'strict',
          path: '/',
          maxAge: 60 * 60 * 24 * 7,
        });
      }
    }

    return response;
  } catch (error) {
    console.error('Staff PATCH error:', error);
    return NextResponse.json({ error: 'Failed to update staff account.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const g = await guardAdmin(request, 'staff.manage');
  if (!g.ok) return g.response;

  if (!isRecentlyAuthenticated(g.admin, 30)) {
    return recentAuthRequiredResponse();
  }

  await ensureEnterpriseSchemaAsync();

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get('id') || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'Staff ID is required.' }, { status: 400 });
  }
  if (id === g.admin.id) {
    return NextResponse.json({ error: 'You cannot delete the account you are currently signed in with.' }, { status: 400 });
  }

  const db = getDb();
  const turso = getTursoClient();
  const target = db.prepare('SELECT email FROM admins WHERE id = ?').get(id) as { email: string } | undefined;

  await revokeAllSessionsForAdmin(id);
  db.prepare('DELETE FROM admins WHERE id = ?').run(id);
  if (turso) {
    await turso.execute({ sql: 'DELETE FROM admin_sessions WHERE admin_id = ?', args: [id] }).catch(() => {});
    await turso.execute({ sql: 'DELETE FROM admins WHERE id = ?', args: [id] }).catch(() => {});
  }

  await recordAdminAudit({
    adminId: g.admin.id,
    adminEmail: g.admin.email,
    actorRole: g.admin.role,
    action: 'DELETE_STAFF',
    resourceType: 'staff',
    resourceId: target?.email || id,
    detail: 'Removed admin/staff account and revoked all sessions',
    ipAddress: g.ip,
  });

  return NextResponse.json({ success: true });
}
