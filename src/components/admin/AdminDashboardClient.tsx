'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import {
  LayoutDashboard,
  ShoppingBag,
  Shirt,
  Boxes,
  CreditCard,
  Users,
  TicketPercent,
  Truck,
  Sparkles,
  Mail,
  FileSpreadsheet,
  ShieldCheck,
  History,
  Settings,
  Menu,
  Search,
  Bell,
  LogOut,
  Moon,
  Sun,
  X,
  Plus,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import type { Order, StoreCategory } from '@/lib/types';
import type { AdminPermission } from '@/lib/adminRbac';
import {
  fmtNaira,
  hasPerm,
  type AdminCustomerRow,
  type AdminSessionProfile,
  type AdminTabId,
  type DeliveryZoneRow,
  type EnterpriseProduct,
  type InventoryMovementRow,
  type InventoryVariantRow,
  type PromotionRow,
} from './AdminSharedTypes';
import {
  OverviewAnalyticsView,
  OrdersManagementView,
  ProductsCatalogView,
  InventoryControlView,
  type OverviewPayload,
} from './AdminOperationsTabs';
import {
  PaymentsFinanceView,
  CustomersCrmView,
  PromotionsCampaignsView,
  ShippingLogisticsView,
  type PaymentsPayload,
} from './AdminFinanceAndGrowthTabs';
import {
  CmsStorefrontView,
  CommsAndInquiriesView,
  ReportsCenterView,
  StaffAndAuditView,
  StoreSettingsView,
} from './AdminSystemTabs';
import OrderDetailDrawer from './OrderDetailDrawer';
import ProductEditorDrawer from './ProductEditorDrawer';
import styles from './admin-enterprise.module.css';

interface NavGroup {
  label: string;
  items: Array<{
    id: AdminTabId;
    label: string;
    icon: React.ReactNode;
    perm: AdminPermission;
    badge?: number;
  }>;
}

