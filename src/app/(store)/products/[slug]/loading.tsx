import React from 'react';

export default function ProductDetailLoading() {
  return (
    <div
      className="container dd-section-enter"
      style={{ paddingTop: '2rem', paddingBottom: '4rem', minHeight: '76vh' }}
      aria-busy="true"
      aria-label="Loading piece details"
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: '2.25rem',
          alignItems: 'start',
        }}
      >
        <div className="dd-shimmer" style={{ width: '100%', aspectRatio: '4 / 5', borderRadius: '10px' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '0.5rem' }}>
          <div className="dd-shimmer" style={{ width: '100px', height: '14px' }} />
          <div className="dd-shimmer" style={{ width: '80%', height: '34px' }} />
          <div className="dd-shimmer" style={{ width: '38%', height: '24px' }} />
          <div className="dd-shimmer" style={{ width: '100%', height: '72px', marginTop: '8px' }} />
          <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="dd-shimmer" style={{ width: '54px', height: '42px', borderRadius: '6px' }} />
            ))}
          </div>
          <div className="dd-shimmer" style={{ width: '100%', height: '50px', borderRadius: '8px', marginTop: '12px' }} />
        </div>
      </div>
    </div>
  );
}
