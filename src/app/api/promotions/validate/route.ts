import { NextResponse } from 'next/server';
import { evaluatePromoFromDbAsync } from '@/lib/promoServer';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';

export async function POST(request: Request) {
  const limit = checkRateLimit(request, 'promo-validate', 30, 60);
  if (!limit.allowed) {
    return createRateLimitResponse(limit);
  }

  try {
    const body = await request.json().catch(() => null);
    const code = typeof body?.code === 'string' ? body.code : '';
    const subtotalKobo = Number(body?.subtotalKobo || 0);
    const deliveryState = typeof body?.deliveryState === 'string' ? body.deliveryState : '';
    const customerEmail = typeof body?.customerEmail === 'string' ? body.customerEmail : null;
    const cartItems = Array.isArray(body?.cartItems) ? body.cartItems : undefined;

    const result = await evaluatePromoFromDbAsync({
      code,
      subtotalKobo,
      deliveryState,
      customerEmail,
      cartItems,
    });

    return NextResponse.json(result);
  } catch {
    return NextResponse.json({
      valid: false,
      normalizedCode: null,
      discountKobo: 0,
      error: 'Unable to verify promo code right now.',
    });
  }
}
