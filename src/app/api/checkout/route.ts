import { NextRequest, NextResponse } from 'next/server';
import { validateAndCalculateOrder, authorizeOrderRequest } from '@/lib/payment';
import {
  createOrderWithItems,
  getOrderByReferenceAsync,
  cancelUnpaidOrderAndRestoreStock,
  flushTursoMirrorWrites,
  syncCatalogFromTursoAsync,
} from '@/lib/db';
import { getStoreSettingsAsync, getPromotionsAsync } from '@/lib/enterpriseDb';
import {
  CUSTOMER_SESSION_COOKIE,
  RECENT_ORDERS_COOKIE,
  appendRecentOrderCookieValue,
  createOrderAccessToken,
  generateOrderReference,
  verifySignedCustomerToken,
} from '@/lib/auth';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';
import { cleanPlainText, sanitizeEmail, sanitizeIdentifier } from '@/lib/sanitize';
import {
  verifyCsrfOrigin,
  createCsrfForbiddenResponse,
  safeServerError,
} from '@/lib/security';
import { validatePhoneInput } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    if (!verifyCsrfOrigin(request)) {
      return createCsrfForbiddenResponse();
    }

    const storeSettings = await getStoreSettingsAsync();
    if (storeSettings.maintenance_mode === 'true' || storeSettings.checkout_enabled === 'false') {
      return NextResponse.json(
        { error: 'Checkout is temporarily paused for maintenance. Please check back shortly.' },
        { status: 503 }
      );
    }

    // Keep local promo cache & Turso catalog synced before authoritative sync checkout validation
    await Promise.all([
      getPromotionsAsync(false).catch(() => {}),
      syncCatalogFromTursoAsync().catch(() => {}),
    ]);

    // Rate Limiting: max 12 order creations per 10 minutes per IP
    const rateCheck = checkRateLimit(request, 'checkout-order', 12, 600);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(
        rateCheck,
        'Too many checkout requests. Please wait a moment before trying again.'
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid checkout payload.' }, { status: 400 });
    }

    const {
      customerName,
      customerEmail,
      customerPhone,
      deliveryAddress,
      deliveryLandmark,
      deliveryCity,
      deliveryState,
      deliveryMethod,
      promoCode,
      idempotencyKey,
      replaceOrderReference,
      replaceOrderAccessToken,
      items,
    } = body;

    const cleanName = cleanPlainText(customerName, 100);
    if (!cleanName || cleanName.length < 2) {
      return NextResponse.json({ error: 'Please enter your full name.' }, { status: 400 });
    }

    const cleanMail = sanitizeEmail(customerEmail);
    if (!cleanMail) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }

    const phoneCheck = validatePhoneInput(String(customerPhone || ''));
    if (!phoneCheck.valid) {
      return NextResponse.json(
        { error: phoneCheck.error || 'Please enter a valid Nigerian phone number.' },
        { status: 400 }
      );
    }

    const cleanAddr = cleanPlainText(deliveryAddress, 300);
    if (!cleanAddr || cleanAddr.length < 5) {
      return NextResponse.json(
        { error: 'Please enter a complete street delivery address.' },
        { status: 400 }
      );
    }

    const cleanLandmark = deliveryLandmark ? cleanPlainText(deliveryLandmark, 200) : null;
    const cleanCity = cleanPlainText(deliveryCity, 100);
    const cleanState = cleanPlainText(deliveryState, 100);
    if (!cleanCity || !cleanState) {
      return NextResponse.json(
        { error: 'Please select both your delivery state and city / LGA.' },
        { status: 400 }
      );
    }

    const allowedMethods = new Set(['standard', 'express', 'stockpile', 'pau_locker', 'unlisted']);
    const cleanMethod = allowedMethods.has(String(deliveryMethod || '').trim().toLowerCase())
      ? String(deliveryMethod).trim().toLowerCase()
      : 'standard';

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Your shopping bag is empty.' }, { status: 400 });
    }

    if (items.length > 50) {
      return NextResponse.json({ error: 'Cart item limit exceeded.' }, { status: 400 });
    }

    const headerIdem = request.headers.get('idempotency-key');
    const rawIdem = String(headerIdem || idempotencyKey || '').trim();
    const safeIdempotencyKey = rawIdem ? cleanPlainText(rawIdem, 120) : null;

    // If replacing an earlier unpaid draft order (e.g. customer edited cart or delivery state),
    // verify ownership first and atomically restore its reserved stock before creating the updated order.
    if (replaceOrderReference) {
      const prevRef = sanitizeIdentifier(replaceOrderReference, 32);
      if (prevRef) {
        const prevOrder = await getOrderByReferenceAsync(prevRef);
        if (prevOrder && ['pending', 'failed'].includes(prevOrder.paymentStatus)) {
          // Do not cancel if it is the exact same idempotency key we are about to reuse
          if (!safeIdempotencyKey || prevOrder.idempotencyKey !== safeIdempotencyKey) {
            const authCheck = authorizeOrderRequest(
              request,
              prevOrder,
              replaceOrderAccessToken ? String(replaceOrderAccessToken) : null
            );
            if (authCheck.authorized) {
              cancelUnpaidOrderAndRestoreStock(
                prevRef,
                'customer',
                'Replaced by updated checkout details'
              );
            }
          }
        }
      }
    }

    // Authoritative server-side price, promo, stock & weight-tier shipping calculation
    let calculation;
    try {
      calculation = validateAndCalculateOrder(
        items,
        cleanState,
        cleanCity,
        cleanAddr,
        promoCode ? String(promoCode) : null,
        cleanMail,
        cleanMethod
      );
    } catch (calcErr: unknown) {
      const msg = calcErr instanceof Error ? calcErr.message : 'Unable to validate cart items.';
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const sessionCustomer = verifySignedCustomerToken(
      request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value
    );

    const orderReference = generateOrderReference();

    let order;
    try {
      order = createOrderWithItems({
        orderReference,
        customerId: sessionCustomer?.id || null,
        customerName: cleanName,
        customerEmail: cleanMail,
        customerPhone: phoneCheck.normalized,
        deliveryAddress: cleanAddr,
        deliveryLandmark: cleanLandmark,
        deliveryCity: cleanCity,
        deliveryState: cleanState,
        deliveryMethod: cleanMethod,
        deliveryFeeKobo: calculation.deliveryFeeKobo,
        discountCode: calculation.discountCode,
        discountKobo: calculation.discountKobo,
        subtotalKobo: calculation.subtotalKobo,
        totalKobo: calculation.totalKobo,
        idempotencyKey: safeIdempotencyKey,
        items: calculation.verifiedItems,
      });
    } catch (orderErr: unknown) {
      const msg = orderErr instanceof Error ? orderErr.message : 'Could not create order.';
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const orderAccessToken = createOrderAccessToken(order.orderReference, order.customerEmail);
    const isSecure =
      request.nextUrl.protocol === 'https:' ||
      request.headers.get('x-forwarded-proto') === 'https';

    const existingRecent = request.cookies.get(RECENT_ORDERS_COOKIE)?.value;
    const updatedRecent = appendRecentOrderCookieValue(existingRecent, orderAccessToken);

    const response = NextResponse.json({
      success: true,
      orderReference: order.orderReference,
      orderAccessToken,
      subtotalKobo: order.subtotalKobo,
      discountCode: order.discountCode || null,
      discountKobo: order.discountKobo || 0,
      deliveryFeeKobo: order.deliveryFeeKobo,
      totalKobo: order.totalKobo,
      customerEmail: order.customerEmail,
      paymentStatus: order.paymentStatus,
      expiresAt: order.expiresAt || null,
    });

    await flushTursoMirrorWrites();

    response.cookies.set(RECENT_ORDERS_COOKIE, updatedRecent, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });

    return response;
  } catch (error: unknown) {
    return safeServerError('checkout-post', error, 'Checkout processing failed. Please try again.');
  }
}
