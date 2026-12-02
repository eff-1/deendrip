import { NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME } from '@/lib/auth';
import { authenticateAdminCredentials } from '@/lib/enterpriseDb';
import { verifyCsrfOrigin } from '@/lib/security';
import { checkRateLimit, createRateLimitResponse, getClientIp } from '@/lib/rateLimit';

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: 'Request blocked. Please refresh and try again.' }, { status: 403 });
  }

  const limit = checkRateLimit(request, 'admin-login', 8, 15 * 60);
  if (!limit.allowed) {
    return createRateLimitResponse(limit, 'Too many sign-in attempts. Please wait a few minutes and try again.');
  }

  try {
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !password || email.length > 254 || password.length > 256) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    const result = await authenticateAdminCredentials({
      email,
      password,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent') || '',
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const isLocalhost = request.url.includes('localhost') || request.url.includes('127.0.0.1');
    const isProduction = process.env.NODE_ENV === 'production' && !isLocalhost;

    const response = NextResponse.json({
      success: true,
      admin: {
        id: result.admin.id,
        email: result.admin.email,
        name: result.admin.name,
        role: result.admin.role,
      },
    });

    response.cookies.set(ADMIN_COOKIE_NAME, result.token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'strict',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    console.error('Admin login error:', error);
    return NextResponse.json({ error: 'Sign-in failed. Please try again.' }, { status: 500 });
  }
}
