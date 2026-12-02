'use client';

import React, { useState, useRef, useEffect, InputHTMLAttributes } from 'react';
import styles from './PasswordInput.module.css';

interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  id?: string;
  className?: string;
  label?: string;
}

export default function PasswordInput({
  id,
  className,
  value,
  onChange,
  placeholder = 'Enter password',
  required = false,
  autoComplete = 'current-password',
  label,
  ...restProps
}: PasswordInputProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const typingTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setIsTyping(true);
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = setTimeout(() => {
      setIsTyping(false);
    }, 280);

    if (onChange) {
      onChange(e);
    }
  };

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
    };
  }, []);

  const toggleVisibility = () => {
    setShowPassword(prev => !prev);
  };

  const isCovering = !showPassword && (isFocused || isTyping || (value && String(value).length > 0));
  const isPeeking = showPassword;

  return (
    <div style={{ width: '100%' }}>
      {label && (
        <label
          htmlFor={id}
          style={{
            display: 'block',
            fontSize: '0.74rem',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            marginBottom: '0.45rem',
            color: 'var(--text-secondary, #525866)',
          }}
        >
          {label} {required && '*'}
        </label>
      )}

      <div className={styles.wrapper}>
        <input
          {...restProps}
          id={id}
          type={showPassword ? 'text' : 'password'}
          value={value}
          onChange={handleInputChange}
          onFocus={e => {
            setIsFocused(true);
            if (restProps.onFocus) restProps.onFocus(e);
          }}
          onBlur={e => {
            setIsFocused(false);
            if (restProps.onBlur) restProps.onBlur(e);
          }}
          placeholder={placeholder}
          required={required}
          autoComplete={autoComplete}
          className={`${styles.inputField} ${className || ''}`}
        />

        {/* ── MICRO IN-INPUT MASCOT TOGGLE BUTTON ── */}
        <button
          type="button"
          onClick={toggleVisibility}
          className={`${styles.miniBotBtn} ${isCovering ? styles.coveringHands : isPeeking ? styles.peekingHands : ''}`}
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          title={showPassword ? 'Hide password' : 'Show password'}
          tabIndex={-1}
        >
          <svg
            viewBox="2 1 32 30"
            className={styles.miniBotSvg}
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Robot Head Shell */}
            <rect
              x="5"
              y="7"
              width="26"
              height="19"
              rx="6"
              fill="var(--bg-card, #ffffff)"
              stroke="#94a3b8"
              strokeWidth="1.5"
            />
            {/* Mini Deen Drip Cap */}
            <path d="M6 11 C6 4.5, 30 4.5, 30 11 Z" fill="#090d16" stroke="#1e293b" strokeWidth="1" />
            <circle cx="18" cy="4.2" r="1.2" fill="#38bdf8" />
            <path d="M3.8 10.6 C3.8 9.2, 32.2 9.2, 32.2 10.6 C32.2 11.8, 3.8 11.8, 3.8 10.6 Z" fill="#060910" stroke="#38bdf8" strokeWidth="0.9" />

            {/* Mini Visor Screen */}
            <rect
              x="8"
              y="12"
              width="20"
              height="11.5"
              rx="3.5"
              className={styles.visor}
            />

            {/* Eyes */}
            {isPeeking ? (
              /* Peeking Mode: Wide Eyes Looking */
              <g>
                <circle cx="14" cy="17.8" r="2.4" className={`${styles.eye} ${styles.eyeOpen}`} />
                <circle cx="22" cy="17.8" r="2.4" className={`${styles.eye} ${styles.eyeOpen}`} />
                <circle cx="14.9" cy="16.9" r="0.8" fill="#ffffff" />
                <circle cx="22.9" cy="16.9" r="0.8" fill="#ffffff" />
              </g>
            ) : isCovering ? (
              /* Masked / Typing: Eyes closed behind hands */
              <g>
                <line x1="12" y1="17.8" x2="16" y2="17.8" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" />
                <line x1="20" y1="17.8" x2="24" y2="17.8" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" />
              </g>
            ) : (
              /* Idle / Unfocused: Friendly Eyes */
              <g>
                <ellipse cx="14" cy="17.8" rx="2" ry="2.4" className={styles.eye} />
                <ellipse cx="22" cy="17.8" rx="2" ry="2.4" className={styles.eye} />
                <circle cx="14.8" cy="17" r="0.7" fill="#ffffff" />
                <circle cx="22.8" cy="17" r="0.7" fill="#ffffff" />
              </g>
            )}

            {/* Little Hands / Mitts */}
            {/* Left Hand */}
            <g className={styles.armLeft}>
              <circle cx="6" cy="22" r="3.2" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.2" />
            </g>
            {/* Right Hand */}
            <g className={styles.armRight}>
              <circle cx="30" cy="22" r="3.2" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.2" />
            </g>
          </svg>
        </button>
      </div>
    </div>
  );
}
