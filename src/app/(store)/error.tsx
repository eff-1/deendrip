'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';

export default function StorefrontErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[DeenDrip Storefront ErrorBoundary]', error);
    // Auto-recover once if a dynamic route chunk failed transiently on mobile data
    if (
      typeof window !== 'undefined' &&
      (error?.name === 'ChunkLoadError' || /Loading chunk|Failed to fetch dynamically imported module/i.test(error?.message || ''))
    ) {
      const reloadKey = 'dd_chunk_autoreload_ts';
      const lastReload = Number(sessionStorage.getItem(reloadKey) || '0');
      if (Date.now() - lastReload > 15000) {
        sessionStorage.setItem(reloadKey, String(Date.now()));
        window.location.reload();
      }
    }
  }, [error]);

  return (
    <div
      style={{
        minHeight: '72vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '3rem 1.25rem',
        backgroundColor: 'var(--bg-primary)',
      }}
    >
      <div
        className="dd-section-enter"
        style={{
          maxWidth: '420px',
          width: '100%',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-light)',
          borderRadius: '14px',
          padding: '2.2rem 1.75rem',
          textAlign: 'center',
          boxShadow: '0 20px 44px rgba(0, 0, 0, 0.08)',
        }}
      >
        <span
          style={{
            display: 'inline-block',
            fontSize: '0.7rem',
            fontWeight: 800,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: 'var(--accent-primary)',
            marginBottom: '0.5rem',
          }}
        >
          Deen Drip Studio
        </span>
        <h2
          style={{
            fontSize: '1.35rem',
            fontWeight: 800,
            textTransform: 'none',
            color: 'var(--text-primary)',
            marginBottom: '0.5rem',
          }}
        >
          Let&apos;s refresh your view
        </h2>
        <p
          style={{
            fontSize: '0.86rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.55,
            marginBottom: '1.5rem',
          }}
        >
          Your shopping bag and session are safely preserved. Tap below to continue right where you left off.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <button
            type="button"
            onClick={() => reset()}
            className="btn btn-sky btn-full"
            style={{ justifyContent: 'center' }}
          >
            Continue
          </button>
          <Link
            href="/shop"
            className="btn btn-outline btn-full"
            style={{ justifyContent: 'center' }}
          >
            Browse Collection
          </Link>
        </div>
      </div>
    </div>
  );
}
