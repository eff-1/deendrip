'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  RotateCcw,
  Plus,
  Download,
  UserCheck,
  UserX,
  Trash2,
  Edit3,
  X,
} from 'lucide-react';
import {
  fmtNaira,
  fmtDateTime,
  type AdminCustomerRow,
  type PromotionRow,
  type DeliveryZoneRow,
} from './AdminSharedTypes';
import styles from './admin-enterprise.module.css';

/* ============================================================================
   1. PAYMENTS, PAYSTACK VERIFICATION & REFUNDS
   ============================================================================ */
export interface PaymentsPayload {
  summary: {
    totalVerifiedKobo: number;
    todayVerifiedKobo: number;
    totalRefundedKobo: number;
    netRevenueKobo: number;
    pendingKobo: number;
    pendingCount: number;
    processingCount: number;
    failedCount: number;
    refundedCount: number;
    bankTransferCount: number;
    cardCount: number;
    otherChannelCount: number;
    paystackMode: string;
    hasPublicKey: boolean;
  };
  ledger: Array<{
    orderReference: string;
    customerName: string;
    customerEmail: string;
    paymentReference: string | null;
    providerTxId: string | null;
    amountKobo: number;
    paymentStatus: string;
    channel: string | null;
    gatewayResponse: string | null;
    paidAt: string | null;
    createdAt: string;
  }>;
  webhooks: Array<{
    id: string;
    eventType: string;
    reference: string | null;
    status: string;
    signatureValid: boolean;
    processedAt: string;
  }>;
  refunds: Array<{
    id: string;
    orderReference: string;
    paymentReference: string;
    paystackRefundId: string | null;
    amountKobo: number;
    reason: string;
    restockItems: boolean;
    status: string;
    initiatedByEmail: string;
    createdAt: string;
  }>;
}

