import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  getDb,
  calculateDeliveryFee,
  getPaymentAttemptByReference,
  getLatestPaymentAttempt,
  markOrderPaidAtomic,
  markOrderPaymentState,
  updatePaymentAttemptStatus,
  validateAdminSession,
  flushTursoMirrorWrites,
} from './db';
import { calculateCartTotalWeightKg } from './shipping';
import { evaluatePromoFromDbSync } from './promoServer';
import { recordPromotionRedemptionAsync } from './enterpriseDb';
import {
  ADMIN_COOKIE_NAME,
  CUSTOMER_SESSION_COOKIE,
  RECENT_ORDERS_COOKIE,
  verifyOrderAccessToken,
  hasRecentOrderCookieAccess,
  verifySignedCustomerToken,
} from './auth';
import { sendOrderConfirmationEmail, sendAdminOrderAlertEmail } from './email';
import type { Order } from './types';

export interface CheckoutInput {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryLandmark?: string;
  deliveryCity: string;
  deliveryState: string;
  promoCode?: string;
  items: Array<{
    variantId: string;
    quantity: number;
  }>;
}

export interface CalculatedOrder {
  subtotalKobo: number;
  discountCode: string | null;
  discountKobo: number;
  deliveryFeeKobo: number;
  totalKobo: number;
  totalWeightKg: number;
  verifiedItems: Array<{
    productId: string;
    variantId: string;
    productNameSnapshot: string;
    variantNameSnapshot: string;
    unitPriceKoboSnapshot: number;
    quantity: number;
    subtotalKobo: number;
    imageUrlSnapshot: string | null;
  }>;
}

/**
 * AUTHORITATIVE SERVER-SIDE PRICE, PROMO, SHIPPING & INVENTORY VALIDATION
 * Never trusts prices, discounts, shipping fees, or payment totals sent by the browser.
 */
