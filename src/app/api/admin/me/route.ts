import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { ROLE_DEFINITIONS } from '@/lib/adminRbac';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request);
  if (!g.ok) return g.response;

  const roleDef = ROLE_DEFINITIONS[g.admin.role];

  return NextResponse.json(
    {
      admin: {
        id: g.admin.id,
        email: g.admin.email,
        name: g.admin.name,
        role: g.admin.role,
        roleLabel: roleDef?.label || g.admin.role,
        permissions: g.admin.permissions,
        mfaEnabled: g.admin.mfaEnabled,
        iat: g.admin.iat,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
