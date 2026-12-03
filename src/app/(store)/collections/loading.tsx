import React from 'react';

export default function CollectionsLoading() {
  return (
    <div
      className="container dd-section-enter"
      style={{ paddingTop: '2.25rem', paddingBottom: '4.5rem', minHeight: '72vh' }}
      aria-busy="true"
      aria-label="Loading collections"
    >
      <div style={{ marginBottom: '2rem' }}>
        <div className="dd-shimmer" style={{ width: '140px', height: '13px', marginBottom: '10px' }} />
        <div className="dd-shimmer" style={{ width: '280px', height: '34px' }} />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '1.25rem',
        }}
      >
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="dd-shimmer" style={{ width: '100%', aspectRatio: '4 / 5', borderRadius: '10px' }} />
        ))}
      </div>
    </div>
  );
}