export function validateAndCalculateOrder(
  items: Array<{ variantId: string; quantity: number; customNote?: string }>,
  deliveryState: string,
  deliveryCity: string = '',
  deliveryAddress: string = '',
  promoCode?: string | null,
  customerEmail?: string | null,
  deliveryMethod: string = 'standard'
): CalculatedOrder {
  const db = getDb();

  if (!items || !Array.isArray(items) || items.length === 0) {
    throw new Error('Order must contain at least one item');
  }

  // Merge duplicate variant entries safely so stock checks cannot be bypassed by splitting lines
  const mergedQuantities = new Map<string, number>();
  const customNotesByVariant = new Map<string, string>();
  for (const item of items) {
    if (!item?.variantId || typeof item.variantId !== 'string') {
      throw new Error('Invalid item variant');
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 25) {
      throw new Error('Invalid item quantity (must be between 1 and 25)');
    }
    const prev = mergedQuantities.get(item.variantId) || 0;
    const combined = prev + item.quantity;
    if (combined > 25) {
      throw new Error('Maximum quantity per item variant is 25');
    }
    mergedQuantities.set(item.variantId, combined);
    if (typeof item.customNote === 'string' && item.customNote.trim()) {
      customNotesByVariant.set(item.variantId, item.customNote.trim().slice(0, 260));
    }
  }

  let subtotalKobo = 0;
  const verifiedItems: CalculatedOrder['verifiedItems'] = [];
  const itemsForWeight: Array<{ category?: string; name?: string; quantity: number }> = [];

  for (const [variantId, quantity] of mergedQuantities.entries()) {
    const row = db.prepare(`
      SELECT 
        v.id as variant_id,
        v.product_id,
        v.size,
        v.color,
        v.stock_quantity,
        v.price_override_kobo,
        p.name as product_name,
        p.category,
        p.price_kobo as product_price_kobo,
        p.sale_price_kobo,
        p.is_published,
        p.details_json,
        (
          SELECT image_url FROM product_images pi
          WHERE pi.product_id = p.id
          ORDER BY pi.is_primary DESC, pi.sort_order ASC
          LIMIT 1
        ) as primary_image_url
      FROM product_variants v
      JOIN products p ON v.product_id = p.id
      WHERE v.id = ?
    `).get(variantId) as {
      variant_id: string;
      product_id: string;
      size: string;
      color: string | null;
      stock_quantity: number;
      price_override_kobo: number | null;
      product_name: string;
      category: string;
      product_price_kobo: number;
      sale_price_kobo: number | null;
      is_published: number;
      details_json: string | null;
      primary_image_url: string | null;
    } | undefined;

    if (!row) {
      throw new Error(`Selected item variant is no longer available`);
    }

    if (row.is_published !== 1) {
      throw new Error(`Product "${row.product_name}" is currently unavailable`);
    }

    let parsedDetails: { orderType?: string; productionLeadTime?: string } = {};
    if (row.details_json) {
      try {
        parsedDetails = JSON.parse(row.details_json) || {};
      } catch {}
    }
    const orderType =
      parsedDetails.orderType === 'custom_made' || parsedDetails.orderType === 'preorder'
        ? parsedDetails.orderType
        : 'ready_stock';

    if (orderType === 'ready_stock' && row.stock_quantity < quantity) {
      throw new Error(
        row.stock_quantity === 0
          ? `"${row.product_name}" (Size: ${row.size}) just sold out.`
          : `Only ${row.stock_quantity} left in stock for "${row.product_name}" (Size: ${row.size}).`
      );
    }

    const unitPriceKobo =
      row.price_override_kobo !== null
        ? row.price_override_kobo
        : row.sale_price_kobo !== null && row.sale_price_kobo > 0 && row.sale_price_kobo < row.product_price_kobo
        ? row.sale_price_kobo
        : row.product_price_kobo;

    const itemSubtotalKobo = unitPriceKobo * quantity;
    subtotalKobo += itemSubtotalKobo;

    const noteText = customNotesByVariant.get(variantId);
    const modeTag =
      orderType === 'custom_made'
        ? ` [MADE TO ORDER${parsedDetails.productionLeadTime ? ` · ${parsedDetails.productionLeadTime}` : ''}]`
        : orderType === 'preorder'
        ? ` [PRE-ORDER${parsedDetails.productionLeadTime ? ` · ${parsedDetails.productionLeadTime}` : ''}]`
        : '';
    const noteSuffix = noteText ? ` — Custom Note: ${noteText}` : '';

    verifiedItems.push({
      productId: row.product_id,
      variantId: row.variant_id,
      productNameSnapshot: row.product_name,
      variantNameSnapshot: `Size: ${row.size}${row.color ? ` / ${row.color}` : ''}${modeTag}${noteSuffix}`,
      unitPriceKoboSnapshot: unitPriceKobo,
      quantity,
      subtotalKobo: itemSubtotalKobo,
      imageUrlSnapshot: row.primary_image_url || null,
    });

    itemsForWeight.push({
      category: row.category,
      name: row.product_name,
      quantity,
    });
  }

  let totalWeightKg = 1.0;
  try {
    totalWeightKg = calculateCartTotalWeightKg(itemsForWeight);
  } catch {
    totalWeightKg = 1.0;
  }

  const promoEval = evaluatePromoFromDbSync({
    code: promoCode,
    subtotalKobo,
    deliveryState,
    customerEmail,
    cartItems: verifiedItems.map((it, idx) => ({
      productId: it.productId,
      category: itemsForWeight[idx]?.category,
      subtotalKobo: it.subtotalKobo,
    })),
  });

  if (!promoEval.valid) {
    throw new Error(promoEval.error || 'Invalid promo code');
  }

  let deliveryFeeKobo = calculateDeliveryFee(
    deliveryState,
    subtotalKobo,
    deliveryCity,
    deliveryAddress,
    totalWeightKg,
    deliveryMethod
  );

  if (promoEval.freeLagosShipping && deliveryMethod !== 'pau_locker') {
    deliveryFeeKobo = 0;
  }

  const discountKobo = Math.min(promoEval.discountKobo, subtotalKobo);
  const totalKobo = Math.max(10000, subtotalKobo - discountKobo + deliveryFeeKobo);

  return {
    subtotalKobo,
    discountCode: promoEval.normalizedCode,
    discountKobo,
    deliveryFeeKobo,
    totalKobo,
    totalWeightKg,
    verifiedItems,
  };
}

