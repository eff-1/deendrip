/**
 * DEEN DRIP ENTERPRISE ROLE-BASED ACCESS CONTROL (RBAC)
 * Enforced strictly on the server for every API route and operational mutation.
 */

export type AdminRoleSlug =
  | 'owner'
  | 'admin'
  | 'order_manager'
  | 'inventory_manager'
  | 'customer_support'
  | 'marketing_manager'
  | 'finance_manager'
  | 'content_manager';

export type AdminPermission =
  | 'dashboard.view'
  | 'analytics.view'
  | 'products.view'
  | 'products.manage'
  | 'products.cost_view'
  | 'products.delete'
  | 'inventory.view'
  | 'inventory.manage'
  | 'orders.view'
  | 'orders.manage'
  | 'payments.view'
  | 'payments.refund'
  | 'customers.view'
  | 'customers.manage'
  | 'discounts.manage'
  | 'shipping.manage'
  | 'cms.manage'
  | 'notifications.manage'
  | 'reports.export'
  | 'staff.manage'
  | 'settings.manage'
  | 'audit.view';

export const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  'dashboard.view',
  'analytics.view',
  'products.view',
  'products.manage',
  'products.cost_view',
  'products.delete',
  'inventory.view',
  'inventory.manage',
  'orders.view',
  'orders.manage',
  'payments.view',
  'payments.refund',
  'customers.view',
  'customers.manage',
  'discounts.manage',
  'shipping.manage',
  'cms.manage',
  'notifications.manage',
  'reports.export',
  'staff.manage',
  'settings.manage',
  'audit.view',
] as const;

export const PERMISSION_METADATA: Record<
  AdminPermission,
  { label: string; category: string; description: string }
> = {
  'dashboard.view': {
    label: 'View Dashboard',
    category: 'Overview',
    description: 'Access operational overview and daily status indicators.',
  },
  'analytics.view': {
    label: 'View Financial Analytics',
    category: 'Overview',
    description: 'View full revenue trends, product performance, and conversion reports.',
  },
  'products.view': {
    label: 'View Catalog',
    category: 'Catalog & Inventory',
    description: 'Browse products, variants, SKUs, and media.',
  },
  'products.manage': {
    label: 'Manage Products',
    category: 'Catalog & Inventory',
    description: 'Create, edit, duplicate, publish, and archive products & variants.',
  },
  'products.cost_view': {
    label: 'View & Edit Cost Price',
    category: 'Catalog & Inventory',
    description: 'Access confidential unit cost prices and gross margin metrics.',
  },
  'products.delete': {
    label: 'Delete Products',
    category: 'Catalog & Inventory',
    description: 'Permanently delete products from the catalog.',
  },
  'inventory.view': {
    label: 'View Inventory',
    category: 'Catalog & Inventory',
    description: 'Inspect variant stock quantities, alerts, and movement history.',
  },
  'inventory.manage': {
    label: 'Adjust & Restock Inventory',
    category: 'Catalog & Inventory',
    description: 'Perform stock adjustments, restocking, and low-stock threshold updates.',
  },
  'orders.view': {
    label: 'View Orders',
    category: 'Fulfillment',
    description: 'View customer orders, packing slips, invoices, and timelines.',
  },
  'orders.manage': {
    label: 'Manage Orders & Dispatch',
    category: 'Fulfillment',
    description: 'Update fulfillment stages, waybills, internal notes, and order cancellations.',
  },
  'payments.view': {
    label: 'View Payments & Ledger',
    category: 'Finance',
    description: 'View Paystack transactions, webhook logs, and verification status.',
  },
  'payments.refund': {
    label: 'Process Refunds',
    category: 'Finance',
    description: 'Initiate verified Paystack refunds and financial reconciliations.',
  },
  'customers.view': {
    label: 'View Customer CRM',
    category: 'Customers',
    description: 'Browse customer profiles, purchase history, and contact details.',
  },
  'customers.manage': {
    label: 'Manage Customer Accounts',
    category: 'Customers',
    description: 'Edit customer notes, tags, lockouts, and account suspension status.',
  },
  'discounts.manage': {
    label: 'Manage Discounts & Promos',
    category: 'Growth & Content',
    description: 'Create, edit, activate, and track promo codes & drop campaigns.',
  },
  'shipping.manage': {
    label: 'Manage Shipping & Zones',
    category: 'Fulfillment',
    description: 'Configure Nigerian state delivery zones, fees, and free-shipping thresholds.',
  },
  'cms.manage': {
    label: 'Manage Storefront CMS',
    category: 'Growth & Content',
    description: 'Update homepage hero, announcement bar, policies, FAQs, and navigation.',
  },
  'notifications.manage': {
    label: 'Manage Emails & Inquiries',
    category: 'Customers',
    description: 'Send customer emails, manage templates, and respond to support tickets.',
  },
  'reports.export': {
    label: 'Export Business Reports',
    category: 'Finance',
    description: 'Download CSV and printable reports for orders, sales, inventory, and customers.',
  },
  'staff.manage': {
    label: 'Manage Staff & Roles',
    category: 'Security',
    description: 'Invite staff, assign roles, customize permissions, and revoke sessions.',
  },
  'settings.manage': {
    label: 'Manage Store Settings',
    category: 'Security',
    description: 'Configure store identity, checkout availability, maintenance mode, and flags.',
  },
  'audit.view': {
    label: 'View Security Audit Logs',
    category: 'Security',
    description: 'Inspect immutable administrative activity and security logs.',
  },
};

