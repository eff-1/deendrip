import React from 'react';

export default function StoreLoading() {
  return (
    <div aria-busy="true" aria-label="Loading storefront">
      {/* Hero Skeleton matching real 100vh split hero */}
      <div
        style={{
          minHeight: '86vh',
          paddingTop: '5.5rem',
          paddingBottom: '2.5rem',
          display: 'flex',
          alignItems: 'center',
          backgroundColor: '#060709',
        }}
      >
        <div
          className="container"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: '2rem',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '540px' }}>
            <div className="dd-shimmer" style={{ width: '160px', height: '28px', borderRadius: '999px' }} />
            <div className="dd-shimmer" style={{ width: '92%', height: '56px', borderRadius: '6px' }} />
            <div className="dd-shimmer" style={{ width: '74%', height: '56px', borderRadius: '6px' }} />
            <div className="dd-shimmer" style={{ width: '85%', height: '20px', borderRadius: '4px' }} />
            <div style={{ display: 'flex', gap: '12px', marginTop: '6px' }}>
              <div className="dd-shimmer" style={{ width: '150px', height: '46px', borderRadius: '999px' }} />
              <div className="dd-shimmer" style={{ width: '150px', height: '46px', borderRadius: '999px' }} />
            </div>
          </div>

          <div
            className="dd-shimmer"
            style={{
              width: '100%',
              aspectRatio: '4 / 5',
              maxHeight: '540px',
              borderRadius: '10px',
            }}
          />
        </div>
      </div>

      {/* Assurance Bar Skeleton */}
      <div style={{ padding: '1.5rem 0', backgroundColor: '#07090f', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        <div className="container" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="dd-shimmer" style={{ width: '100%', height: '44px', borderRadius: '6px' }} />
          ))}
        </div>
      </div>

      {/* Featured Drop Skeleton matching rectangular cards */}
      <div className="container" style={{ paddingTop: '3rem', paddingBottom: '4rem' }}>
        <div style={{ maxWidth: '340px', marginBottom: '2rem' }}>
          <div className="dd-shimmer" style={{ width: '130px', height: '14px', marginBottom: '10px', borderRadius: '4px' }} />
          <div className="dd-shimmer" style={{ width: '260px', height: '38px', borderRadius: '6px' }} />
        </div>

        <div className="grid-products">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="dd-shimmer" style={{ width: '100%', aspectRatio: '3 / 4', borderRadius: '6px' }} />
              <div className="dd-shimmer" style={{ width: '80%', height: '16px', borderRadius: '4px' }} />
              <div className="dd-shimmer" style={{ width: '42%', height: '16px', borderRadius: '4px' }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
