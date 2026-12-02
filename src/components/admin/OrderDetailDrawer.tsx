'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Printer,
  Copy,
  Check,
  Send,
  ShieldCheck,
  RotateCcw,
  MapPin,
  FileText,
  Clock,
  Mail,
} from 'lucide-react';
import type { FulfillmentStatus, Order } from '@/lib/types';
import { fmtNaira, fmtDateTime } from './AdminSharedTypes';
import styles from './admin-enterprise.module.css';

interface OrderDetailDrawerProps {
  order: Order | null;
  canManageOrders: boolean;
  canRefund: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
  onOpenRefundModal?: (order: Order) => void;
}

interface OrderDetailPayload {
  order: Order;
  notes: Array<{ id: string; adminName: string; note: string; createdAt: string }>;
  timeline: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    actor: string;
    note: string;
    createdAt: string;
  }>;
  emails: Array<{
    id: string;
    recipient: string;
    subject: string;
    emailType: string;
    provider: string;
    status: string;
    createdAt: string;
  }>;
  transactions: Array<{
    id: string;
    providerReference: string;
    amountKobo: number;
    status: string;
    channel: string | null;
    gatewayResponse: string | null;
    paidAt: string | null;
  }>;
  refunds: Array<{
    id: string;
    amountKobo: number;
    reason: string;
    status: string;
    paystackRefundId: string | null;
    createdAt: string;
  }>;
}

export default function OrderDetailDrawer({
  order,
  canManageOrders,
  canRefund,
  onClose,
  onRefresh,
  onToast,
  onOpenRefundModal,
}: OrderDetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'dispatch' | 'timeline' | 'notes'>('overview');
  const [detail, setDetail] = useState<OrderDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Dispatch form
  const [nextStatus, setNextStatus] = useState<FulfillmentStatus>('pending');
  const [carrier, setCarrier] = useState('');
  const [trackingRef, setTrackingRef] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [sendCustomerEmail, setSendCustomerEmail] = useState(true);
  const [savingStatus, setSavingStatus] = useState(false);

  // Internal Note
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Delivery address correction
  const [editingDelivery, setEditingDelivery] = useState(false);
  const [editAddr, setEditAddr] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editState, setEditState] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editReason, setEditReason] = useState('');
  const [savingDelivery, setSavingDelivery] = useState(false);

  // Utility states
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [verifyingPay, setVerifyingPay] = useState(false);
  const [resendingType, setResendingType] = useState<string | null>(null);
  const [printMode, setPrintMode] = useState<'none' | 'invoice' | 'packing_slip'>('none');

  const loadDetail = async (ref: string) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(ref)}`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as OrderDetailPayload;
        setDetail(data);
        setNextStatus(data.order.fulfillmentStatus);
        setTrackingRef(data.order.trackingReference || '');
        setEditAddr(data.order.deliveryAddress);
        setEditCity(data.order.deliveryCity);
        setEditState(data.order.deliveryState);
        setEditPhone(data.order.customerPhone);
      }
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (order?.orderReference) {
      setActiveTab('overview');
      setEditingDelivery(false);
      setStatusNote('');
      setNoteInput('');
      setPrintMode('none');
      void loadDetail(order.orderReference);
    } else {
      setDetail(null);
    }
  }, [order?.orderReference]);

  if (!order) return null;

  const liveOrder = detail?.order || order;
  const cleanPhone = (liveOrder.customerPhone || '').replace(/[^0-9]/g, '');
  const waNumber = cleanPhone.startsWith('0') ? `234${cleanPhone.slice(1)}` : cleanPhone;

  const handleCopySummary = () => {
    const itemsText = (liveOrder.items || [])
      .map((i) => `- ${i.productNameSnapshot} (${i.variantNameSnapshot}) x${i.quantity}`)
      .join('\n');
    const summary = `DEEN DRIP ORDER #${liveOrder.orderReference}
