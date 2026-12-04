import React from 'react';

export default function StoreLoading() {
  return (
    <div
      style={{
        minHeight: '85vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '3rem 1rem',
      }}
      aria-busy="true"
      aria-label="Loading store"
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
        <div
          style={{
            width: '26px',
            height: '26px',
            borderRadius: '50%',
            border: '2.5px solid rgba(128,128,128,0.22)',
            borderTopColor: 'currentColor',
            animation: 'ddSpin 0.75s linear infinite',
          }}
        />
        <span style={{ fontSize: '0.74rem', letterSpacing: '0.12em', textTransform: 'uppercase', opacity: 0.65 }}>
          Loading...
        </span>
      </div>
    </div>
  );
}
