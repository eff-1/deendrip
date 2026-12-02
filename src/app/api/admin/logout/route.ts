import { NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME } from '@/lib/auth';
import { parseCookieValue } from '@/lib/adminAuth';
import { revokeAdminSessionToken, recordAdminAudit, verifyLiveAdminSession } from '@/lib/enterpriseDb';
import { verifyCsrfOrigin } from '@/lib/security';
import { getClientIp } from '@/lib/rateLimit';

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: 'Request blocked.' }, { status: 403 });
  }

  const token = parseCookieValue(request.headers.get('cookie'), ADMIN_COOKIE_NAME);

  if (token) {
    const admin = await verifyLiveAdminSession(token);
    await revokeAdminSessionToken(token);
    if (admin) {
      await recordAdminAudit({
        adminId: admin.id,
        adminEmail: admin.email,
        actorRole: admin.role,
        action: 'LOGOUT',
        resourceType: 'auth',
        ipAddress: getClientIp(request),
      });
    }
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  });
  return response;
}
