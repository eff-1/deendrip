import React from 'react';

export default function ShopLoading() {
  return (
    <div
      className="container dd-section-enter"
      style={{ paddingTop: '2rem', paddingBottom: '4.5rem', minHeight: '75vh' }}
      aria-busy="true"
      aria-label="Loading collection"
    >
      <div style={{ marginBottom: '1.75rem' }}>
        <div className="dd-shimmer" style={{ width: '130px', height: '13px', marginBottom: '10px' }} />
        <div className="dd-shimmer" style={{ width: '260px', height: '34px', marginBottom: '14px' }} />
        <div style={{ display: 'flex', gap: '8px', overflow: 'hidden' }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="dd-shimmer" style={{ width: '86px', height: '34px', borderRadius: '999px', flexShrink: 0 }} />
          ))}
        </div>
      </div>

      <div className="grid-products">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div className="dd-shimmer" style={{ width: '100%', aspectRatio: '3 / 4', borderRadius: '8px' }} />
            <div className="dd-shimmer" style={{ width: '82%', height: '15px' }} />
            <div className="dd-shimmer" style={{ width: '48%', height: '15px' }} />
          </div>
        ))}
      </div>
    </div>
  );
}
