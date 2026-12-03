import React from 'react';

export default function StoreLoading() {
  return (
    <div
      className="container dd-section-enter"
      style={{
        paddingTop: '2.5rem',
        paddingBottom: '4rem',
        minHeight: '68vh',
      }}
      aria-busy="true"
      aria-label="Loading page"
    >
      <div style={{ maxWidth: '320px', marginBottom: '2rem' }}>
        <div className="dd-shimmer" style={{ width: '110px', height: '14px', marginBottom: '10px' }} />
        <div className="dd-shimmer" style={{ width: '240px', height: '32px' }} />
      </div>

      <div className="grid-products">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div className="dd-shimmer" style={{ width: '100%', aspectRatio: '3 / 4', borderRadius: '8px' }} />
            <div className="dd-shimmer" style={{ width: '78%', height: '15px' }} />
            <div className="dd-shimmer" style={{ width: '44%', height: '15px' }} />
          </div>
        ))}
      </div>
    </div>
  );
}