Customer: ${liveOrder.customerName} (${liveOrder.customerPhone})
Email: ${liveOrder.customerEmail}
Address: ${liveOrder.deliveryAddress}, ${liveOrder.deliveryCity}, ${liveOrder.deliveryState}
Payment: ${liveOrder.paymentStatus.toUpperCase()} (${fmtNaira(liveOrder.totalKobo)})
Fulfillment: ${liveOrder.fulfillmentStatus.toUpperCase()}
Items:
${itemsText}`;
    navigator.clipboard?.writeText(summary);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 1800);
  };

  const handlePrint = (mode: 'invoice' | 'packing_slip') => {
    setPrintMode(mode);
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const handleSaveFulfillment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStatus(true);
    try {
      const res = await fetch('/api/admin/orders/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReference: liveOrder.orderReference,
          fulfillmentStatus: nextStatus,
          carrier: carrier || undefined,
          trackingReference: trackingRef || undefined,
          note: statusNote || undefined,
          sendEmail: sendCustomerEmail,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onToast(json?.error || 'Could not update fulfillment status.', true);
        return;
      }
      onToast(
        json.emailSent
          ? `Order updated to ${nextStatus} & customer notified.`
          : `Order updated to ${nextStatus}.`
      );
      setStatusNote('');
      await Promise.all([loadDetail(liveOrder.orderReference), onRefresh()]);
    } finally {
      setSavingStatus(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setSavingNote(true);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(liveOrder.orderReference)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add_note', note: noteInput.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        onToast(json?.error || 'Failed to save internal note.', true);
        return;
      }
      setNoteInput('');
      onToast('Internal note saved.');
      await loadDetail(liveOrder.orderReference);
    } finally {
      setSavingNote(false);
    }
  };

  const handleSaveDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDelivery(true);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(liveOrder.orderReference)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_delivery',
          deliveryAddress: editAddr,
          deliveryCity: editCity,
          deliveryState: editState,
          customerPhone: editPhone,
          reason: editReason || 'Customer requested update',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onToast(json?.error || 'Failed to update delivery address.', true);
        return;
      }
      setEditingDelivery(false);
      setEditReason('');
      onToast('Delivery details updated & audited.');
      await Promise.all([loadDetail(liveOrder.orderReference), onRefresh()]);
    } finally {
      setSavingDelivery(false);
    }
  };

  const handleVerifyPaystack = async () => {
    setVerifyingPay(true);
    try {
      const res = await fetch('/api/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReference: liveOrder.orderReference,
          paymentReference: liveOrder.paymentReference || undefined,
        }),
      });
      const json = await res.json();
      onToast(json?.message || 'Verification checked.', !json.success && json.status !== 'processing');
      await Promise.all([loadDetail(liveOrder.orderReference), onRefresh()]);
    } finally {
      setVerifyingPay(false);
    }
  };

  const handleResendEmail = async (type: 'confirmation' | 'shipped' | 'delivered') => {
    setResendingType(type);
    try {
      const res = await fetch('/api/admin/orders/resend-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderReference: liveOrder.orderReference, type }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onToast(json?.error || 'Could not send email.', true);
      } else {
        onToast(`Sent ${type} email to ${json.recipient}.`);
        await loadDetail(liveOrder.orderReference);
      }
    } finally {
      setResendingType(null);
    }
  };

  const handleCancelUnpaid = async () => {
    const reason = window.prompt('Enter reason for cancelling this unpaid order:', 'Customer abandoned / cancelled');
    if (!reason) return;
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(liveOrder.orderReference)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel_order', reason }),
    });
    const json = await res.json();
    if (!res.ok) {
      onToast(json?.error || 'Could not cancel order.', true);
      return;
    }
    onToast('Order cancelled & reserved stock restored.');
    await Promise.all([loadDetail(liveOrder.orderReference), onRefresh()]);
  };

  return (
    <div
      className={styles.drawerOverlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.drawerPanel}>
        <div className={`${styles.drawerHeader} ${styles.noPrint}`}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: '1.05rem', fontWeight: 900 }}>
                #{liveOrder.orderReference}
              </strong>
              <span
                className={`${styles.badge} ${
                  liveOrder.paymentStatus === 'paid'
                    ? styles.badgeSuccess
                    : liveOrder.paymentStatus === 'failed' || liveOrder.paymentStatus === 'refunded'
                    ? styles.badgeDanger
                    : styles.badgeWarn
                }`}
              >
                {liveOrder.paymentStatus}
              </span>
              <span className={`${styles.badge} ${styles.badgeSky}`}>
                {liveOrder.fulfillmentStatus.replace(/_/g, ' ')}
              </span>
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--ad-text-muted)', marginTop: 2 }}>
              Placed {fmtDateTime(liveOrder.createdAt)}
              {liveOrder.paidAt ? ` · Paid ${fmtDateTime(liveOrder.paidAt)}` : ''}
            </div>
          </div>

          <button type="button" onClick={onClose} className={styles.iconBtn} aria-label="Close drawer">
            <X size={18} />
          </button>
        </div>

        {/* Drawer Tabs */}
        <div
          className={styles.noPrint}
          style={{
            display: 'flex',
            gap: 6,
            padding: '10px 18px',
            borderBottom: '1px solid var(--ad-border)',
            overflowX: 'auto',
          }}
        >
          {(
            [
              ['overview', 'Overview & Items'],
              ['dispatch', 'Fulfillment & Tracking'],
              ['timeline', `Timeline (${detail?.timeline?.length || 0})`],
              ['notes', `Notes & Emails`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`${styles.pillBtn} ${activeTab === id ? styles.pillBtnActive : ''}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={styles.drawerBody}>
          {/* Printable Invoice / Packing Slip Area (Visible on Print) */}
          {printMode !== 'none' && (
            <div
              style={{
                border: '1px solid var(--ad-border-strong)',
                borderRadius: 12,
                padding: 18,
                background: '#ffffff',
                color: '#0a0a0c',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
                <div>
                  <strong style={{ fontSize: '1.1rem', letterSpacing: '0.08em' }}>DEEN DRIP</strong>
                  <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                    {printMode === 'invoice' ? 'OFFICIAL TAX INVOICE & RECEIPT' : 'WAREHOUSE PACKING SLIP'}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: '0.78rem' }}>
                  <strong>#{liveOrder.orderReference}</strong>
                  <div>{fmtDateTime(liveOrder.createdAt)}</div>
                </div>
              </div>
              <div style={{ fontSize: '0.82rem', marginBottom: 12, lineHeight: 1.5 }}>
                <strong>Recipient:</strong> {liveOrder.customerName} ({liveOrder.customerPhone})
                <br />
                {liveOrder.deliveryAddress}, {liveOrder.deliveryCity}, {liveOrder.deliveryState}
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>
                    <th style={{ padding: '6px 0' }}>Item</th>
                    <th style={{ padding: '6px 0' }}>Variant</th>
                    <th style={{ padding: '6px 0', textAlign: 'center' }}>Qty</th>
                    {printMode === 'invoice' && (
                      <th style={{ padding: '6px 0', textAlign: 'right' }}>Subtotal</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(liveOrder.items || []).map((it) => (
                    <tr key={it.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '6px 0' }}>{it.productNameSnapshot}</td>
                      <td style={{ padding: '6px 0' }}>{it.variantNameSnapshot}</td>
                      <td style={{ padding: '6px 0', textAlign: 'center' }}>{it.quantity}</td>
                      {printMode === 'invoice' && (
                        <td style={{ padding: '6px 0', textAlign: 'right' }}>{fmtNaira(it.subtotalKobo)}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {printMode === 'invoice' && (
                <div style={{ textAlign: 'right', marginTop: 10, fontSize: '0.84rem' }}>
                  <div>Subtotal: {fmtNaira(liveOrder.subtotalKobo)}</div>
                  {(liveOrder.discountKobo || 0) > 0 && (
                    <div>Discount ({liveOrder.discountCode}): −{fmtNaira(liveOrder.discountKobo)}</div>
                  )}
                  <div>Delivery: {fmtNaira(liveOrder.deliveryFeeKobo)}</div>
                  <strong style={{ fontSize: '0.96rem' }}>Total Paid: {fmtNaira(liveOrder.totalKobo)}</strong>
                </div>
              )}
            </div>
          )}

          {activeTab === 'overview' && (
            <>
              {/* Quick Actions Bar */}
              <div className={styles.noPrint} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button type="button" onClick={handleCopySummary} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                  {copiedSummary ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedSummary ? 'Copied' : 'Copy Order Info'}</span>
                </button>
                <button type="button" onClick={() => handlePrint('invoice')} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                  <FileText size={14} />
                  <span>Print Invoice</span>
                </button>
                <button type="button" onClick={() => handlePrint('packing_slip')} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                  <Printer size={14} />
                  <span>Packing Slip</span>
                </button>
                {waNumber && (
                  <a
                    href={`https://wa.me/${waNumber}?text=${encodeURIComponent(`Salam ${liveOrder.customerName}, regarding your Deen Drip order #${liveOrder.orderReference}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                    style={{ textDecoration: 'none' }}
                  >
                    WhatsApp Customer
                  </a>
                )}
              </div>

              {/* Customer & Delivery Card */}
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <h4 className={styles.cardTitle}>Customer &amp; Delivery Destination</h4>
                  {canManageOrders &&
                    liveOrder.fulfillmentStatus !== 'delivered' &&
                    liveOrder.fulfillmentStatus !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => setEditingDelivery((v) => !v)}
                        className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                      >
                        <MapPin size={13} />
                        <span>{editingDelivery ? 'Cancel Edit' : 'Edit Address'}</span>
                      </button>
                    )}
                </div>

                {editingDelivery ? (
                  <form onSubmit={handleSaveDelivery} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div>
                      <label className={styles.fieldLabel}>Street Address</label>
                      <input className={styles.input} value={editAddr} onChange={(e) => setEditAddr(e.target.value)} required />
                    </div>
                    <div className={styles.splitGrid2}>
                      <div>
                        <label className={styles.fieldLabel}>City / LGA</label>
                        <input className={styles.input} value={editCity} onChange={(e) => setEditCity(e.target.value)} required />
                      </div>
                      <div>
                        <label className={styles.fieldLabel}>State</label>
                        <input className={styles.input} value={editState} onChange={(e) => setEditState(e.target.value)} required />
                      </div>
                    </div>
                    <div className={styles.splitGrid2}>
                      <div>
                        <label className={styles.fieldLabel}>Phone</label>
                        <input className={styles.input} value={editPhone} onChange={(e) => setEditPhone(e.target.value)} required />
                      </div>
                      <div>
                        <label className={styles.fieldLabel}>Reason for Audit Log</label>
                        <input
                          className={styles.input}
                          value={editReason}
                          onChange={(e) => setEditReason(e.target.value)}
                          placeholder="Customer requested relocation"
                          required
                        />
                      </div>
                    </div>
                    <button type="submit" disabled={savingDelivery} className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}>
                      {savingDelivery ? 'Saving...' : 'Save Delivery Update'}
                    </button>
                  </form>
                ) : (
                  <div style={{ fontSize: '0.84rem', lineHeight: 1.6 }}>
                    <div>
                      <strong>{liveOrder.customerName}</strong> · {liveOrder.customerEmail}
                    </div>
                    <div>{liveOrder.customerPhone}</div>
                    <div style={{ color: 'var(--ad-text-muted)', marginTop: 4 }}>
                      {liveOrder.deliveryAddress}, {liveOrder.deliveryCity}, {liveOrder.deliveryState}
                      {liveOrder.deliveryLandmark ? ` (Landmark: ${liveOrder.deliveryLandmark})` : ''}
                    </div>
                  </div>
                )}
              </div>

              {/* Line Items & Totals */}
              <div className={styles.card}>
                <h4 className={styles.cardTitle} style={{ marginBottom: 12 }}>
                  Ordered Garments ({liveOrder.items?.length || 0})
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {(liveOrder.items || []).map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        paddingBottom: 10,
                        borderBottom: '1px solid var(--ad-border)',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{item.productNameSnapshot}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--ad-text-muted)' }}>
                          {item.variantNameSnapshot} · Qty: {item.quantity} × {fmtNaira(item.unitPriceKoboSnapshot)}
                        </div>
                      </div>
                      <strong style={{ fontSize: '0.88rem' }}>{fmtNaira(item.subtotalKobo)}</strong>
                    </div>
                  ))}
                </div>

                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.84rem', textAlign: 'right' }}>
                  <div>Subtotal: {fmtNaira(liveOrder.subtotalKobo)}</div>
                  {(liveOrder.discountKobo || 0) > 0 && (
                    <div style={{ color: 'var(--ad-sky)' }}>
                      Discount ({liveOrder.discountCode}): −{fmtNaira(liveOrder.discountKobo)}
                    </div>
                  )}
                  <div>Shipping: {liveOrder.deliveryFeeKobo === 0 ? 'FREE' : fmtNaira(liveOrder.deliveryFeeKobo)}</div>
                  <div style={{ fontSize: '1.02rem', fontWeight: 900, marginTop: 4 }}>
                    Total: {fmtNaira(liveOrder.totalKobo)}
                  </div>
                </div>
              </div>

              {/* Payment Verification & Refund Guard */}
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <div>
                    <h4 className={styles.cardTitle}>Payment Verification &amp; Controls</h4>
                    <p className={styles.cardSub}>
                      Ref: {liveOrder.paymentReference || 'Not initialized yet'} · Channel:{' '}
                      {liveOrder.paymentChannel || 'Paystack'}
                    </p>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {liveOrder.paymentStatus !== 'paid' && liveOrder.paymentStatus !== 'refunded' && (
                    <button
                      type="button"
                      onClick={handleVerifyPaystack}
                      disabled={verifyingPay}
                      className={`${styles.btn} ${styles.btnSky} ${styles.btnSm}`}
                    >
                      <ShieldCheck size={14} />
                      <span>{verifyingPay ? 'Checking Paystack...' : 'Verify with Paystack'}</span>
                    </button>
                  )}
                  {canManageOrders && ['pending', 'failed'].includes(liveOrder.paymentStatus) && (
                    <button type="button" onClick={handleCancelUnpaid} className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}>
                      Cancel Unpaid Order &amp; Restock
                    </button>
                  )}
                  {canRefund && liveOrder.paymentStatus === 'paid' && onOpenRefundModal && (
                    <button
                      type="button"
                      onClick={() => onOpenRefundModal(liveOrder)}
                      className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
                    >
                      <RotateCcw size={14} />
                      <span>Initiate Paystack Refund</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {activeTab === 'dispatch' && (
            <div className={styles.card}>
              <h4 className={styles.cardTitle} style={{ marginBottom: 4 }}>
                Update Fulfillment Stage
              </h4>
              <p className={styles.cardSub} style={{ marginBottom: 14 }}>
                Enforces Deen Drip order workflow — unpaid orders cannot be dispatched until Paystack settles.
              </p>

              <form onSubmit={handleSaveFulfillment} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label className={styles.fieldLabel}>Fulfillment Stage</label>
                  <select
                    className={styles.select}
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as FulfillmentStatus)}
                    disabled={!canManageOrders}
                  >
                    <option value="pending">1. Order Placed (Awaiting Packing)</option>
                    <option value="processing">2. Quality Check &amp; Packed</option>
                    <option value="shipped">3. Dispatched / Shipped</option>
                    <option value="out_for_delivery">4. Out for Delivery</option>
                    <option value="delivered">5. Delivered</option>
                    <option value="cancelled">6. Cancelled</option>
                  </select>
                </div>

                <div className={styles.splitGrid2}>
                  <div>
                    <label className={styles.fieldLabel}>Courier / Logistics Partner</label>
                    <input
                      className={styles.input}
                      value={carrier}
                      onChange={(e) => setCarrier(e.target.value)}
                      placeholder="e.g. GIGL, DHL, Lagos Dispatch"
                    />
                  </div>
                  <div>
                    <label className={styles.fieldLabel}>Waybill / Tracking Number</label>
                    <input
                      className={styles.input}
                      value={trackingRef}
                      onChange={(e) => setTrackingRef(e.target.value)}
                      placeholder="TRK-9403827"
                    />
                  </div>
                </div>

                <div>
                  <label className={styles.fieldLabel}>Reason / Dispatch Note</label>
                  <input
                    className={styles.input}
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="Handed over to rider / sealed at Lagos studio hub"
                  />
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={sendCustomerEmail}
                    onChange={(e) => setSendCustomerEmail(e.target.checked)}
                  />
                  <span>Automatically email customer on Shipped / Delivered update</span>
                </label>

                {canManageOrders && (
                  <button type="submit" disabled={savingStatus} className={`${styles.btn} ${styles.btnPrimary}`}>
                    <Send size={15} />
                    <span>{savingStatus ? 'Updating...' : 'Save Fulfillment Update'}</span>
                  </button>
                )}
              </form>
            </div>
          )}

          {activeTab === 'timeline' && (
            <div className={styles.card}>
              <h4 className={styles.cardTitle} style={{ marginBottom: 12 }}>
                Chronological Order Audit Timeline
              </h4>
              {loadingDetail ? (
                <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.84rem' }}>Loading timeline...</p>
              ) : (detail?.timeline?.length || 0) === 0 ? (
                <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.84rem' }}>
                  No recorded status events yet. Placed {fmtDateTime(liveOrder.createdAt)}.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {detail!.timeline.map((evt) => (
                    <div
                      key={evt.id}
                      style={{
                        paddingLeft: 14,
                        borderLeft: '2px solid var(--ad-sky)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: '0.84rem' }}>
                        <strong>
                          {evt.fromStatus ? `${evt.fromStatus} → ${evt.toStatus}` : evt.toStatus}
                        </strong>
                        <span style={{ color: 'var(--ad-text-muted)', fontSize: '0.75rem' }}>
                          {fmtDateTime(evt.createdAt)}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--ad-text-muted)' }}>
                        <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        Actor: <strong>{evt.actor}</strong> {evt.note ? `· ${evt.note}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'notes' && (
            <>
              <div className={styles.card}>
                <h4 className={styles.cardTitle} style={{ marginBottom: 10 }}>
                  Internal Team Notes (Private — Never Customer-Visible)
                </h4>
                {canManageOrders && (
                  <form onSubmit={handleAddNote} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                    <input
                      className={styles.input}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Add packing note, VIP gift instruction, or courier follow-up..."
                    />
                    <button type="submit" disabled={savingNote} className={`${styles.btn} ${styles.btnPrimary}`}>
                      {savingNote ? '...' : 'Add'}
                    </button>
                  </form>
                )}
                {(detail?.notes?.length || 0) === 0 ? (
                  <p style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>No internal notes recorded.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {detail!.notes.map((n) => (
                      <div
                        key={n.id}
                        style={{
                          background: 'var(--ad-surface-alt)',
                          padding: '10px 12px',
                          borderRadius: 10,
                          fontSize: '0.82rem',
                        }}
                      >
                        <div>{n.note}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--ad-text-muted)', marginTop: 4 }}>
                          {n.adminName} · {fmtDateTime(n.createdAt)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <h4 className={styles.cardTitle}>Sent Customer Emails</h4>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(['confirmation', 'shipped', 'delivered'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        disabled={resendingType === t}
                        onClick={() => handleResendEmail(t)}
                        className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                      >
                        <Mail size={12} />
                        <span>{resendingType === t ? 'Sending...' : `Resend ${t}`}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {(detail?.emails?.length || 0) === 0 ? (
                  <p style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>
                    No transactional emails logged for this order yet.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {detail!.emails.map((em) => (
                      <div
                        key={em.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.8rem',
                          borderBottom: '1px solid var(--ad-border)',
                          paddingBottom: 6,
                        }}
                      >
                        <div>
                          <strong>{em.subject}</strong>
                          <div style={{ fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>
                            To: {em.recipient} · {em.emailType} ({em.provider})
                          </div>
                        </div>
                        <span className={`${styles.badge} ${em.status === 'sent' ? styles.badgeSuccess : styles.badgeWarn}`}>
                          {em.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
