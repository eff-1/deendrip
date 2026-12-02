'use client';

import React, { useState } from 'react';
import {
  Send,
  Download,
  UserPlus,
  Shield,
  Save,
  CheckCircle2,
  XCircle,
  MessageSquare,
  KeyRound,
  Eye,
} from 'lucide-react';
import { fmtDateTime } from './AdminSharedTypes';
import styles from './admin-enterprise.module.css';

/* ============================================================================
   1. STOREFRONT CMS & CONTENT CONTROL
   ============================================================================ */
export function CmsStorefrontView({
  settings,
  canManage,
  onSaveSettings,
}: {
  settings: Record<string, string>;
  canManage: boolean;
  onSaveSettings: (updates: Record<string, string>) => Promise<void>;
}) {
  const [form, setForm] = useState<Record<string, string>>({ ...settings });
  const [saving, setSaving] = useState(false);

  const updateField = (k: string, v: string) => setForm((prev) => ({ ...prev, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        announcement_bar_enabled: form.announcement_bar_enabled || 'true',
        announcement_bar: form.announcement_bar || '',
        announcement_link: form.announcement_link || '/vouchers',
        hero_headline_primary: form.hero_headline_primary || '',
        hero_headline_secondary: form.hero_headline_secondary || '',
        hero_mobile_line1: form.hero_mobile_line1 || '',
        hero_mobile_line2: form.hero_mobile_line2 || '',
        hero_subtitle: form.hero_subtitle || '',
        hero_primary_cta_label: form.hero_primary_cta_label || '',
        hero_primary_cta_href: form.hero_primary_cta_href || '/shop',
        hero_secondary_cta_label: form.hero_secondary_cta_label || '',
        hero_secondary_cta_href: form.hero_secondary_cta_href || '/collections',
        hero_specs_line: form.hero_specs_line || '',
        about_headline: form.about_headline || '',
        about_body: form.about_body || '',
        return_policy_summary: form.return_policy_summary || '',
        shipping_policy_summary: form.shipping_policy_summary || '',
        instagram_url: form.instagram_url || '',
        tiktok_url: form.tiktok_url || '',
        twitter_url: form.twitter_url || '',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>Live Hero &amp; Announcement Bar</h3>
            <p className={styles.cardSub}>All text is sanitized on the server (zero raw HTML/XSS risk) and updates `/` &amp; Navbar live</p>
          </div>
          <a href="/" target="_blank" rel="noreferrer" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} style={{ textDecoration: 'none' }}>
            <Eye size={13} /> Preview Live Store
          </a>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
            <input
              type="checkbox"
              checked={form.announcement_bar_enabled !== 'false'}
              onChange={(e) => updateField('announcement_bar_enabled', e.target.checked ? 'true' : 'false')}
            />
            <span>Show Top Storefront Announcement Bar</span>
          </label>

          <div className={styles.splitGrid2}>
            <div>
              <label className={styles.fieldLabel}>Announcement Bar Copy</label>
              <input className={styles.input} value={form.announcement_bar || ''} onChange={(e) => updateField('announcement_bar', e.target.value)} />
            </div>
            <div>
              <label className={styles.fieldLabel}>Announcement Link</label>
              <input className={styles.input} value={form.announcement_link || ''} onChange={(e) => updateField('announcement_link', e.target.value)} />
            </div>
          </div>

          <div className={styles.splitGrid2}>
            <div>
              <label className={styles.fieldLabel}>Desktop Hero Line 1</label>
              <input className={styles.input} value={form.hero_headline_primary || ''} onChange={(e) => updateField('hero_headline_primary', e.target.value)} />
            </div>
            <div>
              <label className={styles.fieldLabel}>Desktop Hero Line 2</label>
              <input className={styles.input} value={form.hero_headline_secondary || ''} onChange={(e) => updateField('hero_headline_secondary', e.target.value)} />
            </div>
          </div>

          <div className={styles.splitGrid2}>
            <div>
              <label className={styles.fieldLabel}>Mobile Hero Line 1</label>
              <input className={styles.input} value={form.hero_mobile_line1 || ''} onChange={(e) => updateField('hero_mobile_line1', e.target.value)} />
            </div>
            <div>
              <label className={styles.fieldLabel}>Mobile Hero Line 2</label>
              <input className={styles.input} value={form.hero_mobile_line2 || ''} onChange={(e) => updateField('hero_mobile_line2', e.target.value)} />
            </div>
          </div>

          <div>
            <label className={styles.fieldLabel}>Hero Supporting Subtitle</label>
            <input className={styles.input} value={form.hero_subtitle || ''} onChange={(e) => updateField('hero_subtitle', e.target.value)} />
          </div>

          <div className={styles.splitGrid2}>
            <div>
              <label className={styles.fieldLabel}>Primary CTA Label &amp; Link</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input className={styles.input} value={form.hero_primary_cta_label || ''} onChange={(e) => updateField('hero_primary_cta_label', e.target.value)} />
                <input className={styles.input} style={{ maxWidth: 130 }} value={form.hero_primary_cta_href || ''} onChange={(e) => updateField('hero_primary_cta_href', e.target.value)} />
              </div>
            </div>
            <div>
              <label className={styles.fieldLabel}>Secondary CTA Label &amp; Link</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input className={styles.input} value={form.hero_secondary_cta_label || ''} onChange={(e) => updateField('hero_secondary_cta_label', e.target.value)} />
                <input className={styles.input} style={{ maxWidth: 130 }} value={form.hero_secondary_cta_href || ''} onChange={(e) => updateField('hero_secondary_cta_href', e.target.value)} />
              </div>
            </div>
          </div>

          <div>
            <label className={styles.fieldLabel}>Specs Line Below CTAs</label>
            <input className={styles.input} value={form.hero_specs_line || ''} onChange={(e) => updateField('hero_specs_line', e.target.value)} />
          </div>
        </div>
      </div>

      <div className={styles.card}>
        <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>Social Links &amp; Policy Summaries</h3>
        <div className={styles.splitGrid2}>
          <div>
            <label className={styles.fieldLabel}>Instagram URL</label>
            <input className={styles.input} value={form.instagram_url || ''} onChange={(e) => updateField('instagram_url', e.target.value)} />
          </div>
          <div>
            <label className={styles.fieldLabel}>TikTok URL</label>
            <input className={styles.input} value={form.tiktok_url || ''} onChange={(e) => updateField('tiktok_url', e.target.value)} />
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <label className={styles.fieldLabel}>Return Policy Summary</label>
          <textarea className={styles.textarea} value={form.return_policy_summary || ''} onChange={(e) => updateField('return_policy_summary', e.target.value)} rows={2} />
        </div>
        {canManage && (
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>
              <Save size={14} /> {saving ? 'Publishing...' : 'Publish Storefront Content'}
            </button>
          </div>
        )}
      </div>
    </form>
  );
}

/* ============================================================================
   2. COMMUNICATIONS, EDITORIAL EMAILS & SUPPORT INQUIRIES
   ============================================================================ */
export function CommsAndInquiriesView({
  logs,
  inquiries,
  templates,
  onRefresh,
  onToast,
}: {
  logs: Array<{ id: string; recipient: string; subject: string; emailType: string; provider: string; status: string; createdAt: string }>;
  inquiries: Array<{ id: string; name: string; email: string; orderRef: string | null; message: string; status: string; adminReply: string | null; createdAt: string }>;
  templates: Array<{ id: string; name: string; category: string; description: string; sampleSubject: string }>;
  onRefresh: () => Promise<void>;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [subTab, setSubTab] = useState<'compose' | 'inquiries' | 'logs'>('compose');
  const [toEmail, setToEmail] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [templateType, setTemplateType] = useState('custom_admin');
  const [subject, setSubject] = useState('Update on your Deen Drip Order');
  const [bodyText, setBodyText] = useState('');
  const [voucherCode, setVoucherCode] = useState('DRIPVIP');
  const [sending, setSending] = useState(false);

  const [replyingTo, setReplyingTo] = useState<typeof inquiries[number] | null>(null);
  const [replyMsg, setReplyMsg] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const handleDispatchEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch('/api/admin/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toEmail,
          customerName: customerName || 'Deen Drip Member',
          templateType,
          subject,
          body: bodyText,
          voucherCode,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onToast(json?.error || 'Could not dispatch email.', true);
        return;
      }
      onToast(`Editorial "${templateType}" email sent to ${toEmail}.`);
      setBodyText('');
      await onRefresh();
    } finally {
      setSending(false);
    }
  };

  const handleSendInquiryReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyingTo || !replyMsg.trim()) return;
    setSendingReply(true);
    try {
      const res = await fetch('/api/admin/inquiries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: replyingTo.id, replyMessage: replyMsg.trim(), status: 'resolved' }),
      });
      if (!res.ok) {
        onToast('Failed to send reply.', true);
        return;
      }
      onToast(`Reply sent to ${replyingTo.email} & inquiry marked resolved.`);
      setReplyingTo(null);
      setReplyMsg('');
      await onRefresh();
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className={styles.pillBar}>
        <button type="button" onClick={() => setSubTab('compose')} className={`${styles.pillBtn} ${subTab === 'compose' ? styles.pillBtnActive : ''}`}>
          Editorial Email Studio
        </button>
        <button type="button" onClick={() => setSubTab('inquiries')} className={`${styles.pillBtn} ${subTab === 'inquiries' ? styles.pillBtnActive : ''}`}>
          Support Inquiries ({inquiries.filter((i) => i.status !== 'resolved').length} Open)
        </button>
        <button type="button" onClick={() => setSubTab('logs')} className={`${styles.pillBtn} ${subTab === 'logs' ? styles.pillBtnActive : ''}`}>
          Delivery Logs ({logs.length})
        </button>
      </div>

      {subTab === 'compose' && (
        <div className={styles.splitGrid}>
          <form onSubmit={handleDispatchEmail} className={styles.card} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className={styles.cardTitle}>Send Branded Deen Drip Email</h3>
            <div className={styles.splitGrid2}>
              <div>
                <label className={styles.fieldLabel}>Recipient Email *</label>
                <input className={styles.input} type="email" value={toEmail} onChange={(e) => setToEmail(e.target.value)} placeholder="customer@example.com" required />
              </div>
              <div>
                <label className={styles.fieldLabel}>Customer Name</label>
                <input className={styles.input} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Salam Name" />
              </div>
            </div>

            <div>
              <label className={styles.fieldLabel}>Editorial Template</label>
              <select className={styles.select} value={templateType} onChange={(e) => setTemplateType(e.target.value)}>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.category})</option>
                ))}
              </select>
            </div>

            {templateType === 'monthly_bonus' && (
              <div>
                <label className={styles.fieldLabel}>Copyable Promo Code</label>
                <input className={styles.input} value={voucherCode} onChange={(e) => setVoucherCode(e.target.value.toUpperCase())} />
              </div>
            )}

            {templateType === 'custom_admin' && (
              <>
                <div>
                  <label className={styles.fieldLabel}>Subject Line *</label>
                  <input className={styles.input} value={subject} onChange={(e) => setSubject(e.target.value)} required />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Message Body *</label>
                  <textarea className={styles.textarea} value={bodyText} onChange={(e) => setBodyText(e.target.value)} rows={5} placeholder="Write a concise message — wrapped automatically in the Deen Drip editorial shell with inline logo." required />
                </div>
              </>
            )}

            <button type="submit" disabled={sending} className={`${styles.btn} ${styles.btnPrimary}`}>
              <Send size={14} /> {sending ? 'Dispatching via Resend...' : 'Send Email Now'}
            </button>
          </form>

          <div className={styles.card}>
            <h4 className={styles.cardTitle} style={{ marginBottom: 10 }}>Available Editorial Templates</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {templates.map((t) => (
                <div
                  key={t.id}
                  onClick={() => setTemplateType(t.id)}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    border: `1px solid ${templateType === t.id ? 'var(--ad-sky)' : 'var(--ad-border)'}`,
                    cursor: 'pointer',
                  }}
                >
                  <strong style={{ fontSize: '0.84rem' }}>{t.name}</strong>
                  <div style={{ fontSize: '0.74rem', color: 'var(--ad-text-muted)', marginTop: 2 }}>{t.description}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'inquiries' && (
        <div className={styles.card}>
          <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>Customer Contact Inquiries</h3>
          {inquiries.length === 0 ? (
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.84rem' }}>No support inquiries submitted yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {inquiries.map((inq) => (
                <div key={inq.id} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--ad-border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <strong>{inq.name} ({inq.email}) {inq.orderRef ? `· #${inq.orderRef}` : ''}</strong>
                    <span className={`${styles.badge} ${inq.status === 'resolved' ? styles.badgeSuccess : styles.badgeWarn}`}>{inq.status}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.84rem' }}>{inq.message}</p>
                  {inq.adminReply && (
                    <div style={{ fontSize: '0.78rem', background: 'var(--ad-surface-alt)', padding: 8, borderRadius: 8 }}>
                      <strong>Replied:</strong> {inq.adminReply}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--ad-text-muted)' }}>{fmtDateTime(inq.createdAt)}</span>
                    <button type="button" onClick={() => { setReplyingTo(inq); setReplyMsg(''); }} className={`${styles.btn} ${styles.btnSky} ${styles.btnSm}`}>
                      <MessageSquare size={12} /> Reply by Email
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'logs' && (
        <div className={styles.card}>
          <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>Transactional &amp; Marketing Delivery Logs</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {logs.map((l) => (
              <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, borderBottom: '1px solid var(--ad-border)', paddingBottom: 7, fontSize: '0.8rem' }}>
                <div>
                  <strong>{l.subject}</strong>
                  <div style={{ fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>To: {l.recipient} · {l.emailType} ({l.provider})</div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span className={`${styles.badge} ${l.status === 'sent' ? styles.badgeSuccess : styles.badgeWarn}`}>{l.status}</span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--ad-text-muted)' }}>{fmtDateTime(l.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {replyingTo && (
        <div className={styles.modalCenterOverlay} onClick={(e) => { if (e.target === e.currentTarget) setReplyingTo(null); }}>
          <form onSubmit={handleSendInquiryReply} className={styles.modalBox} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className={styles.cardTitle}>Reply to {replyingTo.name}</h3>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--ad-text-muted)' }}>{replyingTo.message}</p>
            <textarea className={styles.textarea} rows={4} value={replyMsg} onChange={(e) => setReplyMsg(e.target.value)} placeholder="Type your response..." required />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setReplyingTo(null)} className={`${styles.btn} ${styles.btnSecondary}`}>Cancel</button>
              <button type="submit" disabled={sendingReply} className={`${styles.btn} ${styles.btnPrimary}`}>{sendingReply ? 'Sending...' : 'Send Reply & Resolve'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. REPORTS & CSV EXPORT CENTER
   ============================================================================ */
export function ReportsCenterView() {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState('all');

  const downloadUrl = (type: string) => {
    const qs = new URLSearchParams({ type, status });
    if (startDate) qs.set('start', startDate);
    if (endDate) qs.set('end', endDate);
    return `/api/admin/reports?${qs.toString()}`;
  };

  const reportCards = [
    { id: 'orders', title: 'Orders & Fulfillment Report', desc: 'Complete order items, totals, payment & tracking status.' },
    { id: 'payments', title: 'Paystack Financial Ledger', desc: 'Verified settlements, payment channels & paid timestamps.' },
    { id: 'refunds', title: 'Refunds & Reversals Report', desc: 'Every initiated Paystack refund, reason & restock status.' },
    { id: 'inventory', title: 'Product & Inventory Valuation', desc: 'SKU-level on-hand quantities and retail valuation.' },
    { id: 'customers', title: 'Customer Directory & Spend', desc: 'Aggregated verified spending & contact ledger.' },
    { id: 'promotions', title: 'Promo & Voucher Performance', desc: 'Redemption counts and promo-attributed revenue.' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className={styles.card}>
        <h3 className={styles.cardTitle} style={{ marginBottom: 10 }}>Export Filters</h3>
        <div className={styles.splitGrid2}>
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={{ flex: 1 }}>
              <label className={styles.fieldLabel}>Start Date</label>
              <input className={styles.input} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div style={{ flex: 1 }}>
              <label className={styles.fieldLabel}>End Date</label>
              <input className={styles.input} type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
          <div>
            <label className={styles.fieldLabel}>Status Filter (Orders/Payments)</label>
            <select className={styles.select} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="paid">Paid Only</option>
              <option value="delivered">Delivered Only</option>
              <option value="shipped">Shipped Only</option>
              <option value="cancelled">Cancelled Only</option>
            </select>
          </div>
        </div>
      </div>

      <div className={styles.splitGrid2}>
        {reportCards.map((r) => (
          <div key={r.id} className={styles.card} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <h4 className={styles.cardTitle}>{r.title}</h4>
              <p className={styles.cardSub}>{r.desc}</p>
            </div>
            <a href={downloadUrl(r.id)} className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`} style={{ textDecoration: 'none' }}>
              <Download size={13} /> CSV
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
   4. STAFF RBAC & IMMUTABLE AUDIT LOGS
   ============================================================================ */
export function StaffAndAuditView({
  mode,
  currentAdminId,
  staff,
  roles,
  auditLogs,
  onRefresh,
  onToast,
}: {
  mode: 'staff' | 'audit';
  currentAdminId?: string;
  staff: Array<{
    id: string;
    email: string;
    name: string;
    role: string;
    roleLabel: string;
    isActive: boolean;
    permissions: string[];
    lastLoginAt: string | null;
  }>;
  roles: Array<{ slug: string; label: string; description: string; permissions: string[] }>;
  auditLogs: Array<{
    id: string;
    adminEmail: string;
    actorRole: string | null;
    action: string;
    resourceType: string | null;
    resourceId: string | null;
    detail: string | null;
    reason: string | null;
    ipAddress: string | null;
    createdAt: string;
  }>;
  onRefresh: () => Promise<void>;
  onToast: (m: string, err?: boolean) => void;
}) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('order_manager');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');

  const [pwTarget, setPwTarget] = useState<{ id: string; name: string; email: string } | null>(null);
  const [nextPw, setNextPw] = useState('');
  const [confirmNextPw, setConfirmNextPw] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName, email: newEmail, role: newRole, password: newPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        onToast(json?.error || 'Could not add staff.', true);
        return;
      }
      onToast(`Created staff account for ${newEmail} (${newRole}).`);
      setInviteOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleStaffPatch = async (id: string, payload: Record<string, unknown>, successMsg: string) => {
    const res = await fetch('/api/admin/staff', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...payload }),
    });
    const json = await res.json();
    if (!res.ok) {
      onToast(json?.error || 'Staff action blocked.', true);
      return;
    }
    onToast(successMsg);
    await onRefresh();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwTarget) return;
    if (nextPw !== confirmNextPw) {
      onToast('Passwords do not match.', true);
      return;
    }
    setSavingPw(true);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: pwTarget.id, newPassword: nextPw }),
      });
      const json = await res.json();
      if (!res.ok) {
        onToast(json?.error || 'Could not update password.', true);
        return;
      }
      onToast(`Password updated & all prior sessions revoked for ${pwTarget.email}.`);
      setPwTarget(null);
      setNextPw('');
      setConfirmNextPw('');
      await onRefresh();
    } finally {
      setSavingPw(false);
    }
  };

  const handleDeleteStaff = async (s: { id: string; email: string; name: string }) => {
    if (!window.confirm(`Permanently remove ${s.name} (${s.email}) and revoke all their sessions?`)) return;
    const res = await fetch(`/api/admin/staff?id=${encodeURIComponent(s.id)}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) {
      onToast(json?.error || 'Could not remove account.', true);
      return;
    }
    onToast(`Removed ${s.email} permanently.`);
    await onRefresh();
  };

  if (mode === 'audit') {
    const filtered = auditLogs.filter((l) => {
      if (!auditSearch.trim()) return true;
      const q = auditSearch.trim().toLowerCase();
      return (
        l.adminEmail.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        (l.resourceId || '').toLowerCase().includes(q) ||
        (l.detail || '').toLowerCase().includes(q)
      );
    });

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <input
          className={styles.input}
          style={{ maxWidth: 420 }}
          value={auditSearch}
          onChange={(e) => setAuditSearch(e.target.value)}
          placeholder="Search audit action, staff email, order/product ID..."
        />
        <div className={styles.card}>
          <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>Immutable Security &amp; Operations Audit Trail</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {filtered.map((l) => (
              <div key={l.id} style={{ borderBottom: '1px solid var(--ad-border)', paddingBottom: 8, fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <span className={`${styles.badge} ${l.action.includes('FAIL') || l.action.includes('DELETE') || l.action.includes('REFUND') ? styles.badgeDanger : styles.badgeSky}`}>
                    {l.action}
                  </span>{' '}
                  <strong>{l.adminEmail}</strong> ({l.actorRole || 'staff'}) {l.resourceId ? `· ${l.resourceType}: ${l.resourceId}` : ''}
                  {l.detail && <div style={{ color: 'var(--ad-text-muted)', marginTop: 3 }}>{l.detail}</div>}
                </div>
                <div style={{ textAlign: 'right', fontSize: '0.73rem', color: 'var(--ad-text-muted)' }}>
                  <div>{fmtDateTime(l.createdAt)}</div>
                  {l.ipAddress && <div>IP: {l.ipAddress}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className={styles.toolbar}>
        <div>
          <h3 className={styles.cardTitle}>Staff Accounts &amp; Role-Based Access Control (RBAC)</h3>
          <p className={styles.cardSub}>Every permission is verified server-side on every API route</p>
        </div>
        <button type="button" onClick={() => setInviteOpen(true)} className={`${styles.btn} ${styles.btnPrimary}`}>
          <UserPlus size={14} /> Add Staff Member
        </button>
      </div>

      <div className={styles.splitGrid2}>
        {staff.map((s) => (
          <div key={s.id} className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <strong>{s.name}</strong>
                <div style={{ fontSize: '0.76rem', color: 'var(--ad-text-muted)' }}>{s.email}</div>
              </div>
              <span className={`${styles.badge} ${s.isActive ? styles.badgeSuccess : styles.badgeDanger}`}>
                {s.isActive ? s.roleLabel : 'Suspended'}
              </span>
            </div>

            <div style={{ marginBottom: 10 }}>
              <label className={styles.fieldLabel}>Assigned Role</label>
              <select
                className={styles.select}
                value={s.role}
                onChange={(e) => handleStaffPatch(s.id, { role: e.target.value }, `Updated ${s.name}'s role & revoked stale sessions.`)}
              >
                {roles.map((r) => (
                  <option key={r.slug} value={r.slug}>{r.label}</option>
                ))}
              </select>
            </div>

            <div style={{ fontSize: '0.74rem', color: 'var(--ad-text-muted)', marginBottom: 10 }}>
              <Shield size={12} style={{ verticalAlign: 'middle' }} /> {s.permissions.length} active permissions · Last login:{' '}
              {s.lastLoginAt ? fmtDateTime(s.lastLoginAt) : 'Never'}
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setPwTarget({ id: s.id, name: s.name, email: s.email });
                  setNextPw('');
                  setConfirmNextPw('');
                }}
                className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}
              >
                <KeyRound size={12} /> Change Password
              </button>
              <button
                type="button"
                onClick={() => handleStaffPatch(s.id, { action: 'revoke_sessions' }, `Revoked all active sessions for ${s.email}.`)}
                className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
              >
                Revoke Sessions
              </button>
              {s.id !== currentAdminId && (
                <>
                  <button
                    type="button"
                    onClick={() => handleStaffPatch(s.id, { isActive: !s.isActive }, `${s.name} ${s.isActive ? 'suspended' : 'reactivated'}.`)}
                    className={`${styles.btn} ${s.isActive ? styles.btnDanger : styles.btnSky} ${styles.btnSm}`}
                  >
                    {s.isActive ? 'Suspend' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteStaff(s)}
                    className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
                  >
                    Remove Account
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {pwTarget && (
        <div className={styles.modalCenterOverlay} onClick={(e) => { if (e.target === e.currentTarget) setPwTarget(null); }}>
          <form onSubmit={handleChangePassword} className={styles.modalBox} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className={styles.cardTitle}>Set New Password for {pwTarget.name}</h3>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--ad-text-muted)' }}>
              {pwTarget.email} — Replacing the password automatically revokes all previous/temporary login sessions across devices.
            </p>
            <div>
              <label className={styles.fieldLabel}>New Strong Password</label>
              <input
                className={styles.input}
                type="password"
                value={nextPw}
                onChange={(e) => setNextPw(e.target.value)}
                placeholder="Min 8 chars, uppercase, lowercase & number"
                required
              />
            </div>
            <div>
              <label className={styles.fieldLabel}>Confirm New Password</label>
              <input
                className={styles.input}
                type="password"
                value={confirmNextPw}
                onChange={(e) => setConfirmNextPw(e.target.value)}
                required
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setPwTarget(null)} className={`${styles.btn} ${styles.btnSecondary}`}>Cancel</button>
              <button type="submit" disabled={savingPw} className={`${styles.btn} ${styles.btnPrimary}`}>
                {savingPw ? 'Updating & Revoking...' : 'Update Password & Revoke Old Sessions'}
              </button>
            </div>
          </form>
        </div>
      )}

      {inviteOpen && (
        <div className={styles.modalCenterOverlay} onClick={(e) => { if (e.target === e.currentTarget) setInviteOpen(false); }}>
          <form onSubmit={handleInvite} className={styles.modalBox} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className={styles.cardTitle}>Create Staff Member Account</h3>
            <div>
              <label className={styles.fieldLabel}>Full Name</label>
              <input className={styles.input} value={newName} onChange={(e) => setNewName(e.target.value)} required />
            </div>
            <div>
              <label className={styles.fieldLabel}>Work Email</label>
              <input className={styles.input} type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required />
            </div>
            <div>
              <label className={styles.fieldLabel}>RBAC Role</label>
              <select className={styles.select} value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                {roles.map((r) => (
                  <option key={r.slug} value={r.slug}>{r.label} — {r.description}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={styles.fieldLabel}>Initial Password (Strong)</label>
              <input className={styles.input} type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Min 8 chars, mixed case + number + symbol" required />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setInviteOpen(false)} className={`${styles.btn} ${styles.btnSecondary}`}>Cancel</button>
              <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>{saving ? 'Creating...' : 'Create Staff Account'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   5. STORE SETTINGS & SYSTEM INTEGRATIONS
   ============================================================================ */
export function StoreSettingsView({
  settings,
  integrations,
  canManage,
  onSaveSettings,
}: {
  settings: Record<string, string>;
  integrations: {
    resendConfigured: boolean;
    paystackConfigured: boolean;
    paystackMode: string;
    paystackPublicKeyMasked: string | null;
    tursoConnected: boolean;
  };
  canManage: boolean;
  onSaveSettings: (updates: Record<string, string>) => Promise<void>;
}) {
  const [form, setForm] = useState<Record<string, string>>({ ...settings });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        store_name: form.store_name || 'Deen Drip',
        support_email: form.support_email || 'orders@deendrip.shop',
        support_phone: form.support_phone || '',
        business_address: form.business_address || '',
        order_prefix: form.order_prefix || 'DD',
        stock_reservation_minutes: form.stock_reservation_minutes || '45',
        checkout_enabled: form.checkout_enabled || 'true',
        maintenance_mode: form.maintenance_mode || 'false',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className={styles.card}>
        <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>Business &amp; Commerce Configuration</h3>
        <div className={styles.splitGrid2}>
          <div>
            <label className={styles.fieldLabel}>Store Name</label>
            <input className={styles.input} value={form.store_name || ''} onChange={(e) => setForm({ ...form, store_name: e.target.value })} />
          </div>
          <div>
            <label className={styles.fieldLabel}>Support Email</label>
            <input className={styles.input} value={form.support_email || ''} onChange={(e) => setForm({ ...form, support_email: e.target.value })} />
          </div>
          <div>
            <label className={styles.fieldLabel}>Support / WhatsApp Phone</label>
            <input className={styles.input} value={form.support_phone || ''} onChange={(e) => setForm({ ...form, support_phone: e.target.value })} />
          </div>
          <div>
            <label className={styles.fieldLabel}>Lagos Fulfillment Hub Address</label>
            <input className={styles.input} value={form.business_address || ''} onChange={(e) => setForm({ ...form, business_address: e.target.value })} />
          </div>
          <div>
            <label className={styles.fieldLabel}>Order Prefix</label>
            <input className={styles.input} value={form.order_prefix || 'DD'} onChange={(e) => setForm({ ...form, order_prefix: e.target.value.toUpperCase() })} />
          </div>
          <div>
            <label className={styles.fieldLabel}>Unpaid Stock Reservation (Minutes)</label>
            <input className={styles.input} type="number" min="15" max="180" value={form.stock_reservation_minutes || '45'} onChange={(e) => setForm({ ...form, stock_reservation_minutes: e.target.value })} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginTop: 14 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
            <input type="checkbox" checked={form.checkout_enabled !== 'false'} onChange={(e) => setForm({ ...form, checkout_enabled: e.target.checked ? 'true' : 'false' })} />
            <span>Checkout Enabled</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', color: form.maintenance_mode === 'true' ? 'var(--ad-danger)' : undefined }}>
            <input type="checkbox" checked={form.maintenance_mode === 'true'} onChange={(e) => setForm({ ...form, maintenance_mode: e.target.checked ? 'true' : 'false' })} />
            <span>Pause Checkout for Maintenance</span>
          </label>
        </div>

        {canManage && (
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>
              <Save size={14} /> {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        )}
      </div>

      <div className={styles.card}>
        <h3 className={styles.cardTitle} style={{ marginBottom: 12 }}>Server Integrations Health (Secret Keys Never Exposed)</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.84rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Paystack Gateway ({integrations.paystackMode.toUpperCase()} · {integrations.paystackPublicKeyMasked || 'Not set'})</span>
            <span className={`${styles.badge} ${integrations.paystackConfigured ? styles.badgeSuccess : styles.badgeDanger}`}>
              {integrations.paystackConfigured ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
              {integrations.paystackConfigured ? 'Connected' : 'Missing'}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Resend Transactional Email API</span>
            <span className={`${styles.badge} ${integrations.resendConfigured ? styles.badgeSuccess : styles.badgeWarn}`}>
              {integrations.resendConfigured ? 'Active' : 'Fallback Mode'}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Turso Cloud LibSQL Synchronization</span>
            <span className={`${styles.badge} ${integrations.tursoConnected ? styles.badgeSuccess : styles.badgeWarn}`}>
              {integrations.tursoConnected ? 'Synced' : 'Local SQLite Only'}
            </span>
          </div>
        </div>
      </div>
    </form>
  );
}
