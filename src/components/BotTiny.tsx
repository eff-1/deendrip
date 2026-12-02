'use client';

import React from 'react';
import styles from './BotTiny.module.css';

export type BotTinyState =
  | 'idle'
  | 'covering_eyes'
  | 'peeking'
  | 'otp_watching'
  | 'otp_error'
  | 'otp_success';

interface BotTinyProps {
  state?: BotTinyState;
  size?: number;
  message?: string;
  className?: string;
}

export default function BotTiny({
  state = 'idle',
  size = 110,
  message,
  className = '',
}: BotTinyProps) {
  const getStateClass = () => {
    switch (state) {
      case 'covering_eyes':
        return styles.stateCoveringEyes;
      case 'peeking':
        return styles.statePeeking;
      case 'otp_watching':
        return styles.stateOtpWatching;
      case 'otp_error':
        return styles.stateOtpError;
      case 'otp_success':
        return styles.stateOtpSuccess;
      default:
        return styles.blinking;
    }
  };

  return (
    <div
      className={`${styles.botContainer} ${getStateClass()} ${className}`}
      style={{ width: size, height: size * 0.95 }}
      aria-label={`Interactive Assistant Bot Tiny (${state})`}
    >
      <svg
        viewBox="16 6 168 178"
        className={styles.botSvg}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Subtle metallic shadow & body gradients */}
          <linearGradient id="botBodyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>

          <linearGradient id="botHeadGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="70%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>

          <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* ── SPARKLES ON SUCCESS (Double Thumbs Up) ── */}
        {state === 'otp_success' && (
          <g className={styles.sparkleGroup}>
            {/* Top Left Sparkle */}
            <path
              d="M35 30 Q35 45 20 45 Q35 45 35 60 Q35 45 50 45 Q35 45 35 30Z"
              fill="#fbbf24"
            />
            {/* Top Right Sparkle */}
            <path
              d="M165 25 Q165 38 152 38 Q165 38 165 51 Q165 38 178 38 Q165 38 165 25Z"
              fill="#38bdf8"
            />
            {/* Small Stars */}
            <circle cx="28" cy="80" r="3" fill="#10b981" />
            <circle cx="174" cy="75" r="3.5" fill="#f59e0b" />
          </g>
        )}

        {/* ── DEEN DRIP STREETWEAR TOP / OVERSIZED BOXY TEE ── */}
        <g id="bot-torso">
          {/* Heavyweight Boxy Tee Body */}
          <rect
            x="60"
            y="122"
            width="80"
            height="58"
            rx="14"
            fill="#0a0e17"
            stroke="#1e293b"
            strokeWidth="2.5"
          />

          {/* Ribbed Contrast Crewneck Collar */}
          <path
            d="M78 123 Q100 134 122 123"
            stroke="#38bdf8"
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
          />

          {/* Deen Drip Streetwear Chest Graphic / Box Logo */}
          <rect
            x="72"
            y="138"
            width="56"
            height="20"
            rx="3.5"
            fill="#121a27"
            stroke="#0284c7"
            strokeWidth="1.2"
          />
          <text
            x="100"
            y="149"
            textAnchor="middle"
            fill="#f8fafc"
            fontSize="7"
            fontWeight="900"
            letterSpacing="0.08em"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            DEEN DRIP
          </text>

          {/* Center LED pulse accent on shirt */}
          <circle
            cx="100"
            cy="154"
            r="2.2"
            fill={state === 'otp_error' ? '#ef4444' : state === 'otp_success' ? '#10b981' : '#38bdf8'}
          />
        </g>

        {/* ── BOT HEAD ── */}
        <g id="bot-head" className={styles.botHead}>
          {/* Antenna */}
          <line
            x1="100"
            y1="40"
            x2="100"
            y2="18"
            stroke="#94a3b8"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <circle
            cx="100"
            cy="14"
            r="6"
            className={styles.botAntennaTip}
          />

          {/* Ears / Side Sound Nodes */}
          <rect
            x="40"
            y="70"
            width="10"
            height="26"
            rx="5"
            fill="#94a3b8"
          />
          <rect
            x="150"
            y="70"
            width="10"
            height="26"
            rx="5"
            fill="#94a3b8"
          />

          {/* Main Head Unit */}
          <rect
            x="46"
            y="38"
            width="108"
            height="86"
            rx="28"
            fill="url(#botHeadGrad)"
            stroke="#94a3b8"
            strokeWidth="3"
          />

          {/* ── DEEN DRIP STREETWEAR SNAPBACK / CAP ── */}
          <g id="deen-drip-cap">
            {/* Cap Crown dome fitted over head */}
            <path
              d="M48 56 C48 30, 152 30, 152 56 Z"
              fill="#090d16"
              stroke="#1e293b"
              strokeWidth="2"
            />
            {/* Top Cap Button */}
            <circle cx="100" cy="30" r="3.5" fill="#38bdf8" />

            {/* Front Curved Streetwear Brim */}
            <path
              d="M40 55 C40 48, 160 48, 160 55 C160 61, 40 61, 40 55 Z"
              fill="#060910"
              stroke="#38bdf8"
              strokeWidth="1.6"
            />

            {/* Embroidered DEEN Streetwear Patch on Cap */}
            <rect
              x="82"
              y="37"
              width="36"
              height="11"
              rx="2.5"
              fill="#111827"
              stroke="#0284c7"
              strokeWidth="1"
            />
            <text
              x="100"
              y="45.5"
              textAnchor="middle"
              fill="#38bdf8"
              fontSize="6.8"
              fontWeight="900"
              letterSpacing="0.12em"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              DEEN
            </text>
          </g>

          {/* Visor Display Screen */}
          <rect
            x="58"
            y="64"
            width="84"
            height="50"
            rx="16"
            className={styles.botVisor}
          />

          {/* Visor Gloss Reflection */}
          <path
            d="M62 60 C80 54, 120 54, 138 60 C125 66, 75 66, 62 60 Z"
            fill="rgba(255, 255, 255, 0.12)"
          />

          {/* ── EYES ACCORDING TO STATE ── */}
          {state === 'otp_success' ? (
            /* Joyful happy curved arc eyes ^^ */
            <g>
              <path
                d="M74 80 Q84 66 94 80"
                stroke="#10b981"
                strokeWidth="4.5"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M106 80 Q116 66 126 80"
                stroke="#10b981"
                strokeWidth="4.5"
                strokeLinecap="round"
                fill="none"
              />
              {/* Cute smiling mouth */}
              <path
                d="M93 92 Q100 99 107 92"
                stroke="#10b981"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          ) : state === 'otp_error' ? (
            /* Sad slant eyes + wavy mouth :( */
            <g>
              {/* Left sad eye (drooping downward outward) */}
              <path
                d="M75 75 L91 83"
                stroke="#ef4444"
                strokeWidth="4"
                strokeLinecap="round"
              />
              {/* Right sad eye */}
              <path
                d="M125 75 L109 83"
                stroke="#ef4444"
                strokeWidth="4"
                strokeLinecap="round"
              />
              {/* Sad curved mouth */}
              <path
                d="M93 96 Q100 90 107 96"
                stroke="#ef4444"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          ) : state === 'covering_eyes' ? (
            /* Closed squinting eyes behind hands */
            <g>
              <path
                d="M75 80 L91 80"
                stroke="#38bdf8"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <path
                d="M109 80 L125 80"
                stroke="#38bdf8"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </g>
          ) : state === 'peeking' ? (
            /* Left eye squinting, Right eye wide open peeking! */
            <g>
              {/* Left eye narrow peek */}
              <ellipse
                cx="83"
                cy="79"
                rx="6"
                ry="3"
                className={`${styles.eye} ${styles.eyeLeft}`}
              />
              {/* Right eye big wide open circle */}
              <circle
                cx="117"
                cy="79"
                r="8"
                className={`${styles.eye} ${styles.eyeRight}`}
              />
              {/* Highlight */}
              <circle cx="119" cy="77" r="2.5" fill="#ffffff" />
            </g>
          ) : (
            /* Default Friendly Glowing Cyan Eyes */
            <g>
              <ellipse
                cx="83"
                cy="78"
                rx="7"
                ry="9"
                className={`${styles.eye} ${styles.eyeLeft}`}
              />
              <ellipse
                cx="117"
                cy="78"
                rx="7"
                ry="9"
                className={`${styles.eye} ${styles.eyeRight}`}
              />
              {/* Cute Eye Highlights */}
              <circle cx="85" cy="75" r="2.5" fill="#ffffff" />
              <circle cx="119" cy="75" r="2.5" fill="#ffffff" />
              {/* Friendly smile line */}
              <path
                d="M94 92 Q100 96 106 92"
                stroke="#38bdf8"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          )}
        </g>

        {/* ── ARMS & HANDS (Animates to cover eyes, wave no, or thumbs up) ── */}
        {/* Left Arm */}
        <g id="arm-left" className={styles.armLeft}>
          {/* Arm link */}
          <path
            d="M60 130 C45 140, 40 148, 48 156"
            stroke="#94a3b8"
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
          />
          {/* Left Hand / Mitt */}
          {state === 'otp_success' ? (
            /* Left Thumbs Up 👍 */
            <g transform="translate(36, 142) rotate(15)">
              <rect x="0" y="4" width="16" height="12" rx="5" fill="#ffffff" stroke="#94a3b8" strokeWidth="2" />
              {/* Upward Thumb */}
              <rect x="6" y="-8" width="8" height="15" rx="4" fill="#38bdf8" stroke="#0284c7" strokeWidth="2" />
            </g>
          ) : state === 'otp_error' ? (
            /* Waving Hand "No no no" ✋ */
            <g transform="translate(32, 142) rotate(-15)">
              <circle cx="10" cy="10" r="10" fill="#ffffff" stroke="#ef4444" strokeWidth="2.5" />
              <line x1="6" y1="4" x2="6" y2="10" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
              <line x1="10" y1="3" x2="10" y2="10" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
              <line x1="14" y1="5" x2="14" y2="10" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
            </g>
          ) : (
            /* Standard / Covering Hand Mitt */
            <circle
              cx="48"
              cy="158"
              r="10"
              fill="#ffffff"
              stroke="#94a3b8"
              strokeWidth="2.5"
            />
          )}
        </g>

        {/* Right Arm */}
        <g id="arm-right" className={styles.armRight}>
          {/* Arm link */}
          <path
            d="M140 130 C155 140, 160 148, 152 156"
            stroke="#94a3b8"
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
          />
          {/* Right Hand / Mitt */}
          {state === 'otp_success' ? (
            /* Right Thumbs Up 👍 */
            <g transform="translate(148, 142) rotate(-15)">
              <rect x="0" y="4" width="16" height="12" rx="5" fill="#ffffff" stroke="#94a3b8" strokeWidth="2" />
              {/* Upward Thumb */}
              <rect x="2" y="-8" width="8" height="15" rx="4" fill="#38bdf8" stroke="#0284c7" strokeWidth="2" />
            </g>
          ) : state === 'otp_error' ? (
            /* Waving Hand "No no no" ✋ */
            <g transform="translate(148, 142) rotate(15)">
              <circle cx="10" cy="10" r="10" fill="#ffffff" stroke="#ef4444" strokeWidth="2.5" />
              <line x1="6" y1="5" x2="6" y2="10" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
              <line x1="10" y1="3" x2="10" y2="10" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
              <line x1="14" y1="4" x2="14" y2="10" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
            </g>
          ) : (
            /* Standard / Covering Hand Mitt */
            <circle
              cx="152"
              cy="158"
              r="10"
              fill="#ffffff"
              stroke="#94a3b8"
              strokeWidth="2.5"
            />
          )}
        </g>
      </svg>

      {message && (
        <div
          style={{
            marginTop: '4px',
            fontSize: '0.72rem',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            color: state === 'otp_error' ? '#ef4444' : state === 'otp_success' ? '#10b981' : 'var(--text-secondary, #94a3b8)',
            textAlign: 'center',
            transition: 'color 0.25s ease',
          }}
        >
          {message}
        </div>
      )}
    </div>
  );
}
