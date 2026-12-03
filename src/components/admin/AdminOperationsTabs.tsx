'use client';

import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import {
  Search,
  Plus,
  Copy,
  Edit3,
  AlertTriangle,
  PackageCheck,
  RefreshCw,
  ArrowUpDown,
  Eye,
  Archive,
  Trash2,
  Tags,
  X,
  Upload,
} from 'lucide-react';
import { compressAndSanitizeImage } from '@/lib/imageOptimizer';
import type { Order, StoreCategory } from '@/lib/types';
import {
  fmtNaira,
  fmtDateTime,
  type EnterpriseProduct,
  type InventoryVariantRow,
  type InventoryMovementRow,
  type AdminTabId,
} from './AdminSharedTypes';
import styles from './admin-enterprise.module.css';

/* ============================================================================
   1. OVERVIEW & REAL DATABASE ANALYTICS
   ============================================================================ */
export interface OverviewPayload {
  range: { preset: string; label: string; start: string; end: string };
  summary: {
    totalRevenueAllTimeKobo: number;
    revenueTodayKobo: number;
    revenueWeekKobo: number;
    revenueMonthKobo: number;
    rangeRevenueKobo: number;
    rangeNetRevenueKobo: number;
    rangeRevenueDeltaPct: number | null;
    totalOrders: number;
    rangeOrdersCount: number;
    rangeOrdersDeltaPct: number | null;
    paidOrders: number;
    pendingOrders: number;
    processingOrders: number;
    shippedOrders: number;
    deliveredOrders: number;
    cancelledOrders: number;
    refundedOrders: number;
    pendingPayments: number;
    unresolvedPaymentVerification: number;
    refundRequestsCount: number;
    aovKobo: number;
    aovDeltaPct: number | null;
    checkoutCompletionRatePct: number | null;
    totalCustomers: number;
    totalRegisteredCustomers: number;
    newCustomers: number;
    returningCustomers: number;
    lowStockProducts: number;
    outOfStockProducts: number;
    lowStockVariantsCount: number;
    outOfStockVariantsCount: number;
  };
  series: Array<{
    label: string;
    revenueKobo: number;
    orders: number;
    paidOrders: number;
    newCustomers: number;
  }>;
  topProducts: Array<{ productId: string; name: string; unitsSold: number; revenueKobo: number; category: string }>;
  lowPerformingProducts: Array<{ productId: string; name: string; unitsSold: number; revenueKobo: number; category: string }>;
  salesByCategory: Array<{ category: string; unitsSold: number; revenueKobo: number }>;
  paymentChannels: Array<{ channel: string; count: number; revenueKobo: number }>;
  orderStatusDistribution: Array<{ status: string; count: number }>;
  stockAlerts: Array<{ productId: string; productName: string; variantId: string; size: string; sku: string; stock: number }>;
}

