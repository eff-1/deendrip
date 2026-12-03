export type Category =
  | 'tees'
  | 'jalabs-gowns'
  | 'hoodies-sweaters'
  | 'trousers'
  | 'caps'
  | 'shirts'
  | 'tracksuits'
  | 'hoodies-polos'
  | (string & {});

export type ProductOrderType = 'ready_stock' | 'custom_made' | 'preorder';

export interface StoreCategory {
  slug: string;
  name: string;
  shortLabel: string;
  tag: string;
  title: string;
  description: string;
  imageUrl: string;
  sortOrder: number;
  isActive: boolean;
  showOnHome: boolean;
}

export interface ProductImage {
  id: string;
  productId: string;
  imageUrl: string;
  altText: string;
  isPrimary: boolean;
  isAlternate: boolean;
  sortOrder: number;
}

export interface ProductVariant {
  id: string;
  productId: string;
  size: string; // 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'ONE SIZE'
  color?: string;
  stockQuantity: number;
  sku: string;
  priceOverrideKobo?: number | null;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: Category;
  priceKobo: number; // Integer in kobo (100 kobo = ₦1)
  salePriceKobo?: number;
  isPublished: boolean;
  isFeatured: boolean;
  isNewDrop: boolean;
  orderType?: ProductOrderType;
  productionLeadTime?: string;
  customOrderNote?: string;
  allowCustomNote?: boolean;
  details?: {
    material?: string;
    fit?: string;
    weight?: string;
    care?: string[];
    features?: string[];
    orderType?: ProductOrderType;
    productionLeadTime?: string;
    customOrderNote?: string;
    allowCustomNote?: boolean;
  };
  images: ProductImage[];
  variants: ProductVariant[];
  createdAt: string;
  updatedAt?: string;
}

export interface CartItem {
  productId: string;
  variantId: string;
  name: string;
  size: string;
  color?: string;
  priceKobo: number;
  quantity: number;
  imageUrl: string;
  maxStock: number;
  slug?: string;
  orderType?: ProductOrderType;
  productionLeadTime?: string;
  customNote?: string;
}

export type PaymentStatus =
  | 'pending'
  | 'processing'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'refunded';

export type OrderLifecycleStatus =
  | 'pending_payment'
  | 'payment_processing'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'refunded'
  | 'fulfilment_processing'
  | 'shipped'
  | 'delivered';

export type FulfillmentStatus =
  | 'pending'
  | 'processing'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  variantId: string;
  productNameSnapshot: string;
  variantNameSnapshot: string;
  unitPriceKoboSnapshot: number;
  quantity: number;
  subtotalKobo: number;
  imageUrlSnapshot?: string | null;
}

export interface Order {
  id: string;
  orderReference: string;
  customerId?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryLandmark?: string | null;
  deliveryCity: string;
  deliveryState: string;
  deliveryMethod?: string | null;
  deliveryFeeKobo: number;
  discountCode?: string | null;
  discountKobo?: number;
  subtotalKobo: number;
  totalKobo: number;
  paymentStatus: PaymentStatus;
  orderStatus?: OrderLifecycleStatus;
  fulfillmentStatus: FulfillmentStatus;
  paymentReference?: string | null;
  paymentChannel?: string | null;
  trackingReference?: string | null;
  internalNotes?: string | null;
  idempotencyKey?: string | null;
  expiresAt?: string | null;
  confirmationEmailSentAt?: string | null;
  paidAt?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  items?: OrderItem[];
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'superadmin' | 'manager';
}

export interface Customer {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  streetAddress: string;
  city: string;
  state: string;
  sessionVersion?: number;
  authProvider?: 'password' | 'google' | 'both';
  hasLocalPassword?: boolean;
  createdAt: string;
  updatedAt?: string | null;
}
