import type { AdminPermission, AdminRoleSlug } from '@/lib/adminRbac';
import type { Category, FulfillmentStatus, Order, Product } from '@/lib/types';

export type AdminTabId =
  | 'overview'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'payments'
  | 'customers'
  | 'promotions'
  | 'shipping'
  | 'cms'
  | 'comms'
  | 'reports'
  | 'staff'
  | 'audit'
  | 'settings';

export interface AdminSessionProfile {
  id: string;
  email: string;
  name: string;
  role: AdminRoleSlug;
  roleLabel: string;
  permissions: AdminPermission[];
  mfaEnabled: boolean;
  iat: number;
}

export interface EnterpriseProduct extends Product {
  shortDescription?: string;
  collection?: string;
  sku?: string;
  compareAtKobo?: number | null;
  costKobo?: number | null;
  status?: string;
  lowStockThreshold?: number;
  seoTitle?: string;
  seoDescription?: string;
  tags?: string[];
  scheduledPublishAt?: string | null;
}

export interface InventoryVariantRow {
  variantId: string;
  productId: string;
  productName: string;
  category: Category | string;
  imageUrl: string | null;
  size: string;
  color: string | null;
  sku: string;
  stockQuantity: number;
  reservedQuantity: number;
  lowStockThreshold: number;
  unitPriceKobo: number;
  costKobo: number | null;
  status: 'in_stock' | 'low_stock' | 'out_of_stock';
}

export interface InventoryMovementRow {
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
  actorName: string;
  createdAt: string;
}

export interface PromotionRow {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: 'percentage' | 'fixed' | 'free_shipping';
  discountValue: number;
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
}

export interface DeliveryZoneRow {
  id: string;
  zoneName: string;
  stateMatch: string;
  feeKobo: number;
  freeThresholdKobo: number | null;
  estimatedWindow?: string;
  deliveryMethod?: string;
  isActive: boolean;
  sortOrder: number;
}

export interface AdminCustomerRow {
  email: string;
  customerId: string | null;
  username: string | null;
  name: string;
  phone: string;
  city: string;
  state: string;
  streetAddress: string;
  isRegistered: boolean;
  authProvider: string | null;
  status: 'active' | 'suspended' | 'locked';
  totalOrders: number;
  paidOrders: number;
  totalSpentKobo: number;
  averageOrderKobo: number;
  lastOrderRef: string | null;
  lastOrderDate: string | null;
  registeredAt: string;
  segment: 'vip' | 'returning' | 'new' | 'registered_only' | 'suspended';
  tags: string[];
  notes: string;
}

export function fmtNaira(kobo: number | null | undefined): string {
  const naira = Math.round((Number(kobo) || 0) / 100);
  return `₦${naira.toLocaleString('en-NG')}`;
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-NG', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function hasPerm(
  profile: AdminSessionProfile | null,
  perm: AdminPermission
): boolean {
  if (!profile) return false;
  if (profile.role === 'owner') return true;
  return profile.permissions.includes(perm);
}

export type OrderWithItems = Order;
export type OrderStage = FulfillmentStatus;
