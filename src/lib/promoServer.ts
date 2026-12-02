import { getDb } from './db';
import { getTursoClient } from './turso';
import { ensureEnterpriseSchemaAsync, ensureLocalEnterpriseSchema } from './enterpriseDb';
import {
  evaluatePromotionRule,
  type PromoEvaluationResult,
  type PromoRuleInput,
} from './promo';

interface PromoRow {
  code: string;
  title: string;
  discount_type: 'percentage' | 'fixed' | 'free_shipping';
  discount_value: number;
  min_order_kobo: number;
  max_discount_kobo: number | null;
  usage_limit: number | null;
  per_customer_limit: number | null;
  used_count: number;
  applies_to_categories_json: string | null;
  applies_to_products_json: string | null;
  lagos_only: number;
  starts_at: string | null;
  expires_at: string | null;
  is_active: number;
}

function rowToRule(row: PromoRow): PromoRuleInput {
  let cats: string[] = [];
  let prods: string[] = [];
  try {
    if (row.applies_to_categories_json) cats = JSON.parse(row.applies_to_categories_json);
  } catch {}
  try {
    if (row.applies_to_products_json) prods = JSON.parse(row.applies_to_products_json);
  } catch {}

  return {
    code: String(row.code).toUpperCase(),
    title: String(row.title || row.code),
    discountType: row.discount_type || 'percentage',
    discountValue: Number(row.discount_value || 0),
    minOrderKobo: Number(row.min_order_kobo || 0),
    maxDiscountKobo: row.max_discount_kobo !== null && row.max_discount_kobo !== undefined ? Number(row.max_discount_kobo) : null,
    usageLimit: row.usage_limit !== null && row.usage_limit !== undefined ? Number(row.usage_limit) : null,
    perCustomerLimit: row.per_customer_limit !== null && row.per_customer_limit !== undefined ? Number(row.per_customer_limit) : null,
    usedCount: Number(row.used_count || 0),
    appliesToCategories: Array.isArray(cats) ? cats : [],
    appliesToProducts: Array.isArray(prods) ? prods : [],
    lagosOnly: Number(row.lagos_only || 0) === 1,
    startsAt: row.starts_at || null,
    expiresAt: row.expires_at || null,
    isActive: Number(row.is_active ?? 1) === 1,
  };
}

/**
 * Authoritative server-side synchronous promo evaluator against synced DB `promotions` + `promotion_redemptions`.
 */
export function evaluatePromoFromDbSync(params: {
  code?: string | null;
  subtotalKobo: number;
  deliveryState: string;
  customerEmail?: string | null;
  cartItems?: Array<{ productId: string; category?: string; subtotalKobo: number }>;
}): PromoEvaluationResult {
  const raw = (params.code || '').trim().toUpperCase();
  if (!raw) {
    return { valid: true, normalizedCode: null, discountKobo: 0 };
  }
  if (!/^[A-Z0-9_-]{3,24}$/.test(raw)) {
    return { valid: false, normalizedCode: null, discountKobo: 0, error: 'Invalid promo code format.' };
  }

  ensureLocalEnterpriseSchema();
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM promotions WHERE UPPER(code) = ? LIMIT 1')
    .get(raw) as PromoRow | undefined;

  if (!row) {
    return {
      valid: false,
      normalizedCode: null,
      discountKobo: 0,
      error: `Promo code "${raw}" is invalid or expired.`,
    };
  }

  let customerRedemptionCount = 0;
  if (params.customerEmail && row.per_customer_limit) {
    const cleanEmail = params.customerEmail.trim().toLowerCase();
    const red = db
      .prepare('SELECT COUNT(*) as c FROM promotion_redemptions WHERE UPPER(promotion_code) = ? AND LOWER(customer_email) = ?')
      .get(raw, cleanEmail) as { c: number };
    customerRedemptionCount = red?.c || 0;
  }

  return evaluatePromotionRule({
    rule: rowToRule(row),
    subtotalKobo: params.subtotalKobo,
    deliveryState: params.deliveryState,
    cartItems: params.cartItems,
    customerRedemptionCount,
  });
}

/**
 * Turso-first async promo evaluator (keeps local SQLite cache synced automatically).
 */
export async function evaluatePromoFromDbAsync(params: {
  code?: string | null;
  subtotalKobo: number;
  deliveryState: string;
  customerEmail?: string | null;
  cartItems?: Array<{ productId: string; category?: string; subtotalKobo: number }>;
}): Promise<PromoEvaluationResult> {
  const raw = (params.code || '').trim().toUpperCase();
  if (!raw) {
    return { valid: true, normalizedCode: null, discountKobo: 0 };
  }
  if (!/^[A-Z0-9_-]{3,24}$/.test(raw)) {
    return { valid: false, normalizedCode: null, discountKobo: 0, error: 'Invalid promo code format.' };
  }

  await ensureEnterpriseSchemaAsync();
  const turso = getTursoClient();

  if (turso) {
    try {
      const rs = await turso.execute({
        sql: 'SELECT * FROM promotions WHERE UPPER(code) = ? LIMIT 1',
        args: [raw],
      });
      if (rs.rows.length > 0) {
        const r = rs.rows[0] as unknown as PromoRow;
        let customerRedemptionCount = 0;
        if (params.customerEmail && r.per_customer_limit) {
          const cnt = await turso.execute({
            sql: 'SELECT COUNT(*) as c FROM promotion_redemptions WHERE UPPER(promotion_code) = ? AND LOWER(customer_email) = ?',
            args: [raw, params.customerEmail.trim().toLowerCase()],
          });
          customerRedemptionCount = Number(cnt.rows[0]?.c || 0);
        }

        return evaluatePromotionRule({
          rule: rowToRule(r),
          subtotalKobo: params.subtotalKobo,
          deliveryState: params.deliveryState,
          cartItems: params.cartItems,
          customerRedemptionCount,
        });
      }
      // If not found in Turso, fall through only if Turso had an error; otherwise invalid code
      return {
        valid: false,
        normalizedCode: null,
        discountKobo: 0,
        error: `Promo code "${raw}" is invalid or expired.`,
      };
    } catch {
      // Fallback to local SQLite
    }
  }

  return evaluatePromoFromDbSync(params);
}
