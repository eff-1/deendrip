'use client';

import React from 'react';
import { evaluatePasswordStrength } from '@/lib/validation';

interface PasswordStrengthMeterProps {
  password: string;
}

const BAR_COLORS: Record<number, string> = {
  0: '#cbd5e1',
  1: '#ef4444',
  2: '#f59e0b',
  3: '#0284c7',
  4: '#10b981',
};

export default function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  if (!password) return null;

  const { score, label, checks } = evaluatePasswordStrength(password);
  const activeColor = BAR_COLORS[score] || '#cbd5e1';

  const items = [
    { met: checks.minLength, text: '8+ chars' },
    { met: checks.hasLowerAndUpper, text: 'Upper & lower' },
    { met: checks.hasNumber, text: 'Number' },
    { met: checks.hasSpecialOrLong, text: 'Symbol or 12+' },
  ];

  return (
    <div style={{ marginTop: '0.45rem' }} aria-live="polite">
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '0.35rem' }}>
        <div style={{ display: 'flex', flex: 1, gap: '4px' }}>
          {[1, 2, 3, 4].map(level => (
            <span
              key={level}
              style={{
                flex: 1,
                height: '4px',
                borderRadius: '999px',
                backgroundColor: score >= level ? activeColor : 'var(--border-light, #e2e8f0)',
                transition: 'background-color 0.2s ease',
              }}
            />
          ))}
        </div>
        <span
          style={{
            fontSize: '0.68rem',
            fontWeight: 700,
            color: activeColor,
            minWidth: '52px',
            textAlign: 'right',
          }}
        >
          {label}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '5px 10px',
          fontSize: '0.68rem',
          color: 'var(--text-muted, #64748b)',
        }}
      >
        {items.map(item => (
          <span
            key={item.text}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              color: item.met ? '#10b981' : 'var(--text-muted, #64748b)',
              fontWeight: item.met ? 600 : 500,
            }}
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {item.met ? (
                <polyline points="20 6 9 17 4 12" />
              ) : (
                <circle cx="12" cy="12" r="8" strokeWidth="2" />
              )}
            </svg>
            {item.text}
          </span>
        ))}
      </div>

      {!checks.notCommon && (
        <div style={{ fontSize: '0.71rem', color: '#ef4444', marginTop: '0.25rem', fontWeight: 600 }}>
          Avoid common or easily guessed passwords.
        </div>
      )}
    </div>
  );
}
