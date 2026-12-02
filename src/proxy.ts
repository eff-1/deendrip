import { NextResponse, type NextRequest } from 'next/server';

const BLOCKED_EXACT_OR_PREFIX = [
  '/admin',
  '/administrator',
  '/dashboard',
  '/backend',
  '/wp-admin',
  '/wp-login.php',
];

function resolveAdminSlug(): string {
  const raw = (process.env.ADMIN_PORTAL_SLUG || 'dd-vault-84m2k')
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();
  if (!raw || raw.length < 6 || !/^[a-z0-9-]+$/.test(raw)) {
    return 'dd-vault-84m2k';
  }
  return raw;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const lower = pathname.toLowerCase();

  // Never expose or redirect from predictable admin URLs — immediately serve uncached 404
  const isBlockedPredictable = BLOCKED_EXACT_OR_PREFIX.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}/`)
  );

  if (isBlockedPredictable) {
    return new NextResponse('Not Found', {
      status: 404,
      headers: {
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  }

  const adminSlug = resolveAdminSlug();
  const isHiddenAdminPortal = lower === `/${adminSlug}` || lower.startsWith(`/${adminSlug}/`);
  const isSensitivePath =
    isHiddenAdminPortal ||
    lower.startsWith('/api/admin') ||
    lower.startsWith('/api/customer') ||
    lower.startsWith('/orders') ||
    lower.startsWith('/order/') ||
    lower.startsWith('/reset-password') ||
    lower.startsWith('/checkout');

  const response = NextResponse.next();

  if (isHiddenAdminPortal || lower.startsWith('/api/admin')) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.headers.set('X-Frame-Options', 'DENY');
  } else if (isSensitivePath) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('Cache-Control', 'no-store, private');
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|assets/).*)',
  ],
};
