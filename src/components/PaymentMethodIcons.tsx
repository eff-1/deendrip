import React from 'react';

const tileBaseStyle: React.CSSProperties = {
  width: '44px',
  height: '28px',
  borderRadius: '4px',
  border: '1px solid #dfe3e8',
  backgroundColor: '#ffffff',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
  boxSizing: 'border-box',
};

const brandBadgeStyle: React.CSSProperties = {
  height: '22px',
  padding: '0 5px',
  minWidth: '34px',
  borderRadius: '3px',
  border: '1px solid #e2e8f0',
  backgroundColor: '#ffffff',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
  boxSizing: 'border-box',
};

/** 44x28 Card icon with magnetic stripe (matches clean checkout reference) */
export function CardIconTile() {
  return (
    <span style={tileBaseStyle} aria-hidden="true">
      <svg width="26" height="18" viewBox="0 0 28 20" fill="none">
        <rect x="1" y="2" width="26" height="16" rx="2.5" fill="#f8fafc" stroke="#1e293b" strokeWidth="1.5" />
        <rect x="1.5" y="5.5" width="25" height="3.8" fill="#111827" />
        <rect x="18" y="13" width="5.5" height="2.2" rx="1" fill="#111827" />
      </svg>
    </span>
  );
}

/** 44x28 Classical Bank Pillar icon (matches clean checkout reference) */
export function BankTransferIconTile() {
  return (
    <span style={tileBaseStyle} aria-hidden="true">
      <svg width="20" height="18" viewBox="0 0 24 22" fill="none">
        <path
          d="M12 2L2.5 7H21.5L12 2Z"
          stroke="#111827"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <line x1="5.5" y1="9" x2="5.5" y2="16.5" stroke="#111827" strokeWidth="1.7" strokeLinecap="round" />
        <line x1="10" y1="9" x2="10" y2="16.5" stroke="#111827" strokeWidth="1.7" strokeLinecap="round" />
        <line x1="14" y1="9" x2="14" y2="16.5" stroke="#111827" strokeWidth="1.7" strokeLinecap="round" />
        <line x1="18.5" y1="9" x2="18.5" y2="16.5" stroke="#111827" strokeWidth="1.7" strokeLinecap="round" />
        <line x1="2.5" y1="19" x2="21.5" y2="19" stroke="#111827" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** 44x28 OPay mark (emerald open-ring + dark navy Pay wordmark) */
export function OPayIconTile() {
  return (
    <span style={tileBaseStyle} aria-hidden="true">
      <svg width="36" height="16" viewBox="0 0 56 22" fill="none">
        {/* Emerald open O ring with left accent bar */}
        <circle cx="11" cy="11" r="6.8" stroke="#00B875" strokeWidth="3.1" />
        <rect x="1.8" y="9.2" width="5" height="3.6" rx="1" fill="#ffffff" />
        <rect x="2.2" y="9.6" width="3.8" height="2.8" rx="0.8" fill="#1D223A" />
        {/* Navy 'Pay' wordmark */}
        <text
          x="20.5"
          y="15.3"
          fill="#1D223A"
          fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          fontWeight="800"
          fontSize="13.2"
          letterSpacing="-0.3"
        >
          Pay
        </text>
      </svg>
    </span>
  );
}

/** 44x28 USSD / Direct Bank Dial Tile */
export function UssdIconTile() {
  return (
    <span style={tileBaseStyle} aria-hidden="true">
      <svg width="22" height="16" viewBox="0 0 28 20" fill="none">
        <rect x="1.5" y="2" width="25" height="16" rx="2.5" stroke="#111827" strokeWidth="1.5" />
        <text
          x="14"
          y="13.2"
          textAnchor="middle"
          fill="#111827"
          fontFamily="monospace"
          fontWeight="800"
          fontSize="8.5"
        >
          *#
        </text>
      </svg>
    </span>
  );
}

/** Inline Verve brand badge */
export function VerveBadge() {
  return (
    <span style={brandBadgeStyle} title="Verve" aria-label="Verve">
      <svg width="28" height="12" viewBox="0 0 42 16" fill="none">
        <circle cx="7.5" cy="8" r="6" fill="#E31837" />
        <path d="M5.1 5.3L7.5 11L9.9 5.3" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <text
          x="15.2"
          y="11.4"
          fill="#003366"
          fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          fontWeight="800"
          fontSize="9.8"
          letterSpacing="-0.3"
        >
          erve
        </text>
      </svg>
    </span>
  );
}

/** Inline VISA brand badge */
export function VisaBadge() {
  return (
    <span style={brandBadgeStyle} title="Visa" aria-label="Visa">
      <svg width="26" height="10" viewBox="0 0 38 14" fill="none">
        <text
          x="19"
          y="11.5"
          textAnchor="middle"
          fill="#1434CB"
          fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="12"
          letterSpacing="-0.4"
        >
          VISA
        </text>
      </svg>
    </span>
  );
}

/** Inline Mastercard brand badge */
export function MastercardBadge() {
  return (
    <span style={brandBadgeStyle} title="Mastercard" aria-label="Mastercard">
      <svg width="22" height="14" viewBox="0 0 28 18" fill="none">
        <circle cx="10.5" cy="9" r="6.5" fill="#EB001B" />
        <circle cx="17.5" cy="9" r="6.5" fill="#F79E1B" fillOpacity="0.92" />
      </svg>
    </span>
  );
}