export function OverviewAnalyticsView({
  data,
  rangePreset,
  customStart,
  customEnd,
  onChangeRange,
  onNavigate,
  canViewFinance,
}: {
  data: OverviewPayload | null;
  rangePreset: string;
  customStart: string;
  customEnd: string;
  onChangeRange: (preset: string, start?: string, end?: string) => void;
  onNavigate: (tab: AdminTabId) => void;
  canViewFinance: boolean;
}) {
  const [chartMetric, setChartMetric] = useState<'revenue' | 'orders' | 'customers'>('revenue');

  if (!data) {
    return (
      <div className={styles.card}>
        <p style={{ margin: 0, color: 'var(--ad-text-muted)' }}>Loading live business overview from database...</p>
      </div>
    );
  }

  const s = data.summary;
  const chartData = data.series.map((pt) => ({
    label: pt.label,
    revenueNaira: Math.round(pt.revenueKobo / 100),
    orders: pt.orders,
    newCustomers: pt.newCustomers,
  }));

  const renderDelta = (pct: number | null) => {
    if (pct === null) return <span>First recorded period</span>;
    return (
      <span className={pct >= 0 ? styles.deltaUp : styles.deltaDown}>
        {pct >= 0 ? `↑ +${pct}%` : `↓ ${pct}%`} vs prior period
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Configurable Date Ranges */}
      <div className={styles.toolbar}>
        <div className={styles.pillBar}>
          {(
            [
              ['today', 'Today'],
              ['yesterday', 'Yesterday'],
              ['7d', 'Last 7 Days'],
              ['30d', 'Last 30 Days'],
              ['this_month', 'This Month'],
              ['last_month', 'Last Month'],
              ['this_year', 'This Year'],
              ['custom', 'Custom'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeRange(id, customStart, customEnd)}
              className={`${styles.pillBtn} ${rangePreset === id ? styles.pillBtnActive : ''}`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {rangePreset === 'custom' && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="date"
              className={styles.input}
              style={{ width: 'auto', minHeight: 34 }}
              value={customStart}
              onChange={(e) => onChangeRange('custom', e.target.value, customEnd)}
            />
            <span>→</span>
            <input
              type="date"
              className={styles.input}
              style={{ width: 'auto', minHeight: 34 }}
              value={customEnd}
              onChange={(e) => onChangeRange('custom', customStart, e.target.value)}
            />
          </div>
        )}
      </div>

      {/* Concise Status & Security Insights Strip */}
      <div className={styles.noticeStrip}>
        <div className={styles.noticePill} onClick={() => onNavigate('orders')} style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span className={`${styles.badge} ${(s.pendingOrders + s.processingOrders) > 0 ? styles.badgeSky : styles.badgeSuccess}`}>
              {(s.pendingOrders + s.processingOrders) > 0 ? 'ACTION' : 'OK'}
            </span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
              {s.pendingOrders + s.processingOrders > 0
                ? `${s.pendingOrders + s.processingOrders} order(s) ready to pack`
                : 'Dispatch queue clear'}
            </span>
          </div>
          <span style={{ fontSize: '0.72rem', color: 'var(--ad-sky)', fontWeight: 700 }}>Orders →</span>
        </div>

        <div className={styles.noticePill} onClick={() => onNavigate('inventory')} style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span className={`${styles.badge} ${s.outOfStockProducts > 0 ? styles.badgeDanger : s.lowStockProducts > 0 ? styles.badgeWarn : styles.badgeSuccess}`}>
              {s.outOfStockProducts > 0 ? 'CRITICAL' : s.lowStockProducts > 0 ? 'LOW' : 'OK'}
            </span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
              {s.lowStockProducts + s.outOfStockProducts > 0
                ? `${s.lowStockProducts + s.outOfStockProducts} stock alert(s)`
                : 'All inventory healthy'}
            </span>
          </div>
          <span style={{ fontSize: '0.72rem', color: 'var(--ad-sky)', fontWeight: 700 }}>Stock →</span>
        </div>

        <div className={styles.noticePill} onClick={() => onNavigate('staff')} style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span className={`${styles.badge} ${styles.badgeSuccess}`}>SECURED</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
              Hidden ops portal &amp; RBAC active
            </span>
          </div>
          <span style={{ fontSize: '0.72rem', color: 'var(--ad-sky)', fontWeight: 700 }}>Staff →</span>
        </div>
      </div>

      {/* Primary Executive KPIs */}
      <div className={styles.kpiGrid}>
        {canViewFinance && (
          <>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Revenue ({data.range.label})</span>
              <span className={styles.kpiValue}>{fmtNaira(s.rangeRevenueKobo)}</span>
              <div className={styles.kpiSub}>{renderDelta(s.rangeRevenueDeltaPct)}</div>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Lifetime / Today / Month</span>
              <span className={styles.kpiValue}>{fmtNaira(s.totalRevenueAllTimeKobo)}</span>
              <div className={styles.kpiSub}>
                <span>Today: <strong>{fmtNaira(s.revenueTodayKobo)}</strong></span>
                <span>· Month: {fmtNaira(s.revenueMonthKobo)}</span>
              </div>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Avg Order Value &amp; Net</span>
              <span className={styles.kpiValue}>{fmtNaira(s.aovKobo)}</span>
              <div className={styles.kpiSub}>
                {renderDelta(s.aovDeltaPct)} · Net: {fmtNaira(s.rangeNetRevenueKobo)}
              </div>
            </div>
          </>
        )}

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Orders ({data.range.label})</span>
          <span className={styles.kpiValue}>{s.rangeOrdersCount}</span>
          <div className={styles.kpiSub}>
            {renderDelta(s.rangeOrdersDeltaPct)} · All-time: {s.totalOrders}
          </div>
        </div>

        <div className={styles.kpiCard} onClick={() => onNavigate('orders')} style={{ cursor: 'pointer' }}>
          <span className={styles.kpiLabel}>Fulfillment Pipeline</span>
          <span className={styles.kpiValue}>{s.pendingOrders + s.processingOrders} Active</span>
          <div className={styles.kpiSub}>
            Paid: {s.paidOrders} · Shipped: {s.shippedOrders} · Delivered: {s.deliveredOrders}
          </div>
        </div>

        <div className={styles.kpiCard} onClick={() => onNavigate('payments')} style={{ cursor: 'pointer' }}>
          <span className={styles.kpiLabel}>Payments &amp; Refunds</span>
          <span className={styles.kpiValue}>{s.pendingPayments + s.unresolvedPaymentVerification} Open</span>
          <div className={styles.kpiSub}>
            Verifying: {s.unresolvedPaymentVerification} · Refunded: {s.refundedOrders} · Cancelled: {s.cancelledOrders}
          </div>
        </div>

        <div className={styles.kpiCard} onClick={() => onNavigate('customers')} style={{ cursor: 'pointer' }}>
          <span className={styles.kpiLabel}>Customers &amp; Loyalty</span>
          <span className={styles.kpiValue}>{s.totalCustomers}</span>
          <div className={styles.kpiSub}>
            New: {s.newCustomers} · Returning: {s.returningCustomers} · Accounts: {s.totalRegisteredCustomers}
          </div>
        </div>

        <div className={styles.kpiCard} onClick={() => onNavigate('inventory')} style={{ cursor: 'pointer' }}>
          <span className={styles.kpiLabel}>Inventory Health</span>
          <span className={styles.kpiValue} style={{ color: s.outOfStockProducts > 0 ? 'var(--ad-danger)' : undefined }}>
            {s.lowStockProducts + s.outOfStockProducts} Alerts
          </span>
          <div className={styles.kpiSub}>
            Low stock: {s.lowStockProducts} · Out of stock: {s.outOfStockProducts} · Checkout rate:{' '}
            {s.checkoutCompletionRatePct !== null ? `${s.checkoutCompletionRatePct}%` : '—'}
          </div>
        </div>
      </div>

      {/* Interactive Real Chart + Operational Queue */}
      <div className={styles.splitGrid}>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Real Performance Trend ({data.range.label})</h3>
              <p className={styles.cardSub}>Calculated directly from database orders &amp; timestamps</p>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {canViewFinance && (
                <button
                  type="button"
                  onClick={() => setChartMetric('revenue')}
                  className={`${styles.pillBtn} ${chartMetric === 'revenue' ? styles.pillBtnActive : ''}`}
                >
                  Revenue (₦)
                </button>
              )}
              <button
                type="button"
                onClick={() => setChartMetric('orders')}
                className={`${styles.pillBtn} ${chartMetric === 'orders' ? styles.pillBtnActive : ''}`}
              >
                Orders
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('customers')}
                className={`${styles.pillBtn} ${chartMetric === 'customers' ? styles.pillBtnActive : ''}`}
              >
                Acquisitions
              </button>
            </div>
          </div>

          <div style={{ width: '100%', height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              {chartMetric === 'revenue' ? (
                <AreaChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₦${Number(v).toLocaleString()}`} />
                  <Tooltip formatter={(val) => [`₦${Number(val).toLocaleString()}`, 'Verified Revenue']} />
                  <Area type="monotone" dataKey="revenueNaira" stroke="#0284c7" fill="rgba(56,182,255,0.18)" strokeWidth={2.2} />
                </AreaChart>
              ) : (
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar
                    dataKey={chartMetric === 'orders' ? 'orders' : 'newCustomers'}
                    fill="#0284c7"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Stock & Channel Insights */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>Payment Channels</h3>
            </div>
            {data.paymentChannels.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>No paid channels in selected range.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.paymentChannels.map((ch) => (
                  <div key={ch.channel} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                    <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{ch.channel.replace(/_/g, ' ')}</span>
                    <span>
                      <strong>{ch.count}</strong> · {canViewFinance ? fmtNaira(ch.revenueKobo) : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>Restock Alerts</h3>
              <button type="button" onClick={() => onNavigate('inventory')} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                Manage Stock
              </button>
            </div>
            {data.stockAlerts.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>All variants above threshold.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.stockAlerts.slice(0, 5).map((al) => (
                  <div key={al.variantId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '72%' }}>
                      {al.productName} ({al.size})
                    </span>
                    <span className={`${styles.badge} ${al.stock === 0 ? styles.badgeDanger : styles.badgeWarn}`}>
                      {al.stock === 0 ? 'OUT' : `${al.stock} left`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Category & Product Performance */}
      <div className={styles.splitGrid2}>
        <div className={styles.card}>
          <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>
            Best-Selling Products ({data.range.label})
          </h3>
          {data.topProducts.length === 0 ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>No paid product sales recorded in this range.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.topProducts.map((p) => (
                <div key={p.productId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.83rem', borderBottom: '1px solid var(--ad-border)', paddingBottom: 6 }}>
                  <span>
                    <strong>{p.name}</strong> <span style={{ color: 'var(--ad-text-muted)' }}>({p.unitsSold} sold)</span>
                  </span>
                  <strong>{canViewFinance ? fmtNaira(p.revenueKobo) : `${p.unitsSold} units`}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={styles.card}>
          <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>
            Sales by Category ({data.range.label})
          </h3>
          {data.salesByCategory.length === 0 ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>No category breakdown in this range.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.salesByCategory.map((c) => (
                <div key={c.category} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.83rem', borderBottom: '1px solid var(--ad-border)', paddingBottom: 6 }}>
                  <span style={{ textTransform: 'capitalize', fontWeight: 700 }}>{c.category.replace(/-/g, ' ')}</span>
                  <span>
                    {c.unitsSold} units · <strong>{canViewFinance ? fmtNaira(c.revenueKobo) : ''}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   2. ORDERS MANAGEMENT (Server Pagination + Bulk Update + Mobile Cards)
   ============================================================================ */
export function OrdersManagementView({
  orders,
  counts,
  filter,
  search,
  sort,
  page,
  totalPages,
  canManageOrders,
  onFilterChange,
  onSearchChange,
  onSortChange,
  onPageChange,
  onSelectOrder,
  onRefresh,
  onToast,
}: {
  orders: Order[];
  counts: Record<string, number>;
  filter: string;
  search: string;
  sort: string;
  page: number;
  totalPages: number;
  canManageOrders: boolean;
  onFilterChange: (f: string) => void;
  onSearchChange: (q: string) => void;
  onSortChange: (s: string) => void;
  onPageChange: (p: number) => void;
  onSelectOrder: (o: Order) => void;
  onRefresh: () => Promise<void>;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [selectedRefs, setSelectedRefs] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<'processing' | 'shipped' | 'delivered'>('processing');
  const [runningBulk, setRunningBulk] = useState(false);

  const toggleSelect = (ref: string) => {
    setSelectedRefs((prev) => (prev.includes(ref) ? prev.filter((r) => r !== ref) : [...prev, ref]));
  };

  const handleBulkSubmit = async () => {
    if (selectedRefs.length === 0) return;
    const confirmed = window.confirm(
      `Update ${selectedRefs.length} selected order(s) to "${bulkStatus.toUpperCase()}"? Unpaid orders will be skipped safely.`
    );
    if (!confirmed) return;
    setRunningBulk(true);
    try {
      const res = await fetch('/api/admin/orders/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReferences: selectedRefs,
          fulfillmentStatus: bulkStatus,
          note: `Bulk update by admin to ${bulkStatus}`,
          sendEmail: true,
        }),
      });
      const json = await res.json();
      const succeeded = (json.results || []).filter((r: { ok: boolean }) => r.ok).length;
      const failed = (json.results || []).length - succeeded;
      onToast(
        failed > 0
          ? `Updated ${succeeded} orders; ${failed} skipped due to workflow guard.`
          : `Updated ${succeeded} order(s) to ${bulkStatus}.`,
        succeeded === 0
      );
      setSelectedRefs([]);
      await onRefresh();
    } finally {
      setRunningBulk(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className={styles.pillBar}>
        {[
          ['all', `All (${counts.all ?? 0})`],
          ['new', `New Paid (${counts.newPaid ?? 0})`],
          ['awaiting_payment', `Awaiting Payment (${counts.awaitingPayment ?? 0})`],
          ['processing', `Packing (${counts.processing ?? 0})`],
          ['shipped', `Shipped (${counts.shipped ?? 0})`],
          ['delivered', `Delivered (${counts.delivered ?? 0})`],
          ['failed', `Failed (${counts.failedPayment ?? 0})`],
          ['refunded', `Refunded (${counts.refunded ?? 0})`],
          ['cancelled', `Cancelled (${counts.cancelled ?? 0})`],
        ].map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            onClick={() => onFilterChange(id)}
            className={`${styles.pillBtn} ${filter === id ? styles.pillBtnActive : ''}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className={styles.toolbar}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 420 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--ad-text-muted)' }} />
          <input
            className={styles.input}
            style={{ paddingLeft: 36 }}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search order #, customer, email, phone, waybill..."
          />
        </div>
        <select
          className={styles.select}
          style={{ width: 'auto', minWidth: 160 }}
          value={sort}
          onChange={(e) => onSortChange(e.target.value)}
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="total_desc">Highest Total (₦)</option>
          <option value="total_asc">Lowest Total (₦)</option>
        </select>
      </div>

      {canManageOrders && selectedRefs.length > 0 && (
        <div className={styles.card} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, borderColor: 'var(--ad-sky)' }}>
          <strong>{selectedRefs.length} order(s) selected</strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select className={styles.select} style={{ width: 'auto' }} value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value as typeof bulkStatus)}>
              <option value="processing">Mark Packed / Processing</option>
              <option value="shipped">Mark Shipped &amp; Notify</option>
              <option value="delivered">Mark Delivered &amp; Notify</option>
            </select>
            <button type="button" onClick={handleBulkSubmit} disabled={runningBulk} className={`${styles.btn} ${styles.btnSky} ${styles.btnSm}`}>
              {runningBulk ? 'Applying...' : 'Apply Bulk Update'}
            </button>
            <button type="button" onClick={() => setSelectedRefs([])} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
              Clear
            </button>
          </div>
        </div>
      )}

      <div className={styles.card} style={{ padding: 0, overflow: 'hidden' }}>
        <div className={styles.desktopTableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                {canManageOrders && <th style={{ width: 34 }}></th>}
                <th>Order #</th>
                <th>Customer</th>
                <th>Destination</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Fulfillment</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--ad-text-muted)' }}>
                    No orders match this view.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr
                    key={o.orderReference}
                    className={styles.tableRowHover}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onSelectOrder(o)}
                  >
                    {canManageOrders && (
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedRefs.includes(o.orderReference)}
                          onChange={() => toggleSelect(o.orderReference)}
                        />
                      </td>
                    )}
                    <td>
                      <strong>#{o.orderReference}</strong>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{o.customerName}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--ad-text-muted)' }}>{o.customerEmail}</div>
                    </td>
                    <td>
                      {o.deliveryCity}, {o.deliveryState}
                    </td>
                    <td>
                      <strong>{fmtNaira(o.totalKobo)}</strong>
                    </td>
                    <td>
                      <span
                        className={`${styles.badge} ${
                          o.paymentStatus === 'paid'
                            ? styles.badgeSuccess
                            : o.paymentStatus === 'failed' || o.paymentStatus === 'refunded'
                            ? styles.badgeDanger
                            : styles.badgeWarn
                        }`}
                      >
                        {o.paymentStatus}
                      </span>
                    </td>
                    <td>
                      <span className={`${styles.badge} ${o.fulfillmentStatus === 'delivered' ? styles.badgeSuccess : styles.badgeSky}`}>
                        {o.fulfillmentStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.76rem', color: 'var(--ad-text-muted)' }}>{fmtDateTime(o.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card View */}
        <div className={styles.mobileCards} style={{ padding: 12 }}>
          {orders.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--ad-text-muted)', margin: 16 }}>No orders match this view.</p>
          ) : (
            orders.map((o) => (
              <div key={o.orderReference} className={styles.mobileCard} onClick={() => onSelectOrder(o)}>
                <div className={styles.mobileCardTop}>
                  <div>
                    <strong>#{o.orderReference}</strong>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>{o.customerName}</div>
                  </div>
                  <strong>{fmtNaira(o.totalKobo)}</strong>
                </div>
                <div className={styles.mobileCardMeta}>
                  <span>
                    {o.deliveryCity}, {o.deliveryState}
                  </span>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <span className={`${styles.badge} ${o.paymentStatus === 'paid' ? styles.badgeSuccess : styles.badgeWarn}`}>
                      {o.paymentStatus}
                    </span>
                    <span className={`${styles.badge} ${styles.badgeSky}`}>{o.fulfillmentStatus.replace(/_/g, ' ')}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10 }}>
          <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
            Previous
          </button>
          <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>
            Page {page} of {totalPages}
          </span>
          <button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. PRODUCTS CATALOG MANAGEMENT
   ============================================================================ */
export function ProductsCatalogView({
  products,
  categories,
  canManage,
  onCreateNew,
  onEdit,
  onRefresh,
  onCategoriesChanged,
  onToast,
}: {
  products: EnterpriseProduct[];
  categories: StoreCategory[];
  canManage: boolean;
  onCreateNew: () => void;
  onEdit: (p: EnterpriseProduct) => void;
  onRefresh: () => Promise<void>;
  onCategoriesChanged?: (cats: StoreCategory[]) => void;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'draft' | 'archived'>('all');
  const [flippedThumbs, setFlippedThumbs] = useState<Record<string, boolean>>({});
  const [actionTarget, setActionTarget] = useState<EnterpriseProduct | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [catManagerOpen, setCatManagerOpen] = useState(false);

  const getCategoryLabel = (slug: string) => {
    const match = categories.find((c) => c.slug === slug);
    if (match) return match.name;
    return slug.replace(/-/g, ' ');
  };

  const filtered = products.filter((p) => {
    const st = p.status || (p.isPublished ? 'active' : 'draft');
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        p.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleTogglePublish = async (p: EnterpriseProduct, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextPub = !p.isPublished;
    const res = await fetch(`/api/admin/products/${encodeURIComponent(p.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublished: nextPub, status: nextPub ? 'active' : 'draft' }),
    });
    if (res.ok) {
      onToast(`${p.name} ${nextPub ? 'published live' : 'unpublished (moved to draft)'}.`);
      await onRefresh();
    } else {
      onToast('Could not change publication status.', true);
    }
  };

  const handleArchiveProduct = async (p: EnterpriseProduct) => {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(p.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublished: false, status: 'archived' }),
      });
      if (res.ok) {
        onToast(`${p.name} archived safely. Historical orders remain intact.`);
        setActionTarget(null);
        await onRefresh();
      } else {
        onToast('Could not archive product.', true);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteProduct = async (p: EnterpriseProduct) => {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(p.id)}`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => null);
      if (res.ok) {
        onToast(`${p.name} permanently deleted.`);
        setActionTarget(null);
        await onRefresh();
      } else if (res.status === 409 && json?.hasOrderHistory) {
        onToast(
          json.error || 'This product has historical orders — click Archive instead.',
          true
        );
      } else {
        onToast(json?.error || 'Could not delete product.', true);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const getProductPreviewImage = (p: EnterpriseProduct) => {
    const primary = p.images.find((i) => i.isPrimary)?.imageUrl || p.images[0]?.imageUrl;
    const back = p.images.find((i) => i.imageUrl !== primary)?.imageUrl;
    const isFlipped = Boolean(flippedThumbs[p.id]) && Boolean(back);
    return {
      src: isFlipped ? back : primary,
      hasBack: Boolean(back),
      isFlipped,
    };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className={styles.toolbar}>
        <div className={styles.pillBar}>
          {(['all', 'active', 'draft', 'archived'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`${styles.pillBtn} ${statusFilter === st ? styles.pillBtnActive : ''}`}
            >
              {st.toUpperCase()}
            </button>
          ))}
        </div>
        {canManage && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setCatManagerOpen(true)} className={`${styles.btn} ${styles.btnSecondary}`}>
              <Tags size={15} />
              <span>Categories ({categories.length})</span>
            </button>
            <button type="button" onClick={onCreateNew} className={`${styles.btn} ${styles.btnPrimary}`}>
              <Plus size={15} />
              <span>Add Product</span>
            </button>
          </div>
        )}
      </div>

      <div style={{ position: 'relative', maxWidth: 420 }}>
        <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--ad-text-muted)' }} />
        <input
          className={styles.input}
          style={{ paddingLeft: 36 }}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product name, category, or SKU..."
        />
      </div>

      <div className={styles.card} style={{ padding: 0, overflow: 'hidden' }}>
        <div className={styles.desktopTableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const preview = getProductPreviewImage(p);
                const stock = p.variants.reduce((s, v) => s + v.stockQuantity, 0);
                const statusLabel = p.status || (p.isPublished ? 'active' : 'draft');
                return (
                  <tr key={p.id} className={styles.tableRowHover} style={{ cursor: 'pointer' }} onClick={() => onEdit(p)}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ position: 'relative', width: 48, height: 48, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                          {preview.src ? (
                            <img src={preview.src} alt={p.name} style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--ad-border)' }} />
                          ) : (
                            <div style={{ width: 48, height: 48, borderRadius: 8, background: 'var(--ad-surface-alt)' }} />
                          )}
                          {preview.hasBack && (
                            <button
                              type="button"
                              onClick={() => setFlippedThumbs((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}
                              className={styles.productThumbFlipBtn}
                              title="Toggle front/back preview"
                            >
                              {preview.isFlipped ? 'Front' : 'Back'}
                            </button>
                          )}
                        </div>
                        <div>
                          <strong>{p.name}</strong>
                          <div style={{ fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>
                            {p.variants.length} variants · {p.sku || p.slug}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>
                      <div>{getCategoryLabel(p.category)}</div>
                      {(p.orderType === 'custom_made' || p.orderType === 'preorder') && (
                        <span
                          className={`${styles.badge} ${p.orderType === 'custom_made' ? styles.badgeWarn : styles.badgeNeutral}`}
                          style={{ marginTop: 4, display: 'inline-block' }}
                        >
                          {p.orderType === 'custom_made' ? 'Custom Made' : 'Pre-Order'}
                        </span>
                      )}
                    </td>
                    <td>
                      <strong>{fmtNaira(p.priceKobo)}</strong>
                      {p.salePriceKobo && p.salePriceKobo < p.priceKobo && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--ad-sky)' }}>Sale: {fmtNaira(p.salePriceKobo)}</div>
                      )}
                    </td>
                    <td>
                      {p.orderType === 'custom_made' || p.orderType === 'preorder' ? (
                        <span className={`${styles.badge} ${styles.badgeNeutral}`}>
                          {p.orderType === 'custom_made' ? 'Made to Order' : 'Pre-Order'}
                        </span>
                      ) : (
                        <span className={`${styles.badge} ${stock === 0 ? styles.badgeDanger : stock <= 5 ? styles.badgeWarn : styles.badgeSuccess}`}>
                          {stock} units
                        </span>
                      )}
                    </td>
                    <td>
                      <span className={`${styles.badge} ${statusLabel === 'active' ? styles.badgeSuccess : statusLabel === 'archived' ? styles.badgeWarn : styles.badgeNeutral}`}>
                        {statusLabel}
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <a
                          href={`/products/${p.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                        >
                          <Eye size={12} /> View
                        </a>
                        <button type="button" onClick={() => onEdit(p)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                          <Edit3 size={12} /> Edit
                        </button>
                        {canManage && (
                          <>
                            <button type="button" onClick={(e) => handleTogglePublish(p, e)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                              {p.isPublished ? 'Unpublish' : 'Publish'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setActionTarget(p)}
                              className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                              title="Archive or delete product"
                            >
                              <Trash2 size={12} /> Manage
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className={styles.mobileCards} style={{ padding: 12 }}>
          {filtered.map((p) => {
            const preview = getProductPreviewImage(p);
            const stock = p.variants.reduce((s, v) => s + v.stockQuantity, 0);
            const statusLabel = p.status || (p.isPublished ? 'active' : 'draft');
            return (
              <div key={p.id} className={styles.mobileCard} onClick={() => onEdit(p)}>
                <div className={styles.productCardTop}>
                  <div className={styles.productThumbWrap} onClick={(e) => e.stopPropagation()}>
                    {preview.src ? (
                      <img src={preview.src} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : null}
                    {preview.hasBack && (
                      <button
                        type="button"
                        onClick={() => setFlippedThumbs((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}
                        className={styles.productThumbFlipBtn}
                      >
                        {preview.isFlipped ? 'Front' : 'Back'}
                      </button>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <strong style={{ fontSize: '0.92rem', lineHeight: 1.25 }}>{p.name}</strong>
                      <strong style={{ fontSize: '0.88rem', whiteSpace: 'nowrap' }}>{fmtNaira(p.priceKobo)}</strong>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--ad-text-muted)', marginTop: 2, textTransform: 'capitalize' }}>
                      {getCategoryLabel(p.category)} · {p.variants.length} variants
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      {p.orderType === 'custom_made' || p.orderType === 'preorder' ? (
                        <span className={`${styles.badge} ${styles.badgeWarn}`}>
                          {p.orderType === 'custom_made' ? 'Custom Made' : 'Pre-Order'}
                        </span>
                      ) : (
                        <span className={`${styles.badge} ${stock === 0 ? styles.badgeDanger : stock <= 5 ? styles.badgeWarn : styles.badgeSuccess}`}>
                          {stock} in stock
                        </span>
                      )}
                      <span className={`${styles.badge} ${statusLabel === 'active' ? styles.badgeSuccess : statusLabel === 'archived' ? styles.badgeWarn : styles.badgeNeutral}`}>
                        {statusLabel === 'active' ? 'Live' : statusLabel === 'archived' ? 'Archived' : 'Draft'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className={styles.productActionRow} onClick={(e) => e.stopPropagation()}>
                  <a
                    href={`/products/${p.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                  >
                    <Eye size={12} /> View
                  </a>
                  <button type="button" onClick={() => onEdit(p)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                    <Edit3 size={12} /> Edit
                  </button>
                  {canManage && (
                    <>
                      <button type="button" onClick={(e) => handleTogglePublish(p, e)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                        {p.isPublished ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArchiveProduct(p)}
                        disabled={busyAction || statusLabel === 'archived'}
                        className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                      >
                        <Archive size={12} /> Archive
                      </button>
                      <button
                        type="button"
                        onClick={() => setActionTarget(p)}
                        className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {actionTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(10, 10, 12, 0.56)',
            zIndex: 90,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => !busyAction && setActionTarget(null)}
        >
          <div
            className={styles.card}
            style={{ width: '100%', maxWidth: 440, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className={styles.cardTitle} style={{ fontSize: '1rem' }}>
              Manage &ldquo;{actionTarget.name}&rdquo;
            </h3>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ad-text-secondary)', lineHeight: 1.5 }}>
              <strong>Unpublish</strong> moves the drop to draft while keeping inventory editable.{' '}
              <strong>Archive</strong> retires it from storefront &amp; active lists while preserving historical orders.{' '}
              <strong>Delete</strong> permanently removes unused test or duplicate drops (blocked automatically if existing orders reference it).
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                disabled={busyAction}
                onClick={(e) => {
                  handleTogglePublish(actionTarget, e);
                  setActionTarget(null);
                }}
                className={`${styles.btn} ${styles.btnSecondary}`}
              >
                {actionTarget.isPublished ? 'Unpublish (Move to Draft)' : 'Publish Live to Storefront'}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleArchiveProduct(actionTarget)}
                className={`${styles.btn} ${styles.btnSky}`}
              >
                <Archive size={14} /> Archive Product (Recommended)
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleDeleteProduct(actionTarget)}
                className={`${styles.btn} ${styles.btnDanger}`}
              >
                <Trash2 size={14} /> {busyAction ? 'Processing...' : 'Permanently Delete Product'}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => setActionTarget(null)}
                className={`${styles.btn} ${styles.btnSecondary}`}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {catManagerOpen && (
        <CategoryManagerModal
          categories={categories}
          onClose={() => setCatManagerOpen(false)}
          onChanged={async (nextCats) => {
            onCategoriesChanged?.(nextCats);
            await onRefresh();
          }}
          onToast={onToast}
        />
      )}
    </div>
  );
}

function CategoryManagerModal({
  categories,
  onClose,
  onChanged,
  onToast,
}: {
  categories: StoreCategory[];
  onClose: () => void;
  onChanged: (cats: StoreCategory[]) => Promise<void>;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [editingSlug, setEditingSlug] = useState<string>('');
  const [name, setName] = useState('');
  const [shortLabel, setShortLabel] = useState('');
  const [tag, setTag] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('/assets/products/deendrip-vt-shirt-black.jpeg');
  const [sortOrder, setSortOrder] = useState(categories.length + 1);
  const [showOnHome, setShowOnHome] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [reassignSlug, setReassignSlug] = useState(categories[0]?.slug || 'tees');

  const resetForm = () => {
    setEditingSlug('');
    setName('');
    setShortLabel('');
    setTag('');
    setDescription('');
    setImageUrl('/assets/products/deendrip-vt-shirt-black.jpeg');
    setSortOrder(categories.length + 1);
    setShowOnHome(true);
    setIsActive(true);
  };

  const loadForEdit = (c: StoreCategory) => {
    setEditingSlug(c.slug);
    setName(c.name);
    setShortLabel(c.shortLabel || c.name);
    setTag(c.tag || '');
    setDescription(c.description || '');
    setImageUrl(c.imageUrl || '/assets/products/deendrip-vt-shirt-black.jpeg');
    setSortOrder(c.sortOrder || 1);
    setShowOnHome(Boolean(c.showOnHome));
    setIsActive(Boolean(c.isActive));
  };

  const handleUploadImage = async (file: File | undefined) => {
    if (!file) return;
    setUploadingImg(true);
    try {
      const optimized = await compressAndSanitizeImage(file, { maxDimension: 960, quality: 0.84 });
      const res = await fetch('/api/admin/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl: optimized.dataUrl,
          filename: file.name,
          altText: `${name || 'Category'} cover`,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.asset?.url) throw new Error(data.error || 'Image upload failed');
      setImageUrl(data.asset.url);
      onToast('Category image uploaded.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed', true);
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onToast('Category name is required.', true);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: editingSlug || undefined,
          name: name.trim(),
          shortLabel: shortLabel.trim() || name.trim(),
          tag: tag.trim(),
          title: name.trim(),
          description: description.trim(),
          imageUrl: imageUrl.trim(),
          sortOrder: Number(sortOrder) || 1,
          showOnHome,
          isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save category');
      await onChanged(data.categories || []);
      onToast(editingSlug ? `Updated "${name.trim()}"` : `Created "${name.trim()}"`);
      resetForm();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save category', true);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (slugToDelete: string) => {
    if (categories.length <= 1) {
      onToast('At least one category must remain.', true);
      return;
    }
    const targetReassign = reassignSlug === slugToDelete
      ? categories.find((c) => c.slug !== slugToDelete)?.slug
      : reassignSlug;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: slugToDelete, reassignToSlug: targetReassign }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete category');
      await onChanged(data.categories || []);
      if (editingSlug === slugToDelete) resetForm();
      onToast(`Deleted category "${slugToDelete}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(10, 10, 12, 0.58)',
        zIndex: 95,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className={styles.card}
        style={{
          width: '100%',
          maxWidth: 780,
          maxHeight: '88vh',
          overflowY: 'auto',
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h3 className={styles.cardTitle} style={{ fontSize: '1.05rem', margin: 0 }}>
              Storefront Categories Manager
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--ad-text-muted)' }}>
              Add, rename, reorder, or upload cover imagery for homepage &amp; shop categories.
            </p>
          </div>
          <button type="button" onClick={onClose} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
            <X size={14} /> Close
          </button>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, border: '1px solid var(--ad-border)', borderRadius: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '0.86rem' }}>
              {editingSlug ? `Editing "${editingSlug}"` : 'Add New Category'}
            </strong>
            {editingSlug && (
              <button type="button" onClick={resetForm} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                + Switch to Create New
              </button>
            )}
          </div>
          <div className={styles.splitGrid2}>
            <div>
              <label className={styles.fieldLabel}>Display Name *</label>
              <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jalabs & Gowns" required />
            </div>
            <div>
              <label className={styles.fieldLabel}>Compact Chip Label</label>
              <input className={styles.input} value={shortLabel} onChange={(e) => setShortLabel(e.target.value)} placeholder="e.g. Jalabs" />
            </div>
          </div>
          <div className={styles.splitGrid2}>
            <div>
              <label className={styles.fieldLabel}>Cover Image URL</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input className={styles.input} value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="/assets/products/..." />
                <label className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  <Upload size={13} /> {uploadingImg ? '...' : 'Upload'}
                  <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleUploadImage(e.target.files?.[0])} />
                </label>
              </div>
            </div>
            <div>
              <label className={styles.fieldLabel}>Sort Order</label>
              <input className={styles.input} type="number" min="1" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value || 1))} />
            </div>
          </div>
          <div>
            <label className={styles.fieldLabel}>Short Collection Description</label>
            <input className={styles.input} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Tailored two-piece kaftans, embroidered jalabs, and custom studio gowns." />
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={showOnHome} onChange={(e) => setShowOnHome(e.target.checked)} />
                Show on Homepage Grid
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Active in Shop Filter
              </label>
            </div>
            <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}>
              {saving ? 'Saving...' : editingSlug ? 'Save Changes' : 'Create Category'}
            </button>
          </div>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '0.84rem' }}>Existing Categories ({categories.length})</strong>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--ad-text-muted)' }}>
              <span>Reassign deleted items to:</span>
              <select className={styles.select} style={{ width: 'auto', padding: '4px 8px', fontSize: '0.76rem' }} value={reassignSlug} onChange={(e) => setReassignSlug(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
            {categories.map((c) => (
              <div
                key={c.slug}
                style={{
                  border: '1px solid var(--ad-border)',
                  borderRadius: 10,
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <img
                    src={c.imageUrl || '/assets/products/deendrip-vt-shirt-black.jpeg'}
                    alt={c.name}
                    style={{ width: 42, height: 42, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.84rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.name}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--ad-text-muted)' }}>
                      #{c.sortOrder} · /{c.slug} {!c.showOnHome ? '· Hidden Home' : ''}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => loadForEdit(c)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} style={{ flex: 1 }}>
                    <Edit3 size={12} /> Edit
                  </button>
                  <button type="button" disabled={saving || categories.length <= 1} onClick={() => handleDelete(c.slug)} className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}>
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   4. INVENTORY & STOCK OPERATIONS MODULE
   ============================================================================ */
export function InventoryControlView({
  variants,
  movements,
  summary,
  canManage,
  onRefresh,
  onToast,
}: {
  variants: InventoryVariantRow[];
  movements: InventoryMovementRow[];
  summary: {
    totalVariants: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalRetailValuationKobo: number;
    totalCostValuationKobo: number | null;
  };
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [filter, setFilter] = useState<'all' | 'low_stock' | 'out_of_stock'>('all');
  const [search, setSearch] = useState('');
  const [adjusting, setAdjusting] = useState<InventoryVariantRow | null>(null);
  const [newQty, setNewQty] = useState(0);
  const [newThreshold, setNewThreshold] = useState(3);
  const [reason, setReason] = useState('Restock shipment');
  const [saving, setSaving] = useState(false);

  const filtered = variants.filter((v) => {
    if (filter !== 'all' && v.status !== filter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return v.productName.toLowerCase().includes(q) || v.sku.toLowerCase().includes(q) || v.size.toLowerCase().includes(q);
    }
    return true;
  });

  const handleOpenAdjust = (v: InventoryVariantRow) => {
    setAdjusting(v);
    setNewQty(v.stockQuantity);
    setNewThreshold(v.lowStockThreshold);
    setReason('Restock shipment');
  };

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjusting) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: adjusting.variantId,
          newQuantity: newQty,
          lowStockThreshold: newThreshold,
          reason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onToast(json?.error || 'Could not adjust stock.', true);
        return;
      }
      onToast(`Updated ${adjusting.productName} (${adjusting.size}) stock to ${newQty}.`);
      setAdjusting(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total On-Hand Units</span>
          <span className={styles.kpiValue}>{summary.totalUnits.toLocaleString()}</span>
          <span className={styles.kpiSub}>Across {summary.totalVariants} active SKUs</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Low Stock Alerts</span>
          <span className={styles.kpiValue} style={{ color: 'var(--ad-warn)' }}>{summary.lowStockCount}</span>
          <span className={styles.kpiSub}>Variants at or below threshold</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Out of Stock</span>
          <span className={styles.kpiValue} style={{ color: 'var(--ad-danger)' }}>{summary.outOfStockCount}</span>
          <span className={styles.kpiSub}>Immediate restock needed</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Inventory Retail Value</span>
          <span className={styles.kpiValue}>{fmtNaira(summary.totalRetailValuationKobo)}</span>
          <span className={styles.kpiSub}>
            {summary.totalCostValuationKobo !== null ? `Cost value: ${fmtNaira(summary.totalCostValuationKobo)}` : 'Valuation at current prices'}
          </span>
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.pillBar}>
          <button type="button" onClick={() => setFilter('all')} className={`${styles.pillBtn} ${filter === 'all' ? styles.pillBtnActive : ''}`}>
            All SKUs ({variants.length})
          </button>
          <button type="button" onClick={() => setFilter('low_stock')} className={`${styles.pillBtn} ${filter === 'low_stock' ? styles.pillBtnActive : ''}`}>
            Low Stock ({summary.lowStockCount})
          </button>
          <button type="button" onClick={() => setFilter('out_of_stock')} className={`${styles.pillBtn} ${filter === 'out_of_stock' ? styles.pillBtnActive : ''}`}>
            Out of Stock ({summary.outOfStockCount})
          </button>
        </div>
        <input
          className={styles.input}
          style={{ maxWidth: 320 }}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by product or SKU..."
        />
      </div>

      <div className={styles.card} style={{ padding: 0, overflow: 'hidden' }}>
        <div className={styles.desktopTableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Product &amp; Variant</th>
                <th>SKU</th>
                <th>Available</th>
                <th>Threshold</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => (
                <tr key={v.variantId} className={styles.tableRowHover}>
                  <td>
                    <strong>{v.productName}</strong>
                    <div style={{ fontSize: '0.75rem', color: 'var(--ad-text-muted)' }}>
                      Size: {v.size} {v.color ? `· ${v.color}` : ''}
                    </div>
                  </td>
                  <td style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: '0.78rem' }}>{v.sku}</td>
                  <td>
                    <strong>{v.stockQuantity}</strong>
                  </td>
                  <td>{v.lowStockThreshold}</td>
                  <td>
                    <span
                      className={`${styles.badge} ${
                        v.status === 'out_of_stock' ? styles.badgeDanger : v.status === 'low_stock' ? styles.badgeWarn : styles.badgeSuccess
                      }`}
                    >
                      {v.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td>
                    {canManage && (
                      <button type="button" onClick={() => handleOpenAdjust(v)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                        <ArrowUpDown size={12} /> Adjust / Restock
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={styles.mobileCards} style={{ padding: 12 }}>
          {filtered.map((v) => (
            <div key={v.variantId} className={styles.mobileCard}>
              <div className={styles.mobileCardTop}>
                <div>
                  <strong>{v.productName}</strong>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ad-text-muted)' }}>{v.size} · {v.sku}</div>
                </div>
                <strong>{v.stockQuantity} qty</strong>
              </div>
              <div className={styles.mobileCardMeta}>
                <span className={`${styles.badge} ${v.status === 'out_of_stock' ? styles.badgeDanger : styles.badgeSuccess}`}>
                  {v.status.replace(/_/g, ' ')}
                </span>
                {canManage && (
                  <button type="button" onClick={() => handleOpenAdjust(v)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                    Adjust Stock
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Real Inventory Movement Audit Trail */}
      <div className={styles.card}>
        <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>
          Stock Movement Audit Trail
        </h3>
        {movements.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>No stock movements logged yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {movements.slice(0, 20).map((m) => (
              <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: '0.8rem', borderBottom: '1px solid var(--ad-border)', paddingBottom: 7 }}>
                <div>
                  <strong>{m.productName}</strong> ({m.variantLabel}) · <span style={{ color: 'var(--ad-text-muted)' }}>{m.reason}</span>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <span className={`${styles.badge} ${m.changeQty >= 0 ? styles.badgeSuccess : styles.badgeWarn}`}>
                    {m.changeQty >= 0 ? `+${m.changeQty}` : m.changeQty} → {m.newQty}
                  </span>
                  <span style={{ color: 'var(--ad-text-muted)', fontSize: '0.73rem' }}>
                    {m.actorName} · {fmtDateTime(m.createdAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Stock Adjustment Modal */}
      {adjusting && (
        <div className={styles.modalCenterOverlay} onClick={(e) => { if (e.target === e.currentTarget) setAdjusting(null); }}>
          <form onSubmit={handleSaveAdjustment} className={styles.modalBox} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className={styles.cardTitle}>Adjust Stock: {adjusting.productName} ({adjusting.size})</h3>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--ad-text-muted)' }}>SKU: {adjusting.sku} · Current quantity: {adjusting.stockQuantity}</p>
            <div className={styles.splitGrid2}>
              <div>
                <label className={styles.fieldLabel}>New On-Hand Quantity</label>
                <input className={styles.input} type="number" min="0" value={newQty} onChange={(e) => setNewQty(Math.max(0, Number(e.target.value || 0)))} required />
              </div>
              <div>
                <label className={styles.fieldLabel}>Low-Stock Threshold</label>
                <input className={styles.input} type="number" min="0" max="100" value={newThreshold} onChange={(e) => setNewThreshold(Math.max(0, Number(e.target.value || 0)))} />
              </div>
            </div>
            <div>
              <label className={styles.fieldLabel}>Adjustment Reason (Audited)</label>
              <select className={styles.select} value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="Restock shipment">Restock shipment received</option>
                <option value="Cycle count correction">Physical cycle count correction</option>
                <option value="Damaged / Defective">Damaged / defective removal</option>
                <option value="Customer return restock">Customer return restock</option>
                <option value="Showroom / Shoot allocation">Lookbook shoot allocation</option>
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
              <button type="button" onClick={() => setAdjusting(null)} className={`${styles.btn} ${styles.btnSecondary}`}>Cancel</button>
              <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>{saving ? 'Saving...' : 'Apply Adjustment'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