export interface RoleDefinition {
  slug: AdminRoleSlug;
  label: string;
  description: string;
  permissions: AdminPermission[];
}

export const ROLE_DEFINITIONS: Record<AdminRoleSlug, RoleDefinition> = {
  owner: {
    slug: 'owner',
    label: 'Super Admin / Owner',
    description: 'Unrestricted operational, financial, staff, and configuration authority.',
    permissions: [...ALL_ADMIN_PERMISSIONS],
  },
  admin: {
    slug: 'admin',
    label: 'Administrator',
    description: 'Full day-to-day store management excluding owner-level staff & destructive system controls.',
    permissions: ALL_ADMIN_PERMISSIONS.filter(
      (p) => p !== 'staff.manage' && p !== 'products.delete'
    ),
  },
  order_manager: {
    slug: 'order_manager',
    label: 'Order Manager',
    description: 'Manages order processing, packing slips, courier dispatch, and shipping zones.',
    permissions: [
      'dashboard.view',
      'orders.view',
      'orders.manage',
      'shipping.manage',
      'customers.view',
      'inventory.view',
      'products.view',
      'notifications.manage',
    ],
  },
  inventory_manager: {
    slug: 'inventory_manager',
    label: 'Inventory Manager',
    description: 'Manages product catalog, variants, imagery, restocking, and stock movements.',
    permissions: [
      'dashboard.view',
      'products.view',
      'products.manage',
      'products.cost_view',
      'inventory.view',
      'inventory.manage',
    ],
  },
  customer_support: {
    slug: 'customer_support',
    label: 'Customer Support',
    description: 'Assists customers with order lookups, delivery status, CRM notes, and support emails.',
    permissions: [
      'dashboard.view',
      'orders.view',
      'customers.view',
      'customers.manage',
      'notifications.manage',
      'products.view',
    ],
  },
  marketing_manager: {
    slug: 'marketing_manager',
    label: 'Marketing Manager',
    description: 'Manages discount codes, drop campaigns, storefront hero/CMS, and customer communications.',
    permissions: [
      'dashboard.view',
      'analytics.view',
      'products.view',
      'discounts.manage',
      'cms.manage',
      'notifications.manage',
      'customers.view',
    ],
  },
  finance_manager: {
    slug: 'finance_manager',
    label: 'Finance Manager',
    description: 'Oversees Paystack settlements, transaction reconciliation, refunds, and financial exports.',
    permissions: [
      'dashboard.view',
      'analytics.view',
      'orders.view',
      'payments.view',
      'payments.refund',
      'products.cost_view',
      'reports.export',
      'audit.view',
    ],
  },
  content_manager: {
    slug: 'content_manager',
    label: 'Content Manager',
    description: 'Curates storefront hero scenes, lookbook copy, product descriptions, and store policies.',
    permissions: [
      'dashboard.view',
      'products.view',
      'products.manage',
      'cms.manage',
    ],
  },
};

export interface CustomPermissionOverride {
  grant?: AdminPermission[];
  revoke?: AdminPermission[];
}

export function normalizeAdminRole(rawRole?: string | null): AdminRoleSlug {
  const cleaned = (rawRole || '').trim().toLowerCase();
  if (cleaned === 'superadmin' || cleaned === 'owner') return 'owner';
  if (cleaned === 'manager' || cleaned === 'admin') return 'admin';
  if (cleaned in ROLE_DEFINITIONS) {
    return cleaned as AdminRoleSlug;
  }
  return 'customer_support';
}

export function parseCustomPermissionOverride(rawJson?: string | null): CustomPermissionOverride {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') return {};
    const validSet = new Set<string>(ALL_ADMIN_PERMISSIONS);
    const grant = Array.isArray(parsed.grant)
      ? (parsed.grant.filter((p: unknown) => typeof p === 'string' && validSet.has(p)) as AdminPermission[])
      : undefined;
    const revoke = Array.isArray(parsed.revoke)
      ? (parsed.revoke.filter((p: unknown) => typeof p === 'string' && validSet.has(p)) as AdminPermission[])
      : undefined;
    return { grant, revoke };
  } catch {
    return {};
  }
}

export function resolveAdminPermissions(
  rawRole: string,
  permissionsJson?: string | null
): AdminPermission[] {
  const role = normalizeAdminRole(rawRole);
  if (role === 'owner') {
    return [...ALL_ADMIN_PERMISSIONS];
  }

  const base = new Set<AdminPermission>(ROLE_DEFINITIONS[role]?.permissions || []);
  const overrides = parseCustomPermissionOverride(permissionsJson);

  if (overrides.grant) {
    for (const p of overrides.grant) base.add(p);
  }
  if (overrides.revoke) {
    for (const p of overrides.revoke) base.delete(p);
  }

  return Array.from(base);
}

export function hasAdminPermission(
  admin: { role: string; permissions?: AdminPermission[]; permissionsJson?: string | null } | null | undefined,
  permission: AdminPermission
): boolean {
  if (!admin) return false;
  if (normalizeAdminRole(admin.role) === 'owner') return true;
  const list =
    admin.permissions || resolveAdminPermissions(admin.role, admin.permissionsJson);
  return list.includes(permission);
}
