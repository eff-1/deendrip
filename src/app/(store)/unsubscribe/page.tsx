'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

function UnsubscribeContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'ready' | 'invalid'>('loading');
  const [emailMasked, setEmailMasked] = useState('');
  const [unsubscribed, setUnsubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus('invalid');
      return;
    }

    // Check status first, then perform one-click unsubscribe automatically if not yet unsubscribed
    fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(async (data) => {
        if (!data?.valid) {
          setStatus('invalid');
          return;
        }
        setEmailMasked(data.emailMasked || '');
        if (!data.unsubscribed) {
          const postRes = await fetch('/api/unsubscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token, action: 'unsubscribe' }),
          });
          const postJson = await postRes.json().catch(() => null);
          setUnsubscribed(Boolean(postJson?.unsubscribed ?? true));
          setNotice(postJson?.message || 'You have been unsubscribed from promotional emails.');
        } else {
          setUnsubscribed(true);
        }
        setStatus('ready');
      })
      .catch(() => setStatus('invalid'));
  }, [token]);

  const handleToggle = async (nextAction: 'unsubscribe' | 'resubscribe') => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action: nextAction }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setUnsubscribed(Boolean(json.unsubscribed));
        setNotice(json.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '72vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '3rem 1.25rem',
        backgroundColor: 'var(--bg-secondary)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '480px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-light)',
          borderRadius: '14px',
          padding: '2rem',
          boxShadow: 'var(--shadow-md)',
          textAlign: 'center',
        }}
      >
        <p
          style={{
            fontSize: '0.72rem',
            fontWeight: 800,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: 'var(--accent-primary)',
            marginBottom: '0.5rem',
          }}
        >
          Email Preferences
        </p>

        {status === 'loading' ? (
          <>
            <h1 style={{ fontSize: '1.35rem', marginBottom: '0.6rem' }}>Updating Preferences...</h1>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              Please wait a moment while we process your request.
            </p>
          </>
        ) : status === 'invalid' ? (
          <>
            <h1 style={{ fontSize: '1.35rem', marginBottom: '0.6rem' }}>Link Invalid or Expired</h1>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '1.4rem' }}>
              This unsubscribe link could not be verified. Contact{' '}
              <a href="mailto:orders@deendrip.shop" style={{ color: 'var(--accent-primary)', fontWeight: 700 }}>
                orders@deendrip.shop
              </a>{' '}
              for assistance.
            </p>
            <Link href="/" className="btn btn-primary btn-sm">
              Return to Store
            </Link>
          </>
        ) : (
          <>
            <h1 style={{ fontSize: '1.45rem', marginBottom: '0.5rem' }}>
              {unsubscribed ? 'Unsubscribed from Marketing' : 'Promotional Emails Active'}
            </h1>
            {emailMasked && (
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.9rem' }}>
                Account: <strong>{emailMasked}</strong>
              </p>
            )}
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '1rem', lineHeight: 1.55 }}>
              {notice ||
                (unsubscribed
                  ? 'You will no longer receive promotional drop announcements, monthly reward emails, or cart reminders.'
                  : 'You are opted in to receive drop releases, monthly rewards, and cart reminders.')}
            </p>
            <div
              style={{
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-light)',
                borderRadius: '10px',
                padding: '0.8rem 1rem',
                fontSize: '0.78rem',
                color: 'var(--text-secondary)',
                marginBottom: '1.35rem',
                lineHeight: 1.45,
              }}
            >
              Essential transactional emails—including order receipts, shipping updates, delivery confirmations, and password/account security alerts—continue uninterrupted.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleToggle(unsubscribed ? 'resubscribe' : 'unsubscribe')}
                className="btn btn-outline btn-sm"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {busy
                  ? 'Saving...'
                  : unsubscribed
                  ? 'Re-subscribe to Promotional Drops'
                  : 'Unsubscribe from Promotional Emails'}
              </button>
              <Link href="/shop" className="btn btn-sky btn-sm" style={{ width: '100%', justifyContent: 'center' }}>
                Back to Deen Drip Shop
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function UnsubscribePage() {
  return (
    <Suspense fallback={null}>
      <UnsubscribeContent />
    </Suspense>
  );
}
