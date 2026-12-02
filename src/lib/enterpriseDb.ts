import crypto from 'node:crypto';
import { getDb } from './db';
import { getTursoClient } from './turso';
import {
  hashPassword,
  verifyPassword,
  verifySignedAdminToken,
  createSignedAdminToken,
} from './auth';
import {
  normalizeAdminRole,
  resolveAdminPermissions,
  type AdminPermission,
  type AdminRoleSlug,
} from './adminRbac';

let localEnterpriseMigrated = false;
let tursoEnterpriseMigrated = false;

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  name: string;
  role: AdminRoleSlug;
  rawRole: string;
  permissions: AdminPermission[];
  permissionsJson: string | null;
  sessionVersion: number;
  mfaEnabled: boolean;
  iat: number;
}

export interface PromotionRecord {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: 'percentage' | 'fixed' | 'free_shipping';
  discountValue: number; // percentage (1-100) or kobo for fixed
  minOrderKobo: number;
  maxDiscountKobo: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  usedCount: number;
  appliesToCategories: string[];
  appliesToProducts: string[];
  lagosOnly: boolean;
  campaignTag: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  revenueGeneratedKobo: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryMovementRecord {
  id: string;
  productId: string;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  previousQty: number;
  changeQty: number;
  newQty: number;
  reason: string;
  referenceType: string | null;
  referenceId: string | null;
  actorId: string | null;
  actorName: string;
  createdAt: string;
}

export interface RefundRecord {
  id: string;
  orderId: number;
  orderReference: string;
  paymentReference: string;
  paystackRefundId: string | null;
  amountKobo: number;
  reason: string;
  restockItems: boolean;
  status: 'pending' | 'processed' | 'failed';
  initiatedBy: string;
  initiatedByEmail: string;
  providerResponse: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  adminId: string;
  adminEmail: string;
  actorRole: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  detail: string | null;
  beforeJson: string | null;
  afterJson: string | null;
  reason: string | null;
  ipAddress: string | null;
  createdAt: string;
}

const ENTERPRISE_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS inventory_movements (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    variant_id TEXT NOT NULL,
    sku TEXT NOT NULL,
    product_name TEXT NOT NULL,
    variant_label TEXT NOT NULL,
    previous_qty INTEGER NOT NULL,
    change_qty INTEGER NOT NULL,
    new_qty INTEGER NOT NULL,
    reason TEXT NOT NULL,
    reference_type TEXT,
    reference_id TEXT,
    actor_id TEXT,
    actor_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_inv_movements_variant ON inventory_movements(variant_id)`,
  `CREATE INDEX IF NOT EXISTS idx_inv_movements_created ON inventory_movements(created_at)`,
  `CREATE TABLE IF NOT EXISTS promotions (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    discount_type TEXT NOT NULL,
    discount_value INTEGER NOT NULL DEFAULT 0,
    min_order_kobo INTEGER NOT NULL DEFAULT 0,
    max_discount_kobo INTEGER,
    usage_limit INTEGER,
    per_customer_limit INTEGER,
    used_count INTEGER NOT NULL DEFAULT 0,
    applies_to_categories_json TEXT,
    applies_to_products_json TEXT,
    lagos_only INTEGER NOT NULL DEFAULT 0,
    campaign_tag TEXT,
    starts_at TEXT,
    expires_at TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    revenue_generated_kobo INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_promotions_code ON promotions(code)`,
  `CREATE TABLE IF NOT EXISTS promotion_redemptions (
    id TEXT PRIMARY KEY,
    promotion_code TEXT NOT NULL,
    order_reference TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    discount_kobo INTEGER NOT NULL,
    order_total_kobo INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_promo_redemptions_code ON promotion_redemptions(promotion_code)`,
  `CREATE INDEX IF NOT EXISTS idx_promo_redemptions_email ON promotion_redemptions(customer_email)`,
  `CREATE TABLE IF NOT EXISTS refunds (
    id TEXT PRIMARY KEY,
    order_id INTEGER NOT NULL,
    order_reference TEXT NOT NULL,
    payment_reference TEXT NOT NULL,
    paystack_refund_id TEXT,
    amount_kobo INTEGER NOT NULL,
    reason TEXT NOT NULL,
    restock_items INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    initiated_by TEXT NOT NULL,
    initiated_by_email TEXT NOT NULL,
    provider_response TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_refunds_order ON refunds(order_reference)`,
  `CREATE TABLE IF NOT EXISTS customer_profiles_meta (
    email TEXT PRIMARY KEY,
    notes TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    is_suspended INTEGER NOT NULL DEFAULT 0,
    updated_by TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS customer_notes_log (
    id TEXT PRIMARY KEY,
    customer_email TEXT NOT NULL,
    note TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cust_notes_email ON customer_notes_log(customer_email)`,
  `CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    data_base64 TEXT NOT NULL,
    alt_text TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS delivery_zones (
    id TEXT PRIMARY KEY,
    zone_name TEXT NOT NULL,
    state_match TEXT NOT NULL,
    fee_kobo INTEGER NOT NULL,
    free_threshold_kobo INTEGER,
    estimated_window TEXT DEFAULT '2–4 Business Days',
    delivery_method TEXT DEFAULT 'Tracked Doorstep Courier',
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS store_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS admin_audit_log (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL,
    admin_email TEXT NOT NULL,
    actor_role TEXT,
    action TEXT NOT NULL,
    resource_type TEXT,
    resource_id TEXT,
    detail TEXT,
    before_json TEXT,
    after_json TEXT,
    reason TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_log(created_at)`,
];

const ALTER_STATEMENTS = [
  `ALTER TABLE admins ADD COLUMN is_active INTEGER DEFAULT 1`,
  `ALTER TABLE admins ADD COLUMN permissions_json TEXT`,
  `ALTER TABLE admins ADD COLUMN session_version INTEGER DEFAULT 1`,
  `ALTER TABLE admins ADD COLUMN failed_login_count INTEGER DEFAULT 0`,
  `ALTER TABLE admins ADD COLUMN locked_until INTEGER`,
  `ALTER TABLE admins ADD COLUMN mfa_enabled INTEGER DEFAULT 0`,
  `ALTER TABLE admins ADD COLUMN last_login_at TEXT`,
  `ALTER TABLE admins ADD COLUMN invited_by TEXT`,
  `ALTER TABLE admin_sessions ADD COLUMN ip_address TEXT`,
  `ALTER TABLE admin_sessions ADD COLUMN user_agent TEXT`,
  `ALTER TABLE admin_sessions ADD COLUMN last_seen_at TEXT`,
  `ALTER TABLE admin_audit_log ADD COLUMN actor_role TEXT`,
  `ALTER TABLE admin_audit_log ADD COLUMN before_json TEXT`,
  `ALTER TABLE admin_audit_log ADD COLUMN after_json TEXT`,
  `ALTER TABLE admin_audit_log ADD COLUMN reason TEXT`,
  `ALTER TABLE admin_audit_log ADD COLUMN ip_address TEXT`,
  `ALTER TABLE products ADD COLUMN short_description TEXT`,
  `ALTER TABLE products ADD COLUMN collection TEXT`,
  `ALTER TABLE products ADD COLUMN sku TEXT`,
  `ALTER TABLE products ADD COLUMN compare_at_kobo INTEGER`,
  `ALTER TABLE products ADD COLUMN cost_kobo INTEGER`,
  `ALTER TABLE products ADD COLUMN status TEXT DEFAULT 'active'`,
  `ALTER TABLE products ADD COLUMN low_stock_threshold INTEGER DEFAULT 5`,
  `ALTER TABLE products ADD COLUMN seo_title TEXT`,
  `ALTER TABLE products ADD COLUMN seo_description TEXT`,
  `ALTER TABLE products ADD COLUMN tags_json TEXT`,
  `ALTER TABLE products ADD COLUMN scheduled_publish_at TEXT`,
  `ALTER TABLE product_variants ADD COLUMN reserved_quantity INTEGER DEFAULT 0`,
  `ALTER TABLE product_variants ADD COLUMN low_stock_threshold INTEGER DEFAULT 3`,
  `ALTER TABLE product_variants ADD COLUMN is_available INTEGER DEFAULT 1`,
  `ALTER TABLE product_variants ADD COLUMN image_url TEXT`,
  `ALTER TABLE delivery_zones ADD COLUMN estimated_window TEXT DEFAULT '2–4 Business Days'`,
  `ALTER TABLE delivery_zones ADD COLUMN delivery_method TEXT DEFAULT 'Tracked Doorstep Courier'`,
  `ALTER TABLE contact_inquiries ADD COLUMN status TEXT DEFAULT 'open'`,
  `ALTER TABLE contact_inquiries ADD COLUMN admin_reply TEXT`,
  `ALTER TABLE contact_inquiries ADD COLUMN replied_at TEXT`,
];

const DEFAULT_PROMOTIONS: Array<{
  id: string;
  code: string;
  title: string;
  description: string;
  discount_type: 'percentage' | 'fixed' | 'free_shipping';
  discount_value: number;
  min_order_kobo: number;
  max_discount_kobo: number | null;
  lagos_only: number;
  campaign_tag: string;
}> = [
  {
    id: 'promo-deen10',
    code: 'DEEN10',
    title: '10% Storewide Drop Privilege',
    description: '10% reduction applied across all heavyweight tees, truckers, cargo pants and essentials.',
    discount_type: 'percentage',
    discount_value: 10,
    min_order_kobo: 0,
    max_discount_kobo: null,
    lagos_only: 0,
    campaign_tag: 'Official Release',
  },
  {
    id: 'promo-dripvip',
    code: 'DRIPVIP',
    title: '₦5,000 VIP Bag Reduction',
    description: 'Instant ₦5,000 price drop deducted on curated bags of ₦100,000 or more.',
    discount_type: 'fixed',
    discount_value: 500000,
    min_order_kobo: 10000000,
    max_discount_kobo: 500000,
    lagos_only: 0,
    campaign_tag: 'VIP Loyalty',
  },
  {
    id: 'promo-freeship',
    code: 'FREESHIP',
    title: 'Free Lagos Tracked Delivery',
    description: 'Tracked door-to-door delivery across all Lagos State zones on qualifying orders ₦120,000 and above.',
    discount_type: 'free_shipping',
    discount_value: 0,
    min_order_kobo: 12000000,
    max_discount_kobo: null,
    lagos_only: 1,
    campaign_tag: 'Logistics Drop',
  },
];

const DEFAULT_DELIVERY_ZONES = [
  {
    id: 'zone-lagos-island',
    zone_name: 'Lagos Island & Lekki Corridor',
    state_match: 'Lagos (Ikoyi, VI, Lekki Phase 1, Oniru, Chevron)',
    fee_kobo: 350000,
    free_threshold_kobo: 12000000,
    estimated_window: '24–48 Hours',
    delivery_method: 'Direct Dispatch Rider',
    is_active: 1,
    sort_order: 1,
  },
  {
    id: 'zone-lagos-mainland',
    zone_name: 'Lagos Mainland Urban',
    state_match: 'Lagos (Ikeja, Yaba, Surulere, Gbagada, Maryland, Magodo)',
    fee_kobo: 300000,
    free_threshold_kobo: 12000000,
    estimated_window: '24–48 Hours',
    delivery_method: 'Direct Dispatch Rider',
    is_active: 1,
    sort_order: 2,
  },
  {
    id: 'zone-lagos-ajah',
    zone_name: 'Lekki Suburbs & Ajah Axis',
    state_match: 'Lagos (Ajah, Sangotedo, VGC, Lakowe)',
    fee_kobo: 450000,
    free_threshold_kobo: 12000000,
    estimated_window: '24–48 Hours',
    delivery_method: 'Direct Dispatch Rider',
    is_active: 1,
    sort_order: 3,
  },
  {
    id: 'zone-lagos-outskirts',
    zone_name: 'Lagos Outskirts & Extended Borders',
    state_match: 'Lagos (Ikorodu, Epe, Badagry, Alimosho, Berger)',
    fee_kobo: 550000,
    free_threshold_kobo: 12000000,
    estimated_window: '48 Hours',
    delivery_method: 'Tracked Dispatch Rider',
    is_active: 1,
    sort_order: 4,
  },
  {
    id: 'zone-southwest',
    zone_name: 'South West & Near Cities',
    state_match: 'Oyo, Ogun, Osun, Ondo, Ekiti, Benin, Warri, Ilorin',
    fee_kobo: 750000,
    free_threshold_kobo: null,
    estimated_window: '2–4 Business Days',
    delivery_method: 'Interstate Tracked Courier (Base ≤ 2kg)',
    is_active: 1,
    sort_order: 5,
  },
  {
    id: 'zone-nationwide',
    zone_name: 'Abuja, North, East & South-South',
    state_match: 'Abuja (FCT), Rivers, Kano, Kaduna, Enugu & All Other States',
    fee_kobo: 1450000,
    free_threshold_kobo: null,
    estimated_window: '3–5 Business Days',
    delivery_method: 'Nationwide Air/Road Tracked Courier (Base ≤ 2kg)',
    is_active: 1,
    sort_order: 6,
  },
];

export const DEFAULT_STORE_SETTINGS: Record<string, string> = {
  store_name: 'Deen Drip',
  support_email: 'orders@deendrip.shop',
  support_phone: '+234 810 000 0000',
  business_address: 'Lagos Studio Hub, Lagos, Nigeria',
  currency: 'NGN',
  free_shipping_threshold_kobo: '12000000',
  order_prefix: 'DD',
  stock_reservation_minutes: '45',
  maintenance_mode: 'false',
  checkout_enabled: 'true',
  paystack_channels_json: JSON.stringify(['card', 'bank_transfer', 'ussd', 'bank']),
  instagram_url: 'https://www.instagram.com/deendripclothing',
  tiktok_url: 'https://www.tiktok.com/@deendrip_clothing',
  twitter_url: '',
  whatsapp_number: '',
  announcement_bar_enabled: 'true',
  announcement_bar: 'FREE LAGOS DELIVERY ON ORDERS OVER ₦120,000 • ACTIVE DROP PRIVILEGES LIVE',
  announcement_link: '/vouchers',
  hero_headline_primary: 'Made to Move.',
  hero_headline_secondary: 'Grounded in Faith.',
  hero_mobile_line1: 'WEAR',
  hero_mobile_line2: 'YOUR DEEN.',
  hero_subtitle:
    'Everyday streetwear with purpose. Premium essentials, relaxed fits, and quality you can feel.',
  hero_primary_cta_label: 'SHOP THE COLLECTION',
  hero_primary_cta_href: '/shop',
  hero_secondary_cta_label: 'EXPLORE OUR STYLE',
  hero_secondary_cta_href: '/collections',
  hero_specs_line: '280–400 GSM Heavyweight · Free Lagos Delivery on Orders Above ₦120,000',
  about_headline: 'Faith, Identity & Heavyweight Architecture.',
  about_body:
    'Designed in Lagos for the global movement, Deen Drip merges modest cultural identity with uncompromising 280–400 GSM streetwear construction.',
  return_policy_summary:
    'Unworn, unwashed garments with original tags attached are eligible for size exchange within 7 days of delivery.',
  shipping_policy_summary:
    'Lagos orders dispatch within 24–48 hours. Nationwide orders ship via tracked courier within 2–5 business days.',
};

export function ensureLocalEnterpriseSchema(): void {
  if (localEnterpriseMigrated) return;
  const db = getDb();

  for (const sql of ENTERPRISE_TABLES_SQL) {
    try {
      db.exec(sql);
    } catch {
      // Ignore if already exists
    }
  }

  for (const sql of ALTER_STATEMENTS) {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  }

  const now = new Date().toISOString();

  // Backfill product status from is_published where needed
  try {
    db.exec(`UPDATE products SET status = CASE WHEN is_published = 1 THEN 'active' ELSE 'draft' END WHERE status IS NULL OR status = ''`);
  } catch {
    // Ignore
  }

  // Ensure default superadmin / owner always exists locally
  try {
    const adminCount = (db.prepare('SELECT COUNT(*) as c FROM admins').get() as { c: number }).c;
    if (adminCount === 0) {
      const { hash, salt } = hashPassword(process.env.INITIAL_ADMIN_PASSWORD || 'DeenDripAdmin2026!');
      db.prepare(`
        INSERT INTO admins (id, email, password_hash, salt, name, role, is_active, session_version, created_at)
        VALUES (?, ?, ?, ?, ?, 'owner', 1, 1, ?)
      `).run('admin-owner-1', 'admin@deendrip.com', hash, salt, 'Deen Drip Owner', now);
    }
  } catch {
    // Ignore
  }

  // Seed default promotions if empty
  try {
    const promoCount = (db.prepare('SELECT COUNT(*) as c FROM promotions').get() as { c: number }).c;
    if (promoCount === 0) {
      const stmt = db.prepare(`
        INSERT OR IGNORE INTO promotions (
          id, code, title, description, discount_type, discount_value,
          min_order_kobo, max_discount_kobo, lagos_only, campaign_tag,
          is_active, used_count, revenue_generated_kobo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, ?, ?)
      `);
      for (const p of DEFAULT_PROMOTIONS) {
        stmt.run(
          p.id,
          p.code,
          p.title,
          p.description,
          p.discount_type,
          p.discount_value,
          p.min_order_kobo,
          p.max_discount_kobo,
          p.lagos_only,
          p.campaign_tag,
          now,
          now
        );
      }
    }
  } catch {
    // Ignore
  }

  // Seed comprehensive Nigerian delivery zones if only old 2-row seed or empty
  try {
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO delivery_zones (
        id, zone_name, state_match, fee_kobo, free_threshold_kobo,
        estimated_window, delivery_method, is_active, sort_order, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const z of DEFAULT_DELIVERY_ZONES) {
      stmt.run(
        z.id,
        z.zone_name,
        z.state_match,
        z.fee_kobo,
        z.free_threshold_kobo,
        z.estimated_window,
        z.delivery_method,
        z.is_active,
        z.sort_order,
        now
      );
    }
  } catch {
    // Ignore
  }

  // Seed default store settings without overwriting admin edits
  try {
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO store_settings (key, value, updated_at) VALUES (?, ?, ?)`
    );
    for (const [k, v] of Object.entries(DEFAULT_STORE_SETTINGS)) {
      stmt.run(k, v, now);
    }
  } catch {
    // Ignore
  }

  localEnterpriseMigrated = true;
}

export async function ensureEnterpriseSchemaAsync(): Promise<void> {
  ensureLocalEnterpriseSchema();
  if (tursoEnterpriseMigrated) return;

  const turso = getTursoClient();
  if (!turso) return;

  try {
    for (const sql of ENTERPRISE_TABLES_SQL) {
      await turso.execute(sql).catch(() => {});
    }
    for (const sql of ALTER_STATEMENTS) {
      await turso.execute(sql).catch(() => {});
    }

    const now = new Date().toISOString();

    // Seed promotions in Turso if empty
    const promoRes = await turso.execute('SELECT COUNT(*) as c FROM promotions');
    if (Number(promoRes.rows[0]?.c || 0) === 0) {
      for (const p of DEFAULT_PROMOTIONS) {
        await turso
          .execute({
            sql: `INSERT OR IGNORE INTO promotions (
              id, code, title, description, discount_type, discount_value,
              min_order_kobo, max_discount_kobo, lagos_only, campaign_tag,
              is_active, used_count, revenue_generated_kobo, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, ?, ?)`,
            args: [
              p.id,
              p.code,
              p.title,
              p.description,
              p.discount_type,
              p.discount_value,
              p.min_order_kobo,
              p.max_discount_kobo,
              p.lagos_only,
              p.campaign_tag,
              now,
              now,
            ],
          })
          .catch(() => {});
      }
    }

    // Seed delivery zones in Turso
    for (const z of DEFAULT_DELIVERY_ZONES) {
      await turso
        .execute({
          sql: `INSERT OR IGNORE INTO delivery_zones (
            id, zone_name, state_match, fee_kobo, free_threshold_kobo,
            estimated_window, delivery_method, is_active, sort_order, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            z.id,
            z.zone_name,
            z.state_match,
            z.fee_kobo,
            z.free_threshold_kobo,
            z.estimated_window,
            z.delivery_method,
            z.is_active,
            z.sort_order,
            now,
          ],
        })
        .catch(() => {});
    }

    // Seed store settings in Turso
    for (const [k, v] of Object.entries(DEFAULT_STORE_SETTINGS)) {
      await turso
        .execute({
          sql: `INSERT OR IGNORE INTO store_settings (key, value, updated_at) VALUES (?, ?, ?)`,
          args: [k, v, now],
        })
        .catch(() => {});
    }

    tursoEnterpriseMigrated = true;
  } catch (err) {
    console.warn('Turso enterprise schema sync warning:', err);
  }
}

// ============================================================================
// IMMUTABLE SECURITY AUDIT TRAIL (Synced to SQLite + Turso)
// ============================================================================
export async function recordAdminAudit(params: {
  adminId: string;
  adminEmail: string;
  actorRole?: string | null;
  action: string;
  resourceType?: string | null;
  resourceId?: string | null;
  detail?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  ipAddress?: string | null;
}): Promise<void> {
  ensureLocalEnterpriseSchema();
  const id = `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const beforeJson = params.before !== undefined ? JSON.stringify(params.before) : null;
  const afterJson = params.after !== undefined ? JSON.stringify(params.after) : null;

  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO admin_audit_log (
        id, admin_id, admin_email, actor_role, action, resource_type, resource_id,
        detail, before_json, after_json, reason, ip_address, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      params.adminId,
      params.adminEmail,
      params.actorRole || null,
      params.action,
      params.resourceType || null,
      params.resourceId || null,
      params.detail || null,
      beforeJson,
      afterJson,
      params.reason || null,
      params.ipAddress || null,
      now
    );
  } catch (err) {
    console.error('Local audit log write error:', err);
  }

  const turso = getTursoClient();
  if (turso) {
    await ensureEnterpriseSchemaAsync();
    await turso
      .execute({
        sql: `INSERT INTO admin_audit_log (
          id, admin_id, admin_email, actor_role, action, resource_type, resource_id,
          detail, before_json, after_json, reason, ip_address, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          params.adminId,
          params.adminEmail,
          params.actorRole || null,
          params.action,
          params.resourceType || null,
          params.resourceId || null,
          params.detail || null,
          beforeJson,
          afterJson,
          params.reason || null,
          params.ipAddress || null,
          now,
        ],
      })
      .catch((err) => console.error('Turso audit log write error:', err));
  }
}

// ============================================================================
// REVOCABLE ADMIN AUTHENTICATION, LOCKOUT & SESSION VALIDATION
// ============================================================================
const MAX_ADMIN_LOGIN_ATTEMPTS = 5;
const ADMIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

export async function authenticateAdminCredentials(params: {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<
  | {
      success: true;
      token: string;
      admin: AuthenticatedAdmin;
    }
  | {
      success: false;
      status: number;
      error: string;
    }
> {
  await ensureEnterpriseSchemaAsync();
  const cleanEmail = params.email.trim().toLowerCase();
  const db = getDb();
  const turso = getTursoClient();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  interface RawAdminRow {
    id: string;
    email: string;
    password_hash: string;
    salt: string;
    name: string;
    role: string;
    is_active: number | null;
    permissions_json: string | null;
    session_version: number | null;
    failed_login_count: number | null;
    locked_until: number | null;
    mfa_enabled: number | null;
  }

  let adminRow: RawAdminRow | null = null;

  if (turso) {
    try {
      const rs = await turso.execute({
        sql: `SELECT id, email, password_hash, salt, name, role, is_active, permissions_json,
                     session_version, failed_login_count, locked_until, mfa_enabled
              FROM admins WHERE LOWER(email) = ? LIMIT 1`,
        args: [cleanEmail],
      });
      if (rs.rows.length > 0) {
        const r = rs.rows[0];
        adminRow = {
          id: String(r.id),
          email: String(r.email),
          password_hash: String(r.password_hash),
          salt: String(r.salt),
          name: String(r.name),
          role: String(r.role),
          is_active: r.is_active === null || r.is_active === undefined ? 1 : Number(r.is_active),
          permissions_json: r.permissions_json ? String(r.permissions_json) : null,
          session_version: Number(r.session_version || 1),
          failed_login_count: Number(r.failed_login_count || 0),
          locked_until: r.locked_until ? Number(r.locked_until) : null,
          mfa_enabled: Number(r.mfa_enabled || 0),
        };
      }
    } catch {
      // Fallback to local SQLite
    }
  }

  if (!adminRow) {
    const local = db
      .prepare(
        `SELECT id, email, password_hash, salt, name, role, is_active, permissions_json,
                session_version, failed_login_count, locked_until, mfa_enabled
         FROM admins WHERE LOWER(email) = ? LIMIT 1`
      )
      .get(cleanEmail) as RawAdminRow | undefined;
    if (local) {
      adminRow = local;
    }
  }

  if (!adminRow) {
    // Constant-work dummy hash to prevent timing user enumeration
    hashPassword(params.password);
    await recordAdminAudit({
      adminId: 'unauthenticated',
      adminEmail: cleanEmail,
      action: 'LOGIN_FAILED',
      resourceType: 'auth',
      detail: 'Unknown administrator email',
      ipAddress: params.ipAddress,
    });
    return { success: false, status: 401, error: 'Invalid email or password.' };
  }

  if (adminRow.is_active === 0) {
    await recordAdminAudit({
      adminId: adminRow.id,
      adminEmail: adminRow.email,
      actorRole: adminRow.role,
      action: 'LOGIN_BLOCKED_SUSPENDED',
      resourceType: 'auth',
      ipAddress: params.ipAddress,
    });
    return {
      success: false,
      status: 403,
      error: 'This staff account has been suspended. Contact the store owner.',
    };
  }

  if (adminRow.locked_until && adminRow.locked_until > nowMs) {
    const mins = Math.max(1, Math.ceil((adminRow.locked_until - nowMs) / 60000));
    return {
      success: false,
      status: 429,
      error: `Account temporarily locked after repeated failed attempts. Try again in ${mins} minute(s).`,
    };
  }

  const validPw = verifyPassword(params.password, adminRow.password_hash, adminRow.salt);
  if (!validPw) {
    const nextFails = (adminRow.failed_login_count || 0) + 1;
    const lockUntil = nextFails >= MAX_ADMIN_LOGIN_ATTEMPTS ? nowMs + ADMIN_LOCKOUT_MS : null;

    try {
      db.prepare(
        `UPDATE admins SET failed_login_count = ?, locked_until = ? WHERE id = ?`
      ).run(nextFails, lockUntil, adminRow.id);
    } catch {}

    if (turso) {
      await turso
        .execute({
          sql: `UPDATE admins SET failed_login_count = ?, locked_until = ? WHERE id = ?`,
          args: [nextFails, lockUntil, adminRow.id],
        })
        .catch(() => {});
    }

    await recordAdminAudit({
      adminId: adminRow.id,
      adminEmail: adminRow.email,
      actorRole: adminRow.role,
      action: lockUntil ? 'LOGIN_ACCOUNT_LOCKED' : 'LOGIN_FAILED',
      resourceType: 'auth',
      detail: `Failed attempt ${nextFails}/${MAX_ADMIN_LOGIN_ATTEMPTS}`,
      ipAddress: params.ipAddress,
    });

    return { success: false, status: 401, error: 'Invalid email or password.' };
  }

  // Successful authentication: reset lockout counters & record last_login_at
  const sessionVersion = adminRow.session_version || 1;
  const token = createSignedAdminToken(
    {
      id: adminRow.id,
      email: adminRow.email,
      name: adminRow.name,
      role: adminRow.role,
      sessionVersion,
    },
    7
  );

  const sessId = `asess-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const expiresAt = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();

  try {
    // Sync admin record locally so local cache is fresh and accurate
    db.prepare(`
      INSERT INTO admins (
        id, email, password_hash, salt, name, role, is_active, permissions_json,
        session_version, failed_login_count, locked_until, mfa_enabled, last_login_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, 0, NULL, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        email = excluded.email,
        password_hash = excluded.password_hash,
        salt = excluded.salt,
        name = excluded.name,
        role = excluded.role,
        is_active = 1,
        permissions_json = excluded.permissions_json,
        session_version = excluded.session_version,
        failed_login_count = 0,
        locked_until = NULL,
        last_login_at = excluded.last_login_at
    `).run(
      adminRow.id,
      adminRow.email,
      adminRow.password_hash,
      adminRow.salt,
      adminRow.name,
      adminRow.role,
      adminRow.permissions_json,
      sessionVersion,
      adminRow.mfa_enabled || 0,
      nowIso,
      nowIso
    );

    db.prepare(`DELETE FROM admin_sessions WHERE expires_at < ?`).run(nowIso);
    db.prepare(`
      INSERT INTO admin_sessions (id, admin_id, token, ip_address, user_agent, last_seen_at, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sessId,
      adminRow.id,
      token,
      params.ipAddress || null,
      (params.userAgent || '').slice(0, 240) || null,
      nowIso,
      nowIso,
      expiresAt
    );
  } catch (err) {
    console.error('Local admin session write error:', err);
  }

  if (turso) {
    await turso
      .execute({
        sql: `UPDATE admins SET failed_login_count = 0, locked_until = NULL, last_login_at = ? WHERE id = ?`,
        args: [nowIso, adminRow.id],
      })
      .catch(() => {});

    await turso
      .execute({
        sql: `INSERT OR REPLACE INTO admin_sessions (
          id, admin_id, token, ip_address, user_agent, last_seen_at, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          sessId,
          adminRow.id,
          token,
          params.ipAddress || null,
          (params.userAgent || '').slice(0, 240) || null,
          nowIso,
          nowIso,
          expiresAt,
        ],
      })
      .catch((err) => console.error('Turso admin session write error:', err));
  }

  const normalizedRole = normalizeAdminRole(adminRow.role);
  const permissions = resolveAdminPermissions(normalizedRole, adminRow.permissions_json);

  await recordAdminAudit({
    adminId: adminRow.id,
    adminEmail: adminRow.email,
    actorRole: normalizedRole,
    action: 'LOGIN_SUCCESS',
    resourceType: 'auth',
    detail: `Signed in (${normalizedRole})`,
    ipAddress: params.ipAddress,
  });

  return {
    success: true,
    token,
    admin: {
      id: adminRow.id,
      email: adminRow.email,
      name: adminRow.name,
      role: normalizedRole,
      rawRole: adminRow.role,
      permissions,
      permissionsJson: adminRow.permissions_json,
      sessionVersion,
      mfaEnabled: Boolean(adminRow.mfa_enabled),
      iat: nowMs,
    },
  };
}

/**
 * Verifies BOTH cryptographic token integrity AND live DB session + active staff status.
 * Ensures logout, staff suspension, role changes, and session revocation take effect immediately!
 */
export async function verifyLiveAdminSession(token: string): Promise<AuthenticatedAdmin | null> {
  if (!token) return null;
  const signed = verifySignedAdminToken(token);
  if (!signed) return null;

  ensureLocalEnterpriseSchema();
  const nowIso = new Date().toISOString();
  const turso = getTursoClient();

  if (turso) {
    try {
      await ensureEnterpriseSchemaAsync();
      const rs = await turso.execute({
        sql: `SELECT a.id, a.email, a.name, a.role, a.is_active, a.permissions_json, a.session_version, a.mfa_enabled
              FROM admin_sessions s
              JOIN admins a ON a.id = s.admin_id
              WHERE s.token = ? AND s.expires_at > ?
              LIMIT 1`,
        args: [token, nowIso],
      });
      if (rs.rows.length === 0) {
        return null;
      }
      const r = rs.rows[0];
      if (r.is_active !== null && r.is_active !== undefined && Number(r.is_active) === 0) {
        return null;
      }
      const dbVer = Number(r.session_version || 1);
      if (signed.sessionVersion !== dbVer) {
        return null;
      }
      const role = normalizeAdminRole(String(r.role));
      const permissionsJson = r.permissions_json ? String(r.permissions_json) : null;
      return {
        id: String(r.id),
        email: String(r.email),
        name: String(r.name),
        role,
        rawRole: String(r.role),
        permissions: resolveAdminPermissions(role, permissionsJson),
        permissionsJson,
        sessionVersion: dbVer,
        mfaEnabled: Boolean(Number(r.mfa_enabled || 0)),
        iat: signed.iat,
      };
    } catch {
      // Fall through to local SQLite verification if Turso has transient network hiccup
    }
  }

  try {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT a.id, a.email, a.name, a.role, a.is_active, a.permissions_json, a.session_version, a.mfa_enabled
         FROM admin_sessions s
         JOIN admins a ON a.id = s.admin_id
         WHERE s.token = ? AND s.expires_at > ?
         LIMIT 1`
      )
      .get(token, nowIso) as
      | {
          id: string;
          email: string;
          name: string;
          role: string;
          is_active: number | null;
          permissions_json: string | null;
          session_version: number | null;
          mfa_enabled: number | null;
        }
      | undefined;

    if (!row) return null;
    if (row.is_active !== null && row.is_active !== undefined && Number(row.is_active) === 0) {
      return null;
    }
    const dbVer = Number(row.session_version || 1);
    if (signed.sessionVersion !== dbVer) {
      return null;
    }
    const role = normalizeAdminRole(row.role);
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role,
      rawRole: row.role,
      permissions: resolveAdminPermissions(role, row.permissions_json),
      permissionsJson: row.permissions_json,
      sessionVersion: dbVer,
      mfaEnabled: Boolean(row.mfa_enabled),
      iat: signed.iat,
    };
  } catch {
    return null;
  }
}

export async function revokeAdminSessionToken(token: string): Promise<void> {
  ensureLocalEnterpriseSchema();
  try {
    const db = getDb();
    db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
  } catch {}

  const turso = getTursoClient();
  if (turso) {
    await turso
      .execute({
        sql: 'DELETE FROM admin_sessions WHERE token = ?',
        args: [token],
      })
      .catch(() => {});
  }
}

export async function revokeAllSessionsForAdmin(adminId: string): Promise<void> {
  ensureLocalEnterpriseSchema();
  try {
    const db = getDb();
    db.prepare('UPDATE admins SET session_version = COALESCE(session_version, 1) + 1 WHERE id = ?').run(
      adminId
    );
    db.prepare('DELETE FROM admin_sessions WHERE admin_id = ?').run(adminId);
  } catch {}

  const turso = getTursoClient();
  if (turso) {
    await turso
      .execute({
        sql: 'UPDATE admins SET session_version = COALESCE(session_version, 1) + 1 WHERE id = ?',
        args: [adminId],
      })
      .catch(() => {});
    await turso
      .execute({
        sql: 'DELETE FROM admin_sessions WHERE admin_id = ?',
        args: [adminId],
      })
      .catch(() => {});
  }
}

// ============================================================================
// STORE SETTINGS & CMS (Dual-DB Synced)
// ============================================================================
export function getStoreSettingsSync(): Record<string, string> {
  ensureLocalEnterpriseSchema();
  const out: Record<string, string> = { ...DEFAULT_STORE_SETTINGS };
  try {
    const db = getDb();
    const rows = db.prepare('SELECT key, value FROM store_settings').all() as Array<{
      key: string;
      value: string;
    }>;
    for (const r of rows) {
      out[r.key] = r.value;
    }
  } catch {}
  return out;
}

export async function getStoreSettingsAsync(): Promise<Record<string, string>> {
  await ensureEnterpriseSchemaAsync();
  const out: Record<string, string> = { ...DEFAULT_STORE_SETTINGS };
  const turso = getTursoClient();

  if (turso) {
    try {
      const rs = await turso.execute('SELECT key, value FROM store_settings');
      for (const r of rs.rows) {
        out[String(r.key)] = String(r.value ?? '');
      }
      return out;
    } catch {}
  }

  return getStoreSettingsSync();
}

export async function upsertStoreSettingsAsync(
  updates: Record<string, string>
): Promise<Record<string, string>> {
  await ensureEnterpriseSchemaAsync();
  const now = new Date().toISOString();
  const db = getDb();

  const stmt = db.prepare(`
    INSERT INTO store_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);
  for (const [k, v] of Object.entries(updates)) {
    stmt.run(k, String(v ?? ''), now);
  }

  const turso = getTursoClient();
  if (turso) {
    for (const [k, v] of Object.entries(updates)) {
      await turso
        .execute({
          sql: `INSERT INTO store_settings (key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          args: [k, String(v ?? ''), now],
        })
        .catch((err) => console.error('Turso store_settings upsert error:', err));
    }
  }

  return getStoreSettingsAsync();
}

// ============================================================================
// PROMOTIONS / DISCOUNTS ENGINE (Dual-DB Synced)
// ============================================================================
function mapPromoRow(r: Record<string, unknown>): PromotionRecord {
  let categories: string[] = [];
  let products: string[] = [];
  try {
    if (r.applies_to_categories_json) {
      categories = JSON.parse(String(r.applies_to_categories_json));
    }
  } catch {}
  try {
    if (r.applies_to_products_json) {
      products = JSON.parse(String(r.applies_to_products_json));
    }
  } catch {}

  return {
    id: String(r.id),
    code: String(r.code).toUpperCase(),
    title: String(r.title || ''),
    description: String(r.description || ''),
    discountType: (r.discount_type as PromotionRecord['discountType']) || 'percentage',
    discountValue: Number(r.discount_value || 0),
    minOrderKobo: Number(r.min_order_kobo || 0),
    maxDiscountKobo:
      r.max_discount_kobo !== null && r.max_discount_kobo !== undefined
        ? Number(r.max_discount_kobo)
        : null,
    usageLimit:
      r.usage_limit !== null && r.usage_limit !== undefined ? Number(r.usage_limit) : null,
    perCustomerLimit:
      r.per_customer_limit !== null && r.per_customer_limit !== undefined
        ? Number(r.per_customer_limit)
        : null,
    usedCount: Number(r.used_count || 0),
    appliesToCategories: Array.isArray(categories) ? categories : [],
    appliesToProducts: Array.isArray(products) ? products : [],
    lagosOnly: Number(r.lagos_only || 0) === 1,
    campaignTag: r.campaign_tag ? String(r.campaign_tag) : null,
    startsAt: r.starts_at ? String(r.starts_at) : null,
    expiresAt: r.expires_at ? String(r.expires_at) : null,
    isActive: Number(r.is_active ?? 1) === 1,
    revenueGeneratedKobo: Number(r.revenue_generated_kobo || 0),
    createdBy: r.created_by ? String(r.created_by) : null,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

export function getPromotionsSync(activeOnly = false): PromotionRecord[] {
  ensureLocalEnterpriseSchema();
  const db = getDb();
  const sql = activeOnly
    ? `SELECT * FROM promotions WHERE is_active = 1 ORDER BY created_at DESC`
    : `SELECT * FROM promotions ORDER BY created_at DESC`;
  const rows = db.prepare(sql).all() as Array<Record<string, unknown>>;
  return rows.map(mapPromoRow);
}

export async function getPromotionsAsync(activeOnly = false): Promise<PromotionRecord[]> {
  await ensureEnterpriseSchemaAsync();
  const turso = getTursoClient();
  if (turso) {
    try {
      const sql = activeOnly
        ? `SELECT * FROM promotions WHERE is_active = 1 ORDER BY created_at DESC`
        : `SELECT * FROM promotions ORDER BY created_at DESC`;
      const rs = await turso.execute(sql);
      const list = rs.rows.map((r) => mapPromoRow(r as unknown as Record<string, unknown>));
      // Mirror active promos to local SQLite so sync checkout validation stays 100% consistent!
      try {
        const db = getDb();
        const stmt = db.prepare(`
          INSERT OR REPLACE INTO promotions (
            id, code, title, description, discount_type, discount_value,
            min_order_kobo, max_discount_kobo, usage_limit, per_customer_limit,
            used_count, applies_to_categories_json, applies_to_products_json,
            lagos_only, campaign_tag, starts_at, expires_at, is_active,
            revenue_generated_kobo, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const p of list) {
          stmt.run(
            p.id,
            p.code,
            p.title,
            p.description,
            p.discountType,
            p.discountValue,
            p.minOrderKobo,
            p.maxDiscountKobo,
            p.usageLimit,
            p.perCustomerLimit,
            p.usedCount,
            JSON.stringify(p.appliesToCategories),
            JSON.stringify(p.appliesToProducts),
            p.lagosOnly ? 1 : 0,
            p.campaignTag,
            p.startsAt,
            p.expiresAt,
            p.isActive ? 1 : 0,
            p.revenueGeneratedKobo,
            p.createdBy,
            p.createdAt,
            p.updatedAt
          );
        }
      } catch {}
      return list;
    } catch {}
  }
  return getPromotionsSync(activeOnly);
}

export async function recordPromotionRedemptionAsync(params: {
  code: string;
  orderReference: string;
  customerEmail: string;
  discountKobo: number;
  orderTotalKobo: number;
}): Promise<void> {
  await ensureEnterpriseSchemaAsync();
  const cleanCode = params.code.trim().toUpperCase();
  if (!cleanCode) return;
  const id = `red-${params.orderReference}`;
  const now = new Date().toISOString();
  const email = params.customerEmail.trim().toLowerCase();

  try {
    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM promotion_redemptions WHERE id = ?')
      .get(id);
    if (!existing) {
      db.prepare(`
        INSERT INTO promotion_redemptions (id, promotion_code, order_reference, customer_email, discount_kobo, order_total_kobo, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, cleanCode, params.orderReference, email, params.discountKobo, params.orderTotalKobo, now);
      db.prepare(`
        UPDATE promotions
        SET used_count = used_count + 1,
            revenue_generated_kobo = revenue_generated_kobo + ?,
            updated_at = ?
        WHERE code = ?
      `).run(params.orderTotalKobo, now, cleanCode);
    }
  } catch {}

  const turso = getTursoClient();
  if (turso) {
    try {
      const check = await turso.execute({
        sql: 'SELECT id FROM promotion_redemptions WHERE id = ?',
        args: [id],
      });
      if (check.rows.length === 0) {
        await turso.execute({
          sql: `INSERT INTO promotion_redemptions (id, promotion_code, order_reference, customer_email, discount_kobo, order_total_kobo, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [id, cleanCode, params.orderReference, email, params.discountKobo, params.orderTotalKobo, now],
        });
        await turso.execute({
          sql: `UPDATE promotions
                SET used_count = used_count + 1,
                    revenue_generated_kobo = revenue_generated_kobo + ?,
                    updated_at = ?
                WHERE code = ?`,
          args: [params.orderTotalKobo, now, cleanCode],
        });
      }
    } catch {}
  }
}

// ============================================================================
// INVENTORY MOVEMENT AUDIT LEDGER (Dual-DB Synced)
// ============================================================================
export async function recordInventoryMovementAsync(params: {
  productId: string;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  previousQty: number;
  changeQty: number;
  newQty: number;
  reason: string;
  referenceType?: string | null;
  referenceId?: string | null;
  actorId?: string | null;
  actorName: string;
}): Promise<void> {
  ensureLocalEnterpriseSchema();
  const id = `imov-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();

  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO inventory_movements (
        id, product_id, variant_id, sku, product_name, variant_label,
        previous_qty, change_qty, new_qty, reason, reference_type, reference_id,
        actor_id, actor_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      params.productId,
      params.variantId,
      params.sku || params.variantId,
      params.productName,
      params.variantLabel,
      params.previousQty,
      params.changeQty,
      params.newQty,
      params.reason,
      params.referenceType || null,
      params.referenceId || null,
      params.actorId || null,
      params.actorName,
      now
    );
  } catch (err) {
    console.error('Local inventory movement log error:', err);
  }

  const turso = getTursoClient();
  if (turso) {
    await ensureEnterpriseSchemaAsync();
    await turso
      .execute({
        sql: `INSERT INTO inventory_movements (
          id, product_id, variant_id, sku, product_name, variant_label,
          previous_qty, change_qty, new_qty, reason, reference_type, reference_id,
          actor_id, actor_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          params.productId,
          params.variantId,
          params.sku || params.variantId,
          params.productName,
          params.variantLabel,
          params.previousQty,
          params.changeQty,
          params.newQty,
          params.reason,
          params.referenceType || null,
          params.referenceId || null,
          params.actorId || null,
          params.actorName,
          now,
        ],
      })
      .catch((err) => console.error('Turso inventory movement log error:', err));
  }
}

// ============================================================================
// ORDER STATUS STATE MACHINE VALIDATION
// ============================================================================
const ALLOWED_FULFILLMENT_TRANSITIONS: Record<string, string[]> = {
  pending: ['pending', 'processing', 'shipped', 'out_for_delivery', 'cancelled'],
  processing: ['processing', 'shipped', 'out_for_delivery', 'cancelled'],
  shipped: ['shipped', 'out_for_delivery', 'delivered', 'cancelled'],
  out_for_delivery: ['out_for_delivery', 'delivered', 'shipped', 'cancelled'],
  delivered: ['delivered'], // Terminal — cannot revert delivered order casually
  cancelled: ['cancelled'], // Terminal — cancelled orders cannot be shipped
};

export function validateFulfillmentTransition(
  currentStatus: string,
  nextStatus: string,
  paymentStatus: string
): { allowed: boolean; error?: string } {
  const cur = (currentStatus || 'pending').toLowerCase();
  const next = (nextStatus || '').toLowerCase();

  if (cur === next) return { allowed: true };

  // Never allow dispatching or delivering an unpaid/failed/refunded order!
  if (
    (next === 'shipped' || next === 'out_for_delivery' || next === 'delivered') &&
    paymentStatus !== 'paid'
  ) {
    return {
      allowed: false,
      error: `Cannot mark order as "${next}" while payment status is "${paymentStatus}". Payment must be verified first.`,
    };
  }

  const allowedTargets = ALLOWED_FULFILLMENT_TRANSITIONS[cur] || ['processing', 'cancelled'];
  if (!allowedTargets.includes(next)) {
    return {
      allowed: false,
      error: `Invalid order workflow transition from "${cur}" to "${next}".`,
    };
  }

  return { allowed: true };
}