/**
 * Resolves Paystack credentials from process.env with a hot-reload fallback to .env.local
 * so local development picks up updated keys immediately without requiring a server restart.
 */
export function getPaystackConfig(): { secretKey: string; publicKey: string } {
  let secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  let publicKey = (process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || '').trim();

  if (!secretKey || !publicKey) {
    try {
      const envPath = path.join(process.cwd(), '.env.local');
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf8');
        for (const rawLine of content.split('\n')) {
          const line = rawLine.trim();
          if (!line || line.startsWith('#')) continue;
          const eqIdx = line.indexOf('=');
          if (eqIdx <= 0) continue;
          const key = line.slice(0, eqIdx).trim();
          const val = line
            .slice(eqIdx + 1)
            .trim()
            .replace(/^["']|["']$/g, '');
          if (key === 'PAYSTACK_SECRET_KEY' && !secretKey && val) {
            secretKey = val;
          } else if (key === 'NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY' && !publicKey && val) {
            publicKey = val;
          }
        }
      }
    } catch {
      // Ignore file read errors in serverless environments
    }
  }

  return { secretKey, publicKey };
}

/**
 * Generates a cryptographically unique Paystack transaction reference per attempt.
 */
export function generatePaymentAttemptReference(orderReference: string): string {
  const cleanOrder = orderReference.replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase();
  const nonce = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `DDP-${cleanOrder}-${nonce}`;
}

/**
 * Verify Paystack Webhook Signature using HMAC-SHA512 in constant time (length-safe).
 */
export function verifyWebhookSignature(
  payload: string,
  signature: string,
  secretKey: string
): boolean {
  if (!signature || !secretKey || typeof signature !== 'string') return false;
  const cleanSig = signature.trim().toLowerCase();
  const hash = crypto.createHmac('sha512', secretKey).update(payload, 'utf8').digest('hex').toLowerCase();
  const hashBuf = Buffer.from(hash, 'utf8');
  const sigBuf = Buffer.from(cleanSig, 'utf8');
  if (hashBuf.length !== sigBuf.length) return false;
  return crypto.timingSafeEqual(hashBuf, sigBuf);
}

function parseCookiesFromHeader(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = decodeURIComponent(part.slice(eq + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

/**
 * Strict IDOR Authorization Check:
 * Customers can ONLY view/verify/pay their own orders (via verified session cookie,
 * signed order access token, recent-orders HttpOnly cookie, or authenticated admin session).
 */
export function authorizeOrderRequest(
  request: Request,
  order: Order,
  explicitAccessToken?: string | null
): { authorized: boolean; reason?: string } {
  const cookies = parseCookiesFromHeader(request.headers.get('cookie'));

  // 1. Admin session check
  const adminToken = cookies[ADMIN_COOKIE_NAME];
  if (adminToken && validateAdminSession(adminToken)) {
    return { authorized: true };
  }

  // 2. Explicit HMAC Order Access Token (query/body/header)
  const headerToken = request.headers.get('x-order-token');
  const candidateToken = explicitAccessToken || headerToken;
  if (candidateToken && verifyOrderAccessToken(candidateToken, order.orderReference, order.customerEmail)) {
    return { authorized: true };
  }

  // 3. Recent Orders HttpOnly browser cookie
  if (hasRecentOrderCookieAccess(cookies[RECENT_ORDERS_COOKIE], order.orderReference, order.customerEmail)) {
    return { authorized: true };
  }

  // 4. Signed-in Customer Session Cookie
  const custSession = verifySignedCustomerToken(cookies[CUSTOMER_SESSION_COOKIE]);
  if (custSession) {
    if (custSession.email.toLowerCase() === order.customerEmail.trim().toLowerCase()) {
      return { authorized: true };
    }
    return {
      authorized: false,
      reason: 'You are not authorized to access another customer’s order.',
    };
  }

  return {
    authorized: false,
    reason: 'Authentication or valid order access token required.',
  };
}

export interface PaystackReconcileResult {
  status:
    | 'paid'
    | 'processing'
    | 'pending'
    | 'failed'
    | 'abandoned'
    | 'amount_mismatch'
    | 'currency_mismatch'
    | 'invalid_reference'
    | 'provider_unavailable'
    | 'unconfigured';
  order: Order;
  newlyPaid?: boolean;
  channel?: string | null;
  paymentReference?: string | null;
  message: string;
}

/**
 * Authoritative Server-Side Paystack Transaction Verification & Reconciliation.
 * Validates reference ownership, currency (NGN), exact kobo amount, and idempotently settles order + emails.
 */
export async function verifyAndReconcileOrderPayment(params: {
  order: Order;
  paymentReference?: string | null;
  actor: 'verify_api' | 'return_reconcile' | 'status_poll';
}): Promise<PaystackReconcileResult> {
  const { order, actor } = params;

  if (order.paymentStatus === 'paid') {
    return {
      status: 'paid',
      order,
      newlyPaid: false,
      channel: order.paymentChannel || null,
      paymentReference: order.paymentReference || null,
      message: 'Payment already confirmed.',
    };
  }

  const latestAttempt = getLatestPaymentAttempt(order.orderReference);
  const candidateRef = (
    params.paymentReference ||
    latestAttempt?.attemptReference ||
    order.paymentReference ||
    ''
  ).trim();

  if (!candidateRef) {
    return {
      status: 'pending',
      order,
      message: 'No payment transaction has been submitted yet for this order.',
    };
  }

  // Validate reference belongs to THIS order if recorded in payment_attempts
  const knownAttempt = getPaymentAttemptByReference(candidateRef);
  if (knownAttempt && knownAttempt.orderReference !== order.orderReference) {
    return {
      status: 'invalid_reference',
      order,
      message: 'Transaction reference does not belong to this order.',
    };
  }

  const { secretKey: paystackSecret } = getPaystackConfig();
  if (!paystackSecret) {
    console.error('[payment-verify] Missing PAYSTACK_SECRET_KEY on server');
    return {
      status: 'unconfigured',
      order,
      message: 'Payment confirmation is temporarily unavailable. Please try again shortly.',
    };
  }

  try {
    const res = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(candidateRef)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12000),
        cache: 'no-store',
      }
    );

    const payload = await res.json().catch(() => null);
    if (!res.ok || !payload || payload.status !== true || !payload.data) {
      const providerMsg = payload?.message || 'Transaction not yet confirmed on Paystack.';
      if (res.status >= 500) {
        return {
          status: 'provider_unavailable',
          order,
          message: 'Payment gateway is temporarily unreachable. Your order is safe — retrying shortly.',
        };
      }
      return {
        status: 'pending',
        order,
        paymentReference: candidateRef,
        message: providerMsg,
      };
    }

    const tx = payload.data;
    const txRef = String(tx.reference || candidateRef);
    const metaOrderRef = tx.metadata?.orderReference
      ? String(tx.metadata.orderReference)
      : null;

    // Enforce strict binding between Paystack transaction and this exact Deen Drip order
    const belongsToOrder =
      (knownAttempt && knownAttempt.orderReference === order.orderReference) ||
      metaOrderRef === order.orderReference ||
      txRef === order.orderReference;

    if (!belongsToOrder) {
      return {
        status: 'invalid_reference',
        order,
        message: 'Transaction reference could not be matched to this order.',
      };
    }

    const txCurrency = String(tx.currency || 'NGN').toUpperCase();
    if (txCurrency !== 'NGN') {
      return {
        status: 'currency_mismatch',
        order,
        message: `Unexpected transaction currency (${txCurrency}). Expected NGN.`,
      };
    }

    const txStatus = String(tx.status || '').toLowerCase();
    const txAmount = Number(tx.amount);
    const txChannel = tx.channel ? String(tx.channel) : null;
    const gatewayResponse = tx.gateway_response ? String(tx.gateway_response) : null;

    if (txStatus === 'success') {
      if (!Number.isFinite(txAmount) || txAmount !== order.totalKobo) {
        updatePaymentAttemptStatus(txRef, 'failed', txChannel, 'Amount mismatch');
        return {
          status: 'amount_mismatch',
          order,
          message: 'Verified payment amount does not match the server order total.',
        };
      }

      const settled = markOrderPaidAtomic({
        orderReference: order.orderReference,
        providerReference: txRef,
        providerTxId: tx.id ? String(tx.id) : null,
        amountKobo: txAmount,
        currency: txCurrency,
        channel: txChannel,
        gatewayResponse,
        paidAt: tx.paid_at ? String(tx.paid_at) : null,
        actor: actor === 'status_poll' ? 'verify_api' : actor,
        rawSummary: JSON.stringify({
          id: tx.id,
          reference: txRef,
          channel: txChannel,
          gateway_response: gatewayResponse,
          paid_at: tx.paid_at,
        }),
      });

      const finalOrder = settled.order || order;
      await flushTursoMirrorWrites();

      if (settled.newlyPaid && settled.order) {
        if (settled.order.discountCode) {
          recordPromotionRedemptionAsync({
            code: settled.order.discountCode,
            orderReference: settled.order.orderReference,
            customerEmail: settled.order.customerEmail,
            discountKobo: settled.order.discountKobo || 0,
            orderTotalKobo: settled.order.totalKobo,
          }).catch(err => console.error('[payment-verify] Promo redemption log error:', err));
        }
        sendOrderConfirmationEmail(settled.order).catch(err =>
          console.error('[payment-verify] Confirmation email error:', err)
        );
        sendAdminOrderAlertEmail(settled.order).catch(err =>
          console.error('[payment-verify] Admin alert email error:', err)
        );
      }

      return {
        status: 'paid',
        order: finalOrder,
        newlyPaid: settled.newlyPaid,
        channel: txChannel,
        paymentReference: txRef,
        message: 'Payment verified and confirmed.',
      };
    }

    if (['ongoing', 'pending', 'processing', 'queued'].includes(txStatus)) {
      updatePaymentAttemptStatus(txRef, 'processing', txChannel, gatewayResponse);
      markOrderPaymentState({
        orderReference: order.orderReference,
        paymentStatus: 'processing',
        paymentReference: txRef,
        channel: txChannel,
        actor,
        note: gatewayResponse || `Paystack status: ${txStatus}`,
      });
      return {
        status: 'processing',
        order: { ...order, paymentStatus: 'processing', paymentReference: txRef, paymentChannel: txChannel },
        channel: txChannel,
        paymentReference: txRef,
        message:
          'Your bank transfer or payment is currently processing. We will confirm your order automatically as soon as Paystack settles it.',
      };
    }

    if (['failed', 'reversed'].includes(txStatus)) {
      updatePaymentAttemptStatus(txRef, 'failed', txChannel, gatewayResponse);
      markOrderPaymentState({
        orderReference: order.orderReference,
        paymentStatus: 'failed',
        paymentReference: txRef,
        channel: txChannel,
        actor,
        note: gatewayResponse || 'Payment failed at gateway',
      });
      return {
        status: 'failed',
        order: { ...order, paymentStatus: 'failed', paymentReference: txRef, paymentChannel: txChannel },
        channel: txChannel,
        paymentReference: txRef,
        message:
          gatewayResponse || 'Your payment could not be completed. Your order is saved — you can safely retry.',
      };
    }

    // 'abandoned' or unsubmitted popup
    updatePaymentAttemptStatus(txRef, 'abandoned', txChannel, gatewayResponse);
    return {
      status: 'abandoned',
      order,
      channel: txChannel,
      paymentReference: txRef,
      message: 'Payment has not been completed yet. You can resume or retry safely.',
    };
  } catch (err) {
    console.warn('[paystack-reconcile] Network/timeout error:', err instanceof Error ? err.message : err);
    return {
      status: 'provider_unavailable',
      order,
      paymentReference: candidateRef,
      message: 'Temporary connection issue while checking payment status. Your order is safe.',
    };
  }
}