export function PaymentsFinanceView({
  data,
  canRefund,
  onRefresh,
  onOpenRefund,
  onToast,
}: {
  data: PaymentsPayload | null;
  canRefund: boolean;
  onRefresh: () => Promise<void>;
  onOpenRefund: (orderRef: string, maxKobo: number) => void;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [subTab, setSubTab] = useState<'ledger' | 'webhooks' | 'refunds'>('ledger');
  const [verifyingRef, setVerifyingRef] = useState<string | null>(null);

  if (!data) {
    return <div className={styles.card}>Loading verified Paystack ledger...</div>;
  }

  const s = data.summary;
  const filteredLedger = data.ledger.filter((row) => {
    if (statusFilter !== 'all' && row.paymentStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        row.orderReference.toLowerCase().includes(q) ||
        row.customerName.toLowerCase().includes(q) ||
        (row.paymentReference || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleVerifyTx = async (orderReference: string, paymentReference?: string | null) => {
    setVerifyingRef(orderReference);
    try {
      const res = await fetch('/api/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderReference, paymentReference: paymentReference || undefined }),
      });
      const json = await res.json();
      onToast(json?.message || 'Verification completed.', !json.success && json.status !== 'processing');
      await onRefresh();
    } finally {
      setVerifyingRef(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Gross Verified Collections</span>
          <span className={styles.kpiValue}>{fmtNaira(s.totalVerifiedKobo)}</span>
          <span className={styles.kpiSub}>Today: {fmtNaira(s.todayVerifiedKobo)} · Net: {fmtNaira(s.netRevenueKobo)}</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Paystack Gateway Status</span>
          <span className={styles.kpiValue} style={{ textTransform: 'uppercase' }}>{s.paystackMode}</span>
          <span className={styles.kpiSub}>Cards: {s.cardCount} · Bank Transfers: {s.bankTransferCount}</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Pending / Verifying Transfers</span>
          <span className={styles.kpiValue} style={{ color: 'var(--ad-warn)' }}>{fmtNaira(s.pendingKobo)}</span>
          <span className={styles.kpiSub}>{s.pendingCount} unpaid · {s.processingCount} processing · {s.failedCount} failed</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Refunds Settled</span>
          <span className={styles.kpiValue} style={{ color: s.totalRefundedKobo > 0 ? 'var(--ad-danger)' : undefined }}>
            {fmtNaira(s.totalRefundedKobo)}
          </span>
          <span className={styles.kpiSub}>{s.refundedCount} Paystack refund record(s)</span>
        </div>
      </div>

      <div className={styles.pillBar}>
        <button type="button" onClick={() => setSubTab('ledger')} className={`${styles.pillBtn} ${subTab === 'ledger' ? styles.pillBtnActive : ''}`}>
          Transaction Ledger ({data.ledger.length})
        </button>
        <button type="button" onClick={() => setSubTab('webhooks')} className={`${styles.pillBtn} ${subTab === 'webhooks' ? styles.pillBtnActive : ''}`}>
          Paystack Webhooks ({data.webhooks.length})
        </button>
        <button type="button" onClick={() => setSubTab('refunds')} className={`${styles.pillBtn} ${subTab === 'refunds' ? styles.pillBtnActive : ''}`}>
          Refund History ({data.refunds.length})
        </button>
      </div>

      {subTab === 'ledger' && (
        <>
          <div className={styles.toolbar}>
            <div className={styles.pillBar}>
              {['all', 'paid', 'processing', 'pending', 'failed', 'refunded'].map((st) => (
                <button key={st} type="button" onClick={() => setStatusFilter(st)} className={`${styles.pillBtn} ${statusFilter === st ? styles.pillBtnActive : ''}`}>
                  {st.toUpperCase()}
                </button>
              ))}
            </div>
            <input className={styles.input} style={{ maxWidth: 320 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order # or Paystack reference..." />
          </div>

          <div className={styles.card} style={{ padding: 0, overflow: 'hidden' }}>
            <div className={styles.desktopTableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Paystack Ref</th>
                    <th>Customer</th>
                    <th>Channel</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLedger.map((tx) => (
                    <tr key={tx.orderReference} className={styles.tableRowHover}>
                      <td><strong>#{tx.orderReference}</strong></td>
                      <td style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: '0.76rem' }}>{tx.paymentReference || '—'}</td>
                      <td>
                        <div>{tx.customerName}</div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>{fmtDateTime(tx.paidAt || tx.createdAt)}</div>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>{tx.channel?.replace(/_/g, ' ') || '—'}</td>
                      <td><strong>{fmtNaira(tx.amountKobo)}</strong></td>
                      <td>
                        <span className={`${styles.badge} ${tx.paymentStatus === 'paid' ? styles.badgeSuccess : tx.paymentStatus === 'processing' ? styles.badgeWarn : styles.badgeDanger}`}>
                          {tx.paymentStatus}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {tx.paymentStatus !== 'paid' && tx.paymentStatus !== 'refunded' && (
                            <button
                              type="button"
                              disabled={verifyingRef === tx.orderReference}
                              onClick={() => handleVerifyTx(tx.orderReference, tx.paymentReference)}
                              className={`${styles.btn} ${styles.btnSky} ${styles.btnSm}`}
                            >
                              <ShieldCheck size={12} /> {verifyingRef === tx.orderReference ? 'Checking...' : 'Reconcile'}
                            </button>
                          )}
                          {canRefund && tx.paymentStatus === 'paid' && (
                            <button
                              type="button"
                              onClick={() => onOpenRefund(tx.orderReference, tx.amountKobo)}
                              className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
                            >
                              <RotateCcw size={12} /> Refund
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={styles.mobileCards} style={{ padding: 12 }}>
              {filteredLedger.map((tx) => (
                <div key={tx.orderReference} className={styles.mobileCard}>
                  <div className={styles.mobileCardTop}>
                    <div>
                      <strong>#{tx.orderReference}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--ad-text-muted)' }}>{tx.paymentReference || 'No reference'}</div>
                    </div>
                    <strong>{fmtNaira(tx.amountKobo)}</strong>
                  </div>
                  <div className={styles.mobileCardMeta}>
                    <span className={`${styles.badge} ${tx.paymentStatus === 'paid' ? styles.badgeSuccess : styles.badgeWarn}`}>{tx.paymentStatus}</span>
                    {tx.paymentStatus !== 'paid' && tx.paymentStatus !== 'refunded' && (
                      <button type="button" onClick={() => handleVerifyTx(tx.orderReference, tx.paymentReference)} className={`${styles.btn} ${styles.btnSky} ${styles.btnSm}`}>
                        Verify Paystack
                      </button>
                    )}
                    {canRefund && tx.paymentStatus === 'paid' && (
                      <button type="button" onClick={() => onOpenRefund(tx.orderReference, tx.amountKobo)} className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}>
                        Refund
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {subTab === 'webhooks' && (
        <div className={styles.card}>
          <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>Verified Webhook Event History</h3>
          {data.webhooks.length === 0 ? (
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.84rem' }}>No webhook events recorded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.webhooks.map((w) => (
                <div key={w.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, borderBottom: '1px solid var(--ad-border)', paddingBottom: 8, fontSize: '0.82rem' }}>
                  <div>
                    <strong>{w.eventType}</strong> · <span style={{ fontFamily: 'monospace' }}>{w.reference || w.id}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span className={`${styles.badge} ${w.signatureValid ? styles.badgeSuccess : styles.badgeDanger}`}>{w.status}</span>
                    <span style={{ fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>{fmtDateTime(w.processedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'refunds' && (
        <div className={styles.card}>
          <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>Paystack Refund Ledger</h3>
          {data.refunds.length === 0 ? (
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.84rem' }}>No refunds initiated.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.refunds.map((r) => (
                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, borderBottom: '1px solid var(--ad-border)', paddingBottom: 8, fontSize: '0.82rem' }}>
                  <div>
                    <strong>#{r.orderReference}</strong> · {fmtNaira(r.amountKobo)} · <span>{r.reason}</span>
                    <div style={{ fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>By {r.initiatedByEmail} · Paystack ID: {r.paystackRefundId || 'N/A'}</div>
                  </div>
                  <span className={`${styles.badge} ${r.status === 'processed' ? styles.badgeSuccess : styles.badgeDanger}`}>{r.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   2. CUSTOMER CRM (Directory + Detailed Profile Drawer + Export)
   ============================================================================ */
export function CustomersCrmView({
  customers,
  counts,
  canManage,
  canExport,
  onRefresh,
  onToast,
}: {
  customers: AdminCustomerRow[];
  counts: Record<string, number>;
  canManage: boolean;
  canExport: boolean;
  onRefresh: () => Promise<void>;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [segment, setSegment] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [profileDetail, setProfileDetail] = useState<{
    customer: {
      email: string;
      fullName: string;
      phone: string;
      streetAddress: string;
      city: string;
      state: string;
      isRegistered: boolean;
      isSuspended: boolean;
      tags: string[];
    };
    orders: Array<{ orderReference: string; totalKobo: number; paymentStatus: string; fulfillmentStatus: string; createdAt: string }>;
    notes: Array<{ id: string; note: string; actorName: string; createdAt: string }>;
  } | null>(null);
  const [noteText, setNoteText] = useState('');
  const [tagText, setTagText] = useState('');
  const [saving, setSaving] = useState(false);

  const openProfile = async (email: string) => {
    setSelectedEmail(email);
    const res = await fetch(`/api/admin/customers/${encodeURIComponent(email)}`, { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setProfileDetail(d);
      setTagText((d.customer.tags || []).join(', '));
    }
  };

  const filtered = customers.filter((c) => {
    if (segment !== 'all' && c.segment !== segment) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmail || !noteText.trim()) return;
    setSaving(true);
    try {
      await fetch(`/api/admin/customers/${encodeURIComponent(selectedEmail)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newNote: noteText.trim() }),
      });
      setNoteText('');
      onToast('Customer note recorded.');
      await openProfile(selectedEmail);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTags = async () => {
    if (!selectedEmail) return;
    await fetch(`/api/admin/customers/${encodeURIComponent(selectedEmail)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tags: tagText.split(',').map((t) => t.trim()).filter(Boolean),
      }),
    });
    onToast('Customer tags updated.');
    await Promise.all([openProfile(selectedEmail), onRefresh()]);
  };

  const handleToggleSuspend = async (suspend: boolean) => {
    if (!selectedEmail) return;
    const reason = window.prompt(
      suspend ? 'Reason for suspending this customer account:' : 'Reason for reactivating account:',
      suspend ? 'Fraud/policy review' : 'Account cleared'
    );
    if (!reason) return;
    await fetch(`/api/admin/customers/${encodeURIComponent(selectedEmail)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isSuspended: suspend, reason }),
    });
    onToast(suspend ? 'Customer account suspended.' : 'Customer account reactivated.');
    await Promise.all([openProfile(selectedEmail), onRefresh()]);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className={styles.toolbar}>
        <div className={styles.pillBar}>
          {[
            ['all', `All (${counts.all ?? customers.length})`],
            ['vip', `VIP (${counts.vip ?? 0})`],
            ['returning', `Returning (${counts.returning ?? 0})`],
            ['new', `Buyers`],
            ['registered_only', `Registered (${counts.registeredOnly ?? 0})`],
            ['suspended', `Suspended (${counts.suspended ?? 0})`],
          ].map(([id, lbl]) => (
            <button key={id} type="button" onClick={() => setSegment(id)} className={`${styles.pillBtn} ${segment === id ? styles.pillBtnActive : ''}`}>
              {lbl}
            </button>
          ))}
        </div>

        {canExport && (
          <a href="/api/admin/reports?type=customers" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} style={{ textDecoration: 'none' }}>
            <Download size={13} /> Export CRM CSV
          </a>
        )}
      </div>

      <input className={styles.input} style={{ maxWidth: 400 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer name, email, phone, or city..." />

      <div className={styles.card} style={{ padding: 0, overflow: 'hidden' }}>
        <div className={styles.desktopTableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Contact</th>
                <th>Orders</th>
                <th>Verified Spend</th>
                <th>Segment</th>
                <th>Last Order</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.email} className={styles.tableRowHover} style={{ cursor: 'pointer' }} onClick={() => openProfile(c.email)}>
                  <td>
                    <strong>{c.name}</strong>
                    <div style={{ fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>{c.city || '—'}{c.state ? `, ${c.state}` : ''}</div>
                  </td>
                  <td>
                    <div>{c.email}</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>{c.phone || 'No phone'}</div>
                  </td>
                  <td>{c.totalOrders}</td>
                  <td><strong>{fmtNaira(c.totalSpentKobo)}</strong></td>
                  <td>
                    <span className={`${styles.badge} ${c.status === 'suspended' ? styles.badgeDanger : c.segment === 'vip' ? styles.badgeSky : styles.badgeNeutral}`}>
                      {c.status === 'suspended' ? 'Suspended' : c.segment.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.76rem', color: 'var(--ad-text-muted)' }}>{c.lastOrderRef ? `#${c.lastOrderRef}` : 'No orders yet'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={styles.mobileCards} style={{ padding: 12 }}>
          {filtered.map((c) => (
            <div key={c.email} className={styles.mobileCard} onClick={() => openProfile(c.email)}>
              <div className={styles.mobileCardTop}>
                <div>
                  <strong>{c.name}</strong>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ad-text-muted)' }}>{c.email}</div>
                </div>
                <strong>{fmtNaira(c.totalSpentKobo)}</strong>
              </div>
              <div className={styles.mobileCardMeta}>
                <span>{c.totalOrders} orders · {c.city || 'N/A'}</span>
                <span className={`${styles.badge} ${styles.badgeSky}`}>{c.segment.replace(/_/g, ' ')}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Customer Profile Drawer */}
      {selectedEmail && profileDetail && (
        <div className={styles.drawerOverlay} onClick={(e) => { if (e.target === e.currentTarget) setSelectedEmail(null); }}>
          <div className={styles.drawerPanel}>
            <div className={styles.drawerHeader}>
              <div>
                <strong style={{ fontSize: '1.04rem', fontWeight: 900 }}>{profileDetail.customer.fullName}</strong>
                <div style={{ fontSize: '0.76rem', color: 'var(--ad-text-muted)' }}>{profileDetail.customer.email}</div>
              </div>
              <button type="button" onClick={() => setSelectedEmail(null)} className={styles.iconBtn}><X size={18} /></button>
            </div>
            <div className={styles.drawerBody}>
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <h4 className={styles.cardTitle}>Contact &amp; Account Status</h4>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleToggleSuspend(!profileDetail.customer.isSuspended)}
                      className={`${styles.btn} ${profileDetail.customer.isSuspended ? styles.btnSky : styles.btnDanger} ${styles.btnSm}`}
                    >
                      {profileDetail.customer.isSuspended ? <UserCheck size={13} /> : <UserX size={13} />}
                      <span>{profileDetail.customer.isSuspended ? 'Reactivate Account' : 'Suspend Account'}</span>
                    </button>
                  )}
                </div>
                <div style={{ fontSize: '0.84rem', lineHeight: 1.6 }}>
                  <div>Phone: <strong>{profileDetail.customer.phone || '—'}</strong></div>
                  <div>Address: {profileDetail.customer.streetAddress || '—'}, {profileDetail.customer.city} {profileDetail.customer.state}</div>
                  <div>Account Type: {profileDetail.customer.isRegistered ? 'Registered Account' : 'Guest Buyer'}</div>
                </div>
              </div>

              {canManage && (
                <div className={styles.card}>
                  <h4 className={styles.cardTitle} style={{ marginBottom: 8 }}>CRM Tags</h4>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className={styles.input} value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="vip, lagos, wholesale..." />
                    <button type="button" onClick={handleSaveTags} className={`${styles.btn} ${styles.btnSecondary}`}>Save Tags</button>
                  </div>
                </div>
              )}

              <div className={styles.card}>
                <h4 className={styles.cardTitle} style={{ marginBottom: 10 }}>Order History ({profileDetail.orders.length})</h4>
                {profileDetail.orders.length === 0 ? (
                  <p style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>No orders placed yet.</p>
                ) : (
                  profileDetail.orders.map((o) => (
                    <div key={o.orderReference} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--ad-border)', fontSize: '0.82rem' }}>
                      <span><strong>#{o.orderReference}</strong> · {fmtDateTime(o.createdAt)}</span>
                      <span><strong>{fmtNaira(o.totalKobo)}</strong> ({o.paymentStatus})</span>
                    </div>
                  ))
                )}
              </div>

              <div className={styles.card}>
                <h4 className={styles.cardTitle} style={{ marginBottom: 10 }}>CRM Notes</h4>
                {canManage && (
                  <form onSubmit={handleSaveNote} style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                    <input className={styles.input} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Record size preference or VIP note..." />
                    <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>Add</button>
                  </form>
                )}
                {profileDetail.notes.map((n) => (
                  <div key={n.id} style={{ background: 'var(--ad-surface-alt)', padding: 10, borderRadius: 8, fontSize: '0.8rem', marginBottom: 6 }}>
                    <div>{n.note}</div>
                    <div style={{ fontSize: '0.71rem', color: 'var(--ad-text-muted)', marginTop: 3 }}>{n.actorName} · {fmtDateTime(n.createdAt)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. PROMOTIONS, VOUCHERS & CAMPAIGNS
   ============================================================================ */
export function PromotionsCampaignsView({
  promotions,
  canManage,
  onRefresh,
  onToast,
}: {
  promotions: PromotionRow[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed' | 'free_shipping'>('percentage');
  const [discountValue, setDiscountValue] = useState('15');
  const [minOrderNaira, setMinOrderNaira] = useState('0');
  const [maxDiscountNaira, setMaxDiscountNaira] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [perCustomerLimit, setPerCustomerLimit] = useState('1');
  const [lagosOnly, setLagosOnly] = useState(false);
  const [campaignTag, setCampaignTag] = useState('Drop Privilege');
  const [expiresAt, setExpiresAt] = useState('');
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const valueNum =
        discountType === 'fixed'
          ? Math.round(Number(discountValue) * 100)
          : discountType === 'percentage'
          ? Math.round(Number(discountValue))
          : 0;
      const res = await fetch('/api/admin/promotions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          title: title.trim(),
          description: description.trim(),
          discountType,
          discountValue: valueNum,
          minOrderKobo: Math.round(Number(minOrderNaira || 0) * 100),
          maxDiscountKobo: maxDiscountNaira ? Math.round(Number(maxDiscountNaira) * 100) : null,
          usageLimit: usageLimit ? Number(usageLimit) : null,
          perCustomerLimit: perCustomerLimit ? Number(perCustomerLimit) : null,
          lagosOnly,
          campaignTag,
          expiresAt: expiresAt || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onToast(json?.error || 'Failed to create promo.', true);
        return;
      }
      onToast(`Promo code ${code.toUpperCase()} is now live!`);
      setModalOpen(false);
      setCode('');
      setTitle('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (p: PromotionRow) => {
    const res = await fetch('/api/admin/promotions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, isActive: !p.isActive }),
    });
    if (res.ok) {
      onToast(`${p.code} ${!p.isActive ? 'activated' : 'paused'}.`);
      await onRefresh();
    }
  };

  const handleDelete = async (p: PromotionRow) => {
    if (!window.confirm(`Delete promo code ${p.code}?`)) return;
    const res = await fetch(`/api/admin/promotions?id=${encodeURIComponent(p.id)}`, { method: 'DELETE' });
    if (res.ok) {
      onToast(`Deleted ${p.code}.`);
      await onRefresh();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className={styles.toolbar}>
        <div>
          <h3 className={styles.cardTitle}>Live Promo Codes &amp; Campaigns</h3>
          <p className={styles.cardSub}>Validated authoritatively on checkout server &amp; shown on `/vouchers`</p>
        </div>
        {canManage && (
          <button type="button" onClick={() => setModalOpen(true)} className={`${styles.btn} ${styles.btnPrimary}`}>
            <Plus size={15} /> Create Promo Code
          </button>
        )}
      </div>

      <div className={styles.splitGrid2}>
        {promotions.map((p) => (
          <div key={p.id} className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontFamily: 'var(--font-geist-mono), monospace', fontSize: '1.05rem', color: 'var(--ad-sky)' }}>{p.code}</strong>
                  <span className={`${styles.badge} ${p.isActive ? styles.badgeSuccess : styles.badgeNeutral}`}>{p.isActive ? 'Active' : 'Paused'}</span>
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginTop: 2 }}>{p.title}</div>
              </div>
              {canManage && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => handleToggle(p)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                    {p.isActive ? 'Pause' : 'Activate'}
                  </button>
                  <button type="button" onClick={() => handleDelete(p)} className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}>
                    <Trash2 size={12} />
                  </button>
                </div>
              )}
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--ad-text-muted)', margin: '0 0 10px 0' }}>{p.description}</p>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: '0.78rem' }}>
              <span>
                Value:{' '}
                <strong>
                  {p.discountType === 'percentage' ? `${p.discountValue}%` : p.discountType === 'fixed' ? fmtNaira(p.discountValue) : 'Free Lagos Shipping'}
                </strong>
              </span>
              <span>Min Spend: <strong>{p.minOrderKobo > 0 ? fmtNaira(p.minOrderKobo) : 'None'}</strong></span>
              <span>Redemptions: <strong>{p.usedCount}{p.usageLimit ? ` / ${p.usageLimit}` : ''}</strong></span>
              <span>Revenue: <strong>{fmtNaira(p.revenueGeneratedKobo)}</strong></span>
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div className={styles.modalCenterOverlay} onClick={(e) => { if (e.target === e.currentTarget) setModalOpen(false); }}>
          <form onSubmit={handleCreate} className={styles.modalBox} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className={styles.cardTitle}>Create Promotional Code</h3>
            <div className={styles.splitGrid2}>
              <div>
                <label className={styles.fieldLabel}>Code *</label>
                <input className={styles.input} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="JUMMAH15" required />
              </div>
              <div>
                <label className={styles.fieldLabel}>Campaign Tag</label>
                <input className={styles.input} value={campaignTag} onChange={(e) => setCampaignTag(e.target.value)} />
              </div>
            </div>
            <div>
              <label className={styles.fieldLabel}>Title *</label>
              <input className={styles.input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="15% Weekend Capsule Drop" required />
            </div>
            <div className={styles.splitGrid2}>
              <div>
                <label className={styles.fieldLabel}>Discount Type</label>
                <select className={styles.select} value={discountType} onChange={(e) => setDiscountType(e.target.value as typeof discountType)}>
                  <option value="percentage">Percentage Off (%)</option>
                  <option value="fixed">Fixed Amount Off (₦)</option>
                  <option value="free_shipping">Free Lagos Delivery</option>
                </select>
              </div>
              {discountType !== 'free_shipping' && (
                <div>
                  <label className={styles.fieldLabel}>{discountType === 'percentage' ? 'Percent (1-90)' : 'Amount (₦)'}</label>
                  <input className={styles.input} type="number" min="1" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} required />
                </div>
              )}
            </div>
            <div className={styles.splitGrid2}>
              <div>
                <label className={styles.fieldLabel}>Minimum Spend (₦)</label>
                <input className={styles.input} type="number" min="0" value={minOrderNaira} onChange={(e) => setMinOrderNaira(e.target.value)} />
              </div>
              <div>
                <label className={styles.fieldLabel}>Max Discount Cap (₦)</label>
                <input className={styles.input} type="number" min="0" value={maxDiscountNaira} onChange={(e) => setMaxDiscountNaira(e.target.value)} placeholder="Optional" />
              </div>
            </div>
            <div className={styles.splitGrid2}>
              <div>
                <label className={styles.fieldLabel}>Total Usage Limit</label>
                <input className={styles.input} type="number" min="1" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder="Unlimited" />
              </div>
              <div>
                <label className={styles.fieldLabel}>Per-Customer Limit</label>
                <input className={styles.input} type="number" min="1" value={perCustomerLimit} onChange={(e) => setPerCustomerLimit(e.target.value)} />
              </div>
            </div>
            <div>
              <label className={styles.fieldLabel}>Expiration Date (Optional)</label>
              <input className={styles.input} type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
              <input type="checkbox" checked={lagosOnly} onChange={(e) => setLagosOnly(e.target.checked)} />
              <span>Restrict to Lagos State deliveries</span>
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setModalOpen(false)} className={`${styles.btn} ${styles.btnSecondary}`}>Cancel</button>
              <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>{saving ? 'Creating...' : 'Create Code'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. SHIPPING & NIGERIAN DELIVERY ZONES
   ============================================================================ */
export function ShippingLogisticsView({
  zones,
  freeThresholdKobo,
  canManage,
  onRefresh,
  onToast,
}: {
  zones: DeliveryZoneRow[];
  freeThresholdKobo: number;
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [thresholdNaira, setThresholdNaira] = useState(String(Math.round(freeThresholdKobo / 100)));
  const [editingZone, setEditingZone] = useState<DeliveryZoneRow | null>(null);
  const [feeNaira, setFeeNaira] = useState('');
  const [windowText, setWindowText] = useState('');
  const [methodText, setMethodText] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSaveThreshold = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/delivery', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ freeShippingThresholdKobo: Math.round(Number(thresholdNaira || 0) * 100) }),
      });
      if (res.ok) {
        onToast('Free Lagos shipping threshold updated across Cart & Checkout.');
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingZone) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/delivery', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingZone.id,
          feeKobo: Math.round(Number(feeNaira || 0) * 100),
          estimatedWindow: windowText,
          deliveryMethod: methodText,
        }),
      });
      if (res.ok) {
        onToast(`Updated ${editingZone.zoneName}.`);
        setEditingZone(null);
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>Global Lagos Free Shipping Threshold</h3>
            <p className={styles.cardSub}>Controls Cart Drawer progress bar &amp; live Lagos checkout calculation</p>
          </div>
          {canManage && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="number"
                className={styles.input}
                style={{ width: 150 }}
                value={thresholdNaira}
                onChange={(e) => setThresholdNaira(e.target.value)}
              />
              <button type="button" onClick={handleSaveThreshold} disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>
                Save (₦)
              </button>
            </div>
          )}
        </div>
      </div>

      <div className={styles.splitGrid2}>
        {zones.map((z) => (
          <div key={z.id} className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h4 className={styles.cardTitle}>{z.zoneName}</h4>
                <p className={styles.cardSub}>{z.stateMatch}</p>
              </div>
              <strong style={{ fontSize: '1.05rem', color: 'var(--ad-sky)' }}>{fmtNaira(z.feeKobo)}</strong>
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--ad-text-muted)', marginBottom: 10 }}>
              Window: {z.estimatedWindow || '2–4 Business Days'} · Method: {z.deliveryMethod || 'Tracked Courier'}
            </div>
            {canManage && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    setEditingZone(z);
                    setFeeNaira(String(Math.round(z.feeKobo / 100)));
                    setWindowText(z.estimatedWindow || '2–4 Business Days');
                    setMethodText(z.deliveryMethod || 'Tracked Courier');
                  }}
                  className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                >
                  <Edit3 size={12} /> Edit Rate &amp; Window
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {editingZone && (
        <div className={styles.modalCenterOverlay} onClick={(e) => { if (e.target === e.currentTarget) setEditingZone(null); }}>
          <form onSubmit={handleSaveZone} className={styles.modalBox} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className={styles.cardTitle}>Edit Zone: {editingZone.zoneName}</h3>
            <div>
              <label className={styles.fieldLabel}>Base Shipping Fee (₦)</label>
              <input className={styles.input} type="number" min="0" value={feeNaira} onChange={(e) => setFeeNaira(e.target.value)} required />
            </div>
            <div>
              <label className={styles.fieldLabel}>Estimated Delivery Window</label>
              <input className={styles.input} value={windowText} onChange={(e) => setWindowText(e.target.value)} />
            </div>
            <div>
              <label className={styles.fieldLabel}>Delivery Method</label>
              <input className={styles.input} value={methodText} onChange={(e) => setMethodText(e.target.value)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setEditingZone(null)} className={`${styles.btn} ${styles.btnSecondary}`}>Cancel</button>
              <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>Save Zone</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
