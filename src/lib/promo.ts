/**
 * Client-safe & Server-shared Promo / Voucher Evaluation Rules
 * Always re-evaluated authoritatively on the server against DB `promotions` + cart items.
 */

export interface PromoRuleInput {
  code: string;
  title?: string;
  discountType: 'percentage' | 'fixed' | 'free_shipping';
  discountValue: number;
  minOrderKobo: number;
  maxDiscountKobo?: number | null;
  usageLimit?: number | null;
  perCustomerLimit?: number | null;
  usedCount?: number;
  appliesToCategories?: string[];
  appliesToProducts?: string[];
  lagosOnly?: boolean;
  startsAt?: string | null;
  expiresAt?: string | null;
  isActive: boolean;
}

export interface PromoEvaluationResult {
  valid: boolean;
  normalizedCode: string | null;
  discountKobo: number;
  freeLagosShipping?: boolean;
  label?: string;
  error?: string;
}

export const FALLBACK_PROMO_RULES: PromoRuleInput[] = [
  {
    code: 'DEEN10',
    title: '10% Storewide Drop Privilege',
    discountType: 'percentage',
    discountValue: 10,
    minOrderKobo: 0,
    maxDiscountKobo: null,
    lagosOnly: false,
    isActive: true,
  },
  {
    code: 'DRIPVIP',
    title: '₦5,000 VIP Bag Reduction',
    discountType: 'fixed',
    discountValue: 500000,
    minOrderKobo: 10000000,
    maxDiscountKobo: 500000,
    lagosOnly: false,
    isActive: true,
  },
  {
    code: 'FREESHIP',
    title: 'Free Lagos Tracked Delivery',
    discountType: 'free_shipping',
    discountValue: 0,
    minOrderKobo: 12000000,
    maxDiscountKobo: null,
    lagosOnly: true,
    isActive: true,
  },
];

export function evaluatePromotionRule(params: {
  rule: PromoRuleInput;
  subtotalKobo: number;
  deliveryState: string;
  cartItems?: Array<{ productId: string; category?: string; subtotalKobo: number }>;
  customerRedemptionCount?: number;
}): PromoEvaluationResult {
  const { rule, subtotalKobo, deliveryState } = params;
  const code = rule.code.trim().toUpperCase();

  if (!rule.isActive) {
    return { valid: false, normalizedCode: null, discountKobo: 0, error: `Promo code "${code}" is currently inactive.` };
  }

  const now = Date.now();
  if (rule.startsAt) {
    const startMs = new Date(rule.startsAt).getTime();
    if (!Number.isNaN(startMs) && now < startMs) {
      return { valid: false, normalizedCode: null, discountKobo: 0, error: `Promo code "${code}" is not active yet.` };
    }
  }
  if (rule.expiresAt) {
    const expMs = new Date(rule.expiresAt).getTime();
    if (!Number.isNaN(expMs) && now > expMs) {
      return { valid: false, normalizedCode: null, discountKobo: 0, error: `Promo code "${code}" has expired.` };
    }
  }

  if (rule.usageLimit !== null && rule.usageLimit !== undefined && (rule.usedCount ?? 0) >= rule.usageLimit) {
    return { valid: false, normalizedCode: null, discountKobo: 0, error: `Promo code "${code}" has reached its redemption limit.` };
  }

  if (
    rule.perCustomerLimit !== null &&
    rule.perCustomerLimit !== undefined &&
    (params.customerRedemptionCount ?? 0) >= rule.perCustomerLimit
  ) {
    return { valid: false, normalizedCode: null, discountKobo: 0, error: `You have already used "${code}" the maximum allowed number of times.` };
  }

  if (rule.lagosOnly) {
    const isLagos = deliveryState.trim().toLowerCase().includes('lagos');
    if (!isLagos) {
      return {
        valid: false,
        normalizedCode: null,
        discountKobo: 0,
        error: `Promo code "${code}" applies to Lagos State deliveries only.`,
      };
    }
  }

  // Category / Product targeting
  let eligibleSubtotalKobo = subtotalKobo;
  const restrictedCats = (rule.appliesToCategories || []).map((c) => c.toLowerCase());
  const restrictedProds = rule.appliesToProducts || [];

  if (params.cartItems && (restrictedCats.length > 0 || restrictedProds.length > 0)) {
    const matching = params.cartItems.filter((item) => {
      const catMatch = restrictedCats.length === 0 || (item.category ? restrictedCats.includes(item.category.toLowerCase()) : false);
      const prodMatch = restrictedProds.length === 0 || restrictedProds.includes(item.productId);
      return (restrictedCats.length > 0 && catMatch) || (restrictedProds.length > 0 && prodMatch);
    });
    if (matching.length === 0) {
      return {
        valid: false,
        normalizedCode: null,
        discountKobo: 0,
        error: `Promo code "${code}" does not apply to the items in your bag.`,
      };
    }
    eligibleSubtotalKobo = matching.reduce((sum, item) => sum + item.subtotalKobo, 0);
  }

  if (rule.minOrderKobo > 0 && eligibleSubtotalKobo < rule.minOrderKobo) {
    const minNaira = Math.round(rule.minOrderKobo / 100).toLocaleString();
    return {
      valid: false,
      normalizedCode: null,
      discountKobo: 0,
      error: `${code} requires a minimum qualifying subtotal of ₦${minNaira}.`,
    };
  }

  if (rule.discountType === 'free_shipping') {
    return {
      valid: true,
      normalizedCode: code,
      discountKobo: 0,
      freeLagosShipping: true,
      label: rule.title || 'Free Delivery Promotion',
    };
  }

  let discountKobo =
    rule.discountType === 'percentage'
      ? Math.round(eligibleSubtotalKobo * (Math.min(100, Math.max(0, rule.discountValue)) / 100))
      : Math.max(0, rule.discountValue);

  if (rule.maxDiscountKobo !== null && rule.maxDiscountKobo !== undefined && rule.maxDiscountKobo > 0) {
    discountKobo = Math.min(discountKobo, rule.maxDiscountKobo);
  }

  discountKobo = Math.min(discountKobo, eligibleSubtotalKobo);

  return {
    valid: true,
    normalizedCode: code,
    discountKobo,
    label: rule.title || code,
  };
}

export function evaluatePromoCode(params: {
  code?: string | null;
  subtotalKobo: number;
  deliveryState: string;
}): PromoEvaluationResult {
  const raw = (params.code || '').trim().toUpperCase();
  if (!raw) {
    return { valid: true, normalizedCode: null, discountKobo: 0 };
  }

  if (!/^[A-Z0-9_-]{3,24}$/.test(raw)) {
    return {
      valid: false,
      normalizedCode: null,
      discountKobo: 0,
      error: 'Invalid promo code format.',
    };
  }

  const rule = FALLBACK_PROMO_RULES.find((r) => r.code === raw);
  if (!rule) {
    return {
      valid: false,
      normalizedCode: null,
      discountKobo: 0,
      error: `Promo code "${raw}" is invalid or expired.`,
    };
  }

  return evaluatePromotionRule({
    rule,
    subtotalKobo: params.subtotalKobo,
    deliveryState: params.deliveryState,
  });
}