export default function AdminDashboardClient({
  initialAdmin,
  loginPath = '/',
}: {
  initialAdmin: AdminSessionProfile;
  loginPath?: string;
}) {
  const { theme, toggleTheme } = useTheme();
  const [admin] = useState<AdminSessionProfile>(initialAdmin);
  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [toast, setToast] = useState<{ msg: string; isError: boolean } | null>(null);
  const showToast = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, isError ? 7500 : 3800);
  }, []);

  // Overview & Range state
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [rangePreset, setRangePreset] = useState('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Orders state
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderCounts, setOrderCounts] = useState<Record<string, number>>({});
  const [orderFilter, setOrderFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderSort, setOrderSort] = useState('newest');
  const [orderPage, setOrderPage] = useState(1);
  const [orderTotalPages, setOrderTotalPages] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Products & Inventory state
  const [products, setProducts] = useState<EnterpriseProduct[]>([]);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [canSeeCost, setCanSeeCost] = useState(false);
  const [productEditorOpen, setProductEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<EnterpriseProduct | null>(null);

  const [invVariants, setInvVariants] = useState<InventoryVariantRow[]>([]);
  const [invMovements, setInvMovements] = useState<InventoryMovementRow[]>([]);
  const [invSummary, setInvSummary] = useState<{
    totalVariants: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalRetailValuationKobo: number;
    totalCostValuationKobo: number | null;
  }>({
    totalVariants: 0,
    totalUnits: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    totalRetailValuationKobo: 0,
    totalCostValuationKobo: null,
  });

  // Finance / CRM / Growth / System state
  const [payments, setPayments] = useState<PaymentsPayload | null>(null);
  const [refundTarget, setRefundTarget] = useState<{ orderRef: string; maxKobo: number } | null>(null);
  const [refundAmountNaira, setRefundAmountNaira] = useState('');
  const [refundReason, setRefundReason] = useState('Customer requested refund');
  const [refundRestock, setRefundRestock] = useState(true);
  const [processingRefund, setProcessingRefund] = useState(false);

  const [customers, setCustomers] = useState<AdminCustomerRow[]>([]);
  const [customerCounts, setCustomerCounts] = useState<Record<string, number>>({});
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [zones, setZones] = useState<DeliveryZoneRow[]>([]);
  const [freeThresholdKobo, setFreeThresholdKobo] = useState(12000000);

  const [settings, setSettings] = useState<Record<string, string>>({});
  const [integrations, setIntegrations] = useState({
    resendConfigured: false,
    paystackConfigured: false,
    paystackMode: 'test',
    paystackPublicKeyMasked: null as string | null,
    tursoConnected: true,
  });

  const [emailLogs, setEmailLogs] = useState<Array<{ id: string; recipient: string; subject: string; emailType: string; provider: string; status: string; createdAt: string }>>([]);
  const [emailTemplates, setEmailTemplates] = useState<Array<{ id: string; name: string; category: string; description: string; sampleSubject: string }>>([]);
  const [inquiries, setInquiries] = useState<Array<{ id: string; name: string; email: string; orderRef: string | null; message: string; status: string; adminReply: string | null; createdAt: string }>>([]);
  const [staff, setStaff] = useState<Array<{ id: string; email: string; name: string; role: string; roleLabel: string; isActive: boolean; permissions: string[]; lastLoginAt: string | null }>>([]);
  const [roles, setRoles] = useState<Array<{ slug: string; label: string; description: string; permissions: string[] }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; adminEmail: string; actorRole: string | null; action: string; resourceType: string | null; resourceId: string | null; detail: string | null; reason: string | null; ipAddress: string | null; createdAt: string }>>([]);

  // Global Search & Notifications
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdResults, setCmdResults] = useState<{
    orders: Array<{ orderReference: string; customerName: string; totalKobo: number; paymentStatus: string }>;
    products: Array<{ id: string; name: string; priceKobo: number; totalStock: number }>;
    customers: Array<{ name: string; email: string; phone: string }>;
  }>({ orders: [], products: [], customers: [] });

  const [notifOpen, setNotifOpen] = useState(false);
  const [events, setEvents] = useState<Array<{ id: string; title: string; subtitle: string; tab: string; timestamp: string; severity: string }>>([]);
  const [eventCounts, setEventCounts] = useState({ awaitingDispatch: 0, verifyingPayments: 0, stockAlerts: 0, openInquiries: 0 });

  const loadOverview = useCallback(async (preset = rangePreset, s = customStart, e = customEnd) => {
    const qs = new URLSearchParams({ range: preset });
    if (s) qs.set('start', s);
    if (e) qs.set('end', e);
    const res = await fetch(`/api/admin/overview?${qs.toString()}`, { cache: 'no-store' });
    if (res.ok) setOverview(await res.json());
  }, [rangePreset, customStart, customEnd]);

  const loadOrders = useCallback(async () => {
    if (!hasPerm(admin, 'orders.view') && !hasPerm(admin, 'payments.view')) return;
    const qs = new URLSearchParams({
      filter: orderFilter,
      q: orderSearch,
      sort: orderSort,
      page: String(orderPage),
      pageSize: '20',
    });
    const res = await fetch(`/api/admin/orders?${qs.toString()}`, { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setOrders(d.orders || []);
      setOrderCounts(d.counts || {});
      setOrderTotalPages(d.totalPages || 1);
    }
  }, [admin, orderFilter, orderSearch, orderSort, orderPage]);

  const loadProducts = useCallback(async () => {
    if (!hasPerm(admin, 'products.view')) return;
    const res = await fetch('/api/admin/products', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setProducts(d.products || []);
      if (Array.isArray(d.categories)) {
        setCategories(d.categories);
      }
      setCanSeeCost(Boolean(d.canSeeCost));
    }
  }, [admin]);

  const loadInventory = useCallback(async () => {
    if (!hasPerm(admin, 'inventory.view')) return;
    const res = await fetch('/api/admin/inventory', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setInvVariants(d.variants || []);
      setInvMovements(d.movements || []);
      if (d.summary) setInvSummary(d.summary);
    }
  }, [admin]);

  const loadPayments = useCallback(async () => {
    if (!hasPerm(admin, 'payments.view')) return;
    const res = await fetch('/api/admin/payments', { cache: 'no-store' });
    if (res.ok) setPayments(await res.json());
  }, [admin]);

  const loadCustomers = useCallback(async () => {
    if (!hasPerm(admin, 'customers.view')) return;
    const res = await fetch('/api/admin/customers', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setCustomers(d.customers || []);
      setCustomerCounts(d.counts || {});
    }
  }, [admin]);

  const loadPromotions = useCallback(async () => {
    if (!hasPerm(admin, 'discounts.manage') && !hasPerm(admin, 'dashboard.view')) return;
    const res = await fetch('/api/admin/promotions', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setPromotions(d.promotions || []);
    }
  }, [admin]);

  const loadDelivery = useCallback(async () => {
    if (!hasPerm(admin, 'shipping.manage') && !hasPerm(admin, 'orders.view')) return;
    const res = await fetch('/api/admin/delivery', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setZones(d.zones || []);
      if (d.freeShippingThresholdKobo) setFreeThresholdKobo(d.freeShippingThresholdKobo);
    }
  }, [admin]);

  const loadSettings = useCallback(async () => {
    const res = await fetch('/api/admin/settings', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setSettings(d.settings || {});
      if (d.integrations) setIntegrations(d.integrations);
    }
  }, []);

  const loadComms = useCallback(async () => {
    if (!hasPerm(admin, 'notifications.manage')) return;
    const [emRes, inqRes] = await Promise.all([
      fetch('/api/admin/emails', { cache: 'no-store' }),
      fetch('/api/admin/inquiries', { cache: 'no-store' }),
    ]);
    if (emRes.ok) {
      const d = await emRes.json();
      setEmailLogs(d.logs || []);
      setEmailTemplates(d.templates || []);
    }
    if (inqRes.ok) {
      const d = await inqRes.json();
      setInquiries(d.inquiries || []);
    }
  }, [admin]);

  const loadStaff = useCallback(async () => {
    if (!hasPerm(admin, 'staff.manage')) return;
    const res = await fetch('/api/admin/staff', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setStaff(d.staff || []);
      setRoles(d.roles || []);
    }
  }, [admin]);

  const loadAudit = useCallback(async () => {
    if (!hasPerm(admin, 'audit.view')) return;
    const res = await fetch('/api/admin/audit', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setAuditLogs(d.logs || []);
    }
  }, [admin]);

  const loadEvents = useCallback(async () => {
    const res = await fetch('/api/admin/events', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setEvents(d.events || []);
      if (d.counts) setEventCounts(d.counts);
    }
  }, []);

  // Load initial dashboard & events + poll events every 45s cleanly
  useEffect(() => {
    void loadOverview();
    void loadEvents();
    const t = setInterval(() => void loadEvents(), 45000);
    return () => clearInterval(t);
  }, [loadOverview, loadEvents]);

  // Lazy load section data when switching tabs
  useEffect(() => {
    if (activeTab === 'orders') void loadOrders();
    else if (activeTab === 'products') void loadProducts();
    else if (activeTab === 'inventory') void loadInventory();
    else if (activeTab === 'payments') void loadPayments();
    else if (activeTab === 'customers') void loadCustomers();
    else if (activeTab === 'promotions') void loadPromotions();
    else if (activeTab === 'shipping') void loadDelivery();
    else if (activeTab === 'cms' || activeTab === 'settings') void loadSettings();
    else if (activeTab === 'comms') void loadComms();
    else if (activeTab === 'staff') void loadStaff();
    else if (activeTab === 'audit') void loadAudit();
  }, [
    activeTab,
    loadOrders,
    loadProducts,
    loadInventory,
    loadPayments,
    loadCustomers,
    loadPromotions,
    loadDelivery,
    loadSettings,
    loadComms,
    loadStaff,
    loadAudit,
  ]);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Global search debounced lookup
  useEffect(() => {
    if (!cmdOpen || !cmdQuery.trim()) {
      setCmdResults({ orders: [], products: [], customers: [] });
      return;
    }
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/admin/search?q=${encodeURIComponent(cmdQuery.trim())}`);
      if (res.ok) setCmdResults(await res.json());
    }, 200);
    return () => clearTimeout(timer);
  }, [cmdOpen, cmdQuery]);

  const handleSaveSettings = async (updates: Record<string, string>) => {
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json?.error || 'Could not save configuration.', true);
      return;
    }
    setSettings(json.settings || { ...settings, ...updates });
    showToast('Saved & synced to live storefront.');
  };

  const handleSubmitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setProcessingRefund(true);
    try {
      const amountKobo = Math.round(Number(refundAmountNaira) * 100);
      const res = await fetch('/api/admin/payments/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReference: refundTarget.orderRef,
          amountKobo,
          reason: refundReason,
          restockItems: refundRestock,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json?.error || 'Refund rejected.', true);
        return;
      }
      showToast(`Refund of ${fmtNaira(json.amountKobo)} processed via Paystack.`);
      setRefundTarget(null);
      await Promise.all([loadPayments(), loadOrders(), loadOverview()]);
    } finally {
      setProcessingRefund(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/admin/logout', { method: 'POST' });
    window.location.replace(loginPath);
  };

  const navGroups: NavGroup[] = [
    {
      label: 'Operations',
      items: [
        { id: 'overview', label: 'Overview & Analytics', icon: <LayoutDashboard size={17} />, perm: 'dashboard.view' },
        { id: 'orders', label: 'Orders & Dispatch', icon: <ShoppingBag size={17} />, perm: 'orders.view', badge: eventCounts.awaitingDispatch || undefined },
        { id: 'products', label: 'Products Catalog', icon: <Shirt size={17} />, perm: 'products.view' },
        { id: 'inventory', label: 'Inventory & Stock', icon: <Boxes size={17} />, perm: 'inventory.view', badge: eventCounts.stockAlerts || undefined },
      ],
    },
    {
      label: 'Finance & Growth',
      items: [
        { id: 'payments', label: 'Payments & Refunds', icon: <CreditCard size={17} />, perm: 'payments.view', badge: eventCounts.verifyingPayments || undefined },
        { id: 'customers', label: 'Customer CRM', icon: <Users size={17} />, perm: 'customers.view' },
        { id: 'promotions', label: 'Discounts & Promos', icon: <TicketPercent size={17} />, perm: 'discounts.manage' },
        { id: 'shipping', label: 'Shipping & Zones', icon: <Truck size={17} />, perm: 'shipping.manage' },
      ],
    },
    {
      label: 'Content & Control',
      items: [
        { id: 'cms', label: 'Storefront CMS', icon: <Sparkles size={17} />, perm: 'cms.manage' },
        { id: 'comms', label: 'Emails & Support', icon: <Mail size={17} />, perm: 'notifications.manage', badge: eventCounts.openInquiries || undefined },
        { id: 'reports', label: 'Reports & Exports', icon: <FileSpreadsheet size={17} />, perm: 'reports.export' },
        { id: 'staff', label: 'Staff & RBAC', icon: <ShieldCheck size={17} />, perm: 'staff.manage' },
        { id: 'audit', label: 'Security Audit Log', icon: <History size={17} />, perm: 'audit.view' },
        { id: 'settings', label: 'Store Settings', icon: <Settings size={17} />, perm: 'settings.manage' },
      ],
    },
  ];

  const mobileLabels: Record<AdminTabId, string> = {
    overview: 'Overview',
    orders: 'Orders',
    products: 'Products',
    inventory: 'Inventory',
    payments: 'Payments',
    customers: 'Customers',
    promotions: 'Promos',
    shipping: 'Shipping',
    cms: 'CMS',
    comms: 'Emails',
    reports: 'Reports',
    staff: 'Staff',
    audit: 'Audit Log',
    settings: 'Settings',
  };

  const pageLabels: Record<AdminTabId, string> = {
    overview: 'Business Overview & Analytics',
    orders: 'Orders & Fulfillment Centre',
    products: 'Products, Media & Variants',
    inventory: 'Inventory & Stock Operations',
    payments: 'Payments, Paystack & Refunds',
    customers: 'Customer Relationship Management',
    promotions: 'Promotions, Vouchers & Campaigns',
    shipping: 'Nigerian Shipping & Delivery Zones',
    cms: 'Storefront CMS & Hero Copy',
    comms: 'Editorial Emails & Inquiries',
    reports: 'Business Reports & CSV Exports',
    staff: 'Staff & Role-Based Permissions',
    audit: 'Security Audit Trail',
    settings: 'Store & Gateway Settings',
  };

  const totalAlerts =
    eventCounts.awaitingDispatch + eventCounts.verifyingPayments + eventCounts.stockAlerts + eventCounts.openInquiries;

  const logoSrc =
    theme === 'dark' ? '/assets/brand/deen-drip-logo-white.png' : '/assets/brand/deen-drip-logo-black.png';

  return (
    <div className={styles.shell}>
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div className={styles.sidebarBackdrop} onClick={() => setSidebarOpen(false)} />
      )}

      {/* Navigation Sidebar */}
      <aside className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ''}`}>
        <div className={styles.sidebarHeader}>
          <div className={styles.brandLockup}>
            <Image src={logoSrc} alt="Deen Drip" width={92} height={32} style={{ objectFit: 'contain' }} />
            <span className={styles.brandBadge}>OPS</span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className={`${styles.iconBtn} ${styles.mobileOnlyBtn}`}
            style={{ width: 32, height: 32 }}
          >
            <X size={16} />
          </button>
        </div>

        <nav className={styles.navScroll} aria-label="Admin sections">
          {navGroups.map((group) => {
            const visibleItems = group.items.filter((it) => hasPerm(admin, it.perm));
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.label}>
                <div className={styles.navGroupLabel}>{group.label}</div>
                <div className={styles.navList}>
                  {visibleItems.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(it.id);
                        setSidebarOpen(false);
                      }}
                      className={`${styles.navItem} ${activeTab === it.id ? styles.navItemActive : ''}`}
                    >
                      <span className={styles.navItemLeft}>
                        {it.icon}
                        <span>{it.label}</span>
                      </span>
                      {it.badge ? <span className={styles.navCountBadge}>{it.badge}</span> : null}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <div style={{ fontSize: '0.78rem' }}>
            <strong>{admin.name}</strong>
            <div style={{ fontSize: '0.71rem', color: 'var(--ad-text-muted)' }}>
              {admin.roleLabel} · {admin.email}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" onClick={toggleTheme} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} style={{ flex: 1 }}>
              {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button type="button" onClick={handleLogout} className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}>
              <LogOut size={13} /> Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className={styles.mainWrap}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className={`${styles.iconBtn} ${styles.mobileOnlyBtn}`}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div className={styles.breadcrumbWrap}>
              <div className={styles.breadcrumbSub}>
                <span className={styles.mobileTitle}>DEEN DRIP</span>
                <span className={styles.desktopTitle}>DEEN DRIP ADMIN</span>
              </div>
              <h1 className={styles.pageTitle}>
                <span className={styles.mobileTitle}>{mobileLabels[activeTab]}</span>
                <span className={styles.desktopTitle}>{pageLabels[activeTab]}</span>
              </h1>
            </div>
          </div>

          <div className={styles.topbarActions}>
            {hasPerm(admin, 'products.manage') && (
              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  setProductEditorOpen(true);
                }}
                className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}
              >
                <Plus size={14} /> <span style={{ display: 'inline' }}>New Drop</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className={styles.searchTrigger}
              aria-label="Search orders, products, customers"
            >
              <Search size={15} />
              <span>Search</span>
              <span className={styles.kbdChip}>⌘K</span>
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  void loadEvents();
                }}
                className={styles.iconBtn}
                aria-label="Notifications"
              >
                <Bell size={17} />
                {totalAlerts > 0 && <span className={styles.notifDot} />}
              </button>

              {notifOpen && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 46,
                    width: 'min(340px, 88vw)',
                    maxHeight: 400,
                    overflowY: 'auto',
                    background: 'var(--ad-surface)',
                    border: '1px solid var(--ad-border)',
                    borderRadius: 14,
                    padding: 12,
                    boxShadow: 'var(--ad-shadow-lg)',
                    zIndex: 80,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <strong style={{ fontSize: '0.84rem' }}>Live Operations Queue</strong>
                    <button type="button" onClick={() => setNotifOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ad-text-muted)' }}>
                      <X size={14} />
                    </button>
                  </div>
                  {events.length === 0 ? (
                    <p style={{ fontSize: '0.8rem', color: 'var(--ad-text-muted)', margin: 0 }}>All operations clear.</p>
                  ) : (
                    events.slice(0, 10).map((ev) => (
                      <div
                        key={ev.id}
                        onClick={() => {
                          setActiveTab(ev.tab as AdminTabId);
                          setNotifOpen(false);
                        }}
                        style={{
                          padding: '8px 6px',
                          borderBottom: '1px solid var(--ad-border)',
                          cursor: 'pointer',
                          fontSize: '0.79rem',
                        }}
                      >
                        <strong>{ev.title}</strong>
                        <div style={{ fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>{ev.subtitle}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className={styles.content}>
          {activeTab === 'overview' && !overview && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 16 }}>
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className={styles.card} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="dd-shimmer" style={{ width: '55%', height: 12 }} />
                  <div className="dd-shimmer" style={{ width: '75%', height: 26 }} />
                  <div className="dd-shimmer" style={{ width: '40%', height: 11 }} />
                </div>
              ))}
            </div>
          )}
          {activeTab === 'overview' && (
            <OverviewAnalyticsView
              data={overview}
              rangePreset={rangePreset}
              customStart={customStart}
              customEnd={customEnd}
              canViewFinance={hasPerm(admin, 'analytics.view') || hasPerm(admin, 'payments.view')}
              onChangeRange={(preset, s, e) => {
                setRangePreset(preset);
                if (s !== undefined) setCustomStart(s);
                if (e !== undefined) setCustomEnd(e);
                void loadOverview(preset, s, e);
              }}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersManagementView
              orders={orders}
              counts={orderCounts}
              filter={orderFilter}
              search={orderSearch}
              sort={orderSort}
              page={orderPage}
              totalPages={orderTotalPages}
              canManageOrders={hasPerm(admin, 'orders.manage')}
              onFilterChange={(f) => {
                setOrderFilter(f);
                setOrderPage(1);
              }}
              onSearchChange={(q) => {
                setOrderSearch(q);
                setOrderPage(1);
              }}
              onSortChange={setOrderSort}
              onPageChange={setOrderPage}
              onSelectOrder={setSelectedOrder}
              onRefresh={async () => {
                await Promise.all([loadOrders(), loadOverview(), loadEvents()]);
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'products' && (
            <ProductsCatalogView
              products={products}
              categories={categories}
              canManage={hasPerm(admin, 'products.manage')}
              onCreateNew={() => {
                setEditingProduct(null);
                setProductEditorOpen(true);
              }}
              onEdit={(p) => {
                setEditingProduct(p);
                setProductEditorOpen(true);
              }}
              onRefresh={async () => {
                await Promise.all([loadProducts(), loadInventory(), loadOverview()]);
              }}
              onCategoriesChanged={setCategories}
              onToast={showToast}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryControlView
              variants={invVariants}
              movements={invMovements}
              summary={invSummary}
              canManage={hasPerm(admin, 'inventory.manage')}
              onRefresh={async () => {
                await Promise.all([loadInventory(), loadProducts(), loadOverview()]);
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'payments' && (
            <PaymentsFinanceView
              data={payments}
              canRefund={hasPerm(admin, 'payments.refund')}
              onRefresh={async () => {
                await Promise.all([loadPayments(), loadOrders(), loadOverview()]);
              }}
              onOpenRefund={(orderRef, maxKobo) => {
                setRefundTarget({ orderRef, maxKobo });
                setRefundAmountNaira(String(Math.round(maxKobo / 100)));
                setRefundReason('Customer requested refund');
                setRefundRestock(true);
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersCrmView
              customers={customers}
              counts={customerCounts}
              canManage={hasPerm(admin, 'customers.manage')}
              canExport={hasPerm(admin, 'reports.export')}
              onRefresh={loadCustomers}
              onToast={showToast}
            />
          )}

          {activeTab === 'promotions' && (
            <PromotionsCampaignsView
              promotions={promotions}
              canManage={hasPerm(admin, 'discounts.manage')}
              onRefresh={loadPromotions}
              onToast={showToast}
            />
          )}

          {activeTab === 'shipping' && (
            <ShippingLogisticsView
              zones={zones}
              freeThresholdKobo={freeThresholdKobo}
              canManage={hasPerm(admin, 'shipping.manage')}
              onRefresh={loadDelivery}
              onToast={showToast}
            />
          )}

          {activeTab === 'cms' && (
            <CmsStorefrontView
              settings={settings}
              canManage={hasPerm(admin, 'cms.manage')}
              onSaveSettings={handleSaveSettings}
            />
          )}

          {activeTab === 'comms' && (
            <CommsAndInquiriesView
              logs={emailLogs}
              inquiries={inquiries}
              templates={emailTemplates}
              onRefresh={loadComms}
              onToast={showToast}
            />
          )}

          {activeTab === 'reports' && <ReportsCenterView />}

          {(activeTab === 'staff' || activeTab === 'audit') && (
            <StaffAndAuditView
              mode={activeTab}
              currentAdminId={admin.id}
              staff={staff}
              roles={roles}
              auditLogs={auditLogs}
              onRefresh={activeTab === 'staff' ? loadStaff : loadAudit}
              onToast={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <StoreSettingsView
              settings={settings}
              integrations={integrations}
              canManage={hasPerm(admin, 'settings.manage')}
              onSaveSettings={handleSaveSettings}
            />
          )}
        </main>
      </div>

      {/* Mobile One-Handed Bottom Navigation */}
      <nav className={styles.mobileBottomNav} aria-label="Mobile quick navigation">
        <button type="button" onClick={() => setActiveTab('overview')} className={`${styles.mobileNavBtn} ${activeTab === 'overview' ? styles.mobileNavBtnActive : ''}`}>
          <LayoutDashboard size={17} />
          <span>Overview</span>
        </button>
        <button type="button" onClick={() => setActiveTab('orders')} className={`${styles.mobileNavBtn} ${activeTab === 'orders' ? styles.mobileNavBtnActive : ''}`}>
          <ShoppingBag size={17} />
          <span>Orders</span>
        </button>
        <button type="button" onClick={() => setActiveTab('products')} className={`${styles.mobileNavBtn} ${activeTab === 'products' ? styles.mobileNavBtnActive : ''}`}>
          <Shirt size={17} />
          <span>Products</span>
        </button>
        <button type="button" onClick={() => setActiveTab('payments')} className={`${styles.mobileNavBtn} ${activeTab === 'payments' ? styles.mobileNavBtnActive : ''}`}>
          <CreditCard size={17} />
          <span>Payments</span>
        </button>
        <button type="button" onClick={() => setSidebarOpen(true)} className={styles.mobileNavBtn}>
          <Menu size={17} />
          <span>More</span>
        </button>
      </nav>

      {/* Order Detail Drawer */}
      <OrderDetailDrawer
        order={selectedOrder}
        canManageOrders={hasPerm(admin, 'orders.manage')}
        canRefund={hasPerm(admin, 'payments.refund')}
        onClose={() => setSelectedOrder(null)}
        onRefresh={async () => {
          await Promise.all([loadOrders(), loadOverview(), loadPayments()]);
        }}
        onToast={showToast}
        onOpenRefundModal={(ord) => {
          setSelectedOrder(null);
          setRefundTarget({ orderRef: ord.orderReference, maxKobo: ord.totalKobo });
          setRefundAmountNaira(String(Math.round(ord.totalKobo / 100)));
        }}
      />

      {/* Product & Media & Variant Editor Drawer */}
      <ProductEditorDrawer
        isOpen={productEditorOpen}
        product={editingProduct}
        categories={categories}
        canManageProducts={hasPerm(admin, 'products.manage')}
        canSeeCost={canSeeCost}
        canDeleteProducts={hasPerm(admin, 'products.delete')}
        onClose={() => setProductEditorOpen(false)}
        onSaved={async () => {
          await Promise.all([loadProducts(), loadInventory(), loadOverview()]);
        }}
        onCategoriesChanged={setCategories}
        onToast={showToast}
      />

      {/* Global Command Search Modal */}
      {cmdOpen && (
        <div className={styles.modalCenterOverlay} onClick={(e) => { if (e.target === e.currentTarget) setCmdOpen(false); }}>
          <div className={styles.modalBox} style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--ad-border)' }}>
              <Search size={17} color="var(--ad-text-muted)" />
              <input
                autoFocus
                style={{ border: 'none', outline: 'none', background: 'transparent', color: 'var(--ad-text)', flex: 1, fontSize: '0.94rem' }}
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Search orders (#DD-...), products, SKUs, or customers..."
              />
              <button type="button" onClick={() => setCmdOpen(false)} className={styles.iconBtn} style={{ width: 28, height: 28 }}>
                <X size={14} />
              </button>
            </div>
            <div style={{ maxHeight: 380, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {!cmdQuery.trim() ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className={styles.navGroupLabel}>Quick Actions</div>
                  <button type="button" onClick={() => { setCmdOpen(false); setEditingProduct(null); setProductEditorOpen(true); }} className={styles.navItem}>
                    + Create New Product
                  </button>
                  <button type="button" onClick={() => { setCmdOpen(false); setActiveTab('orders'); setOrderFilter('new'); }} className={styles.navItem}>
                    View New Paid Orders Awaiting Dispatch
                  </button>
                  <button type="button" onClick={() => { setCmdOpen(false); setActiveTab('payments'); }} className={styles.navItem}>
                    Reconcile Pending Bank Transfers
                  </button>
                </div>
              ) : (
                <>
                  {cmdResults.orders?.map((o) => (
                    <div
                      key={o.orderReference}
                      onClick={() => {
                        setCmdOpen(false);
                        setActiveTab('orders');
                        setOrderSearch(o.orderReference);
                      }}
                      style={{ padding: 8, borderRadius: 8, border: '1px solid var(--ad-border)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}
                    >
                      <span><strong>#{o.orderReference}</strong> · {o.customerName}</span>
                      <span>{fmtNaira(o.totalKobo)}</span>
                    </div>
                  ))}
                  {cmdResults.products?.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => {
                        setCmdOpen(false);
                        setActiveTab('products');
                      }}
                      style={{ padding: 8, borderRadius: 8, border: '1px solid var(--ad-border)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}
                    >
                      <span><strong>{p.name}</strong> ({p.totalStock} stock)</span>
                      <span>{fmtNaira(p.priceKobo)}</span>
                    </div>
                  ))}
                  {cmdResults.customers?.map((c) => (
                    <div
                      key={c.email}
                      onClick={() => {
                        setCmdOpen(false);
                        setActiveTab('customers');
                      }}
                      style={{ padding: 8, borderRadius: 8, border: '1px solid var(--ad-border)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}
                    >
                      <span><strong>{c.name}</strong> · {c.email}</span>
                      <span>{c.phone}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Paystack Verified Refund Modal */}
      {refundTarget && (
        <div className={styles.modalCenterOverlay} onClick={(e) => { if (e.target === e.currentTarget) setRefundTarget(null); }}>
          <form onSubmit={handleSubmitRefund} className={styles.modalBox} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className={styles.cardTitle}>Process Verified Paystack Refund</h3>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>
              Order #{refundTarget.orderRef} · Max refundable: {fmtNaira(refundTarget.maxKobo)}
            </p>
            <div>
              <label className={styles.fieldLabel}>Refund Amount (₦)</label>
              <input
                className={styles.input}
                type="number"
                min="100"
                max={Math.round(refundTarget.maxKobo / 100)}
                value={refundAmountNaira}
                onChange={(e) => setRefundAmountNaira(e.target.value)}
                required
              />
            </div>
            <div>
              <label className={styles.fieldLabel}>Audit Reason (Required)</label>
              <input className={styles.input} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} required />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
              <input type="checkbox" checked={refundRestock} onChange={(e) => setRefundRestock(e.target.checked)} />
              <span>Restore ordered quantities back into variant stock atomically</span>
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
              <button type="button" onClick={() => setRefundTarget(null)} className={`${styles.btn} ${styles.btnSecondary}`}>Cancel</button>
              <button type="submit" disabled={processingRefund} className={`${styles.btn} ${styles.btnDanger}`}>
                {processingRefund ? 'Processing Paystack Refund...' : 'Confirm & Refund via Paystack'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className={`${styles.toast} ${toast.isError ? styles.toastError : ''}`} role="status">
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
