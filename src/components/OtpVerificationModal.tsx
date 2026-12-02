'use client';

import React, { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import { useTheme } from '@/context/ThemeContext';
import type { OtpPurpose } from '@/lib/auth';
import BotTiny, { BotTinyState } from './BotTiny';
import styles from './OtpVerificationModal.module.css';

export interface VerifiedCustomerPayload {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  streetAddress: string;
  city: string;
  state: string;
}

interface OtpVerificationModalProps {
  isOpen: boolean;
  email: string;
  purpose?: OtpPurpose;
  autoSend?: boolean;
  onVerified: (email: string, customer?: VerifiedCustomerPayload) => void;
  onClose: () => void;
}

export default function OtpVerificationModal({
  isOpen,
  email,
  purpose = 'register',
  autoSend = true,
  onVerified,
  onClose,
}: OtpVerificationModalProps) {
  const { theme } = useTheme();
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [botState, setBotState] = useState<BotTinyState>('otp_watching');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isSendingInitial, setIsSendingInitial] = useState(false);
  const [hasSentCode, setHasSentCode] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isError, setIsError] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const [isResending, setIsResending] = useState(false);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const logoSrc =
    theme === 'dark'
      ? '/assets/brand/deen-drip-logo-white.png'
      : '/assets/brand/deen-drip-logo-black.png';

  useEffect(() => {
    if (!isOpen || !email) return;

    let cancelled = false;
    setDigits(['', '', '', '', '', '']);
    setBotState('otp_watching');
    setStatusMessage('');
    setIsError(false);
    setIsSuccess(false);
    setCountdown(60);

    if (autoSend) {
      setIsSendingInitial(true);
      setHasSentCode(false);
      fetch('/api/customer/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, purpose }),
      })
        .then(async res => {
          if (cancelled) return;
          setIsSendingInitial(false);
          const data = await res.json().catch(() => null);
          if (res.ok) {
            setHasSentCode(true);
            if (typeof data?.cooldownSeconds === 'number') {
              setCountdown(data.cooldownSeconds);
            }
            setStatusMessage('✓ Code sent — check your inbox');
            setTimeout(() => {
              if (!cancelled) {
                setStatusMessage(prev => (prev === '✓ Code sent — check your inbox' ? '' : prev));
              }
            }, 3500);
          } else {
            setStatusMessage(data?.error || 'Could not send email. Tap Resend below.');
            setCountdown(0);
          }
        })
        .catch(() => {
          if (cancelled) return;
          setIsSendingInitial(false);
          setStatusMessage('Could not send email. Tap Resend below.');
          setCountdown(0);
        });
    } else {
      setIsSendingInitial(false);
      setHasSentCode(true);
    }

    const focusTimer = setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(focusTimer);
    };
  }, [isOpen, email, purpose, autoSend]);

  useEffect(() => {
    if (!isOpen || countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown(prev => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, countdown]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isVerifying) onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, isVerifying, onClose]);

  if (!isOpen) return null;

  const handleDigitChange = (index: number, value: string) => {
    const cleaned = value.replace(/\D/g, '');
    const char = cleaned.slice(-1);

    const newDigits = [...digits];
    newDigits[index] = char;
    setDigits(newDigits);

    if (isError) {
      setIsError(false);
      setBotState('otp_watching');
      setStatusMessage('');
    }

    if (char && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    if (newDigits.every(d => d !== '')) {
      verifyCode(newDigits.join(''));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted) {
      const newDigits = ['', '', '', '', '', ''];
      for (let i = 0; i < 6; i++) {
        newDigits[i] = pasted[i] || '';
      }
      setDigits(newDigits);
      if (pasted.length === 6) {
        verifyCode(pasted);
      } else {
        inputRefs.current[pasted.length]?.focus();
      }
    }
  };

  const verifyCode = async (code: string) => {
    if (isVerifying || isSuccess) return;
    setIsVerifying(true);
    setBotState('otp_watching');
    setStatusMessage('');

    try {
      const res = await fetch('/api/customer/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, purpose }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        setIsSuccess(true);
        setIsError(false);
        setBotState('otp_success');
        setStatusMessage('Verified ✓');

        setTimeout(() => {
          setIsVerifying(false);
          onVerified(email, data.customer);
        }, 750);
      } else {
        setIsError(true);
        setIsSuccess(false);
        setBotState('otp_error');
        setStatusMessage(res.status === 429 ? data.error || 'Too many attempts' : 'Incorrect or expired code');
        setIsVerifying(false);
      }
    } catch {
      setIsError(true);
      setIsSuccess(false);
      setBotState('otp_error');
      setStatusMessage('Incorrect or expired code');
      setIsVerifying(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    verifyCode(digits.join(''));
  };

  const handleResend = async () => {
    if (countdown > 0 || isResending) return;
    setIsResending(true);
    setIsError(false);
    setStatusMessage('Sending new code...');
    setBotState('otp_watching');

    try {
      const res = await fetch('/api/customer/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, purpose }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setHasSentCode(true);
        setCountdown(typeof data?.cooldownSeconds === 'number' ? data.cooldownSeconds : 60);
        setDigits(['', '', '', '', '', '']);
        setStatusMessage('✓ New code sent — check your inbox');
        setTimeout(() => {
          setStatusMessage(prev => (prev === '✓ New code sent — check your inbox' ? '' : prev));
        }, 3000);
        inputRefs.current[0]?.focus();
      } else {
        setStatusMessage(data?.error || 'Failed to resend. Please try again.');
      }
    } catch {
      setStatusMessage('Network error. Could not resend.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div
      className={styles.overlay}
      onClick={onClose}
      aria-modal="true"
      role="dialog"
      aria-labelledby="otp-modal-title"
    >
      <div className={styles.modalCard} onClick={e => e.stopPropagation()}>
        <button
          type="button"
          onClick={onClose}
          className={styles.backBtn}
          aria-label="Back to form"
        >
          ← Back
        </button>

        <button
          type="button"
          onClick={onClose}
          className={styles.closeBtn}
          aria-label="Close verification modal"
        >
          ✕
        </button>

        <div style={{ marginBottom: '0.35rem' }}>
          <Image
            src={logoSrc}
            alt="Deen Drip"
            width={108}
            height={30}
            style={{ height: '24px', width: 'auto', objectFit: 'contain' }}
          />
        </div>

        <div style={{ marginBottom: '0.2rem' }}>
          <BotTiny state={botState} size={86} />
        </div>

        <h3 id="otp-modal-title" className={styles.title}>
          Check your email
        </h3>
        <p className={styles.subtitle}>
          {isSendingInitial ? (
            <>
              Sending a 6-digit verification code to <strong>{email}</strong>...
            </>
          ) : hasSentCode ? (
            <>
              We sent a 6-digit verification code to <strong>{email}</strong>
            </>
          ) : (
            <>
              Enter the 6-digit verification code for <strong>{email}</strong>
            </>
          )}
        </p>

        <form onSubmit={handleManualSubmit} style={{ width: '100%' }}>
          <div className={`${styles.otpGrid} ${isError ? styles.shakeGrid : ''}`}>
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={el => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={1}
                value={digit}
                onChange={e => handleDigitChange(idx, e.target.value)}
                onKeyDown={e => handleKeyDown(idx, e)}
                onPaste={handlePaste}
                className={`${styles.otpDigit} ${
                  isError ? styles.otpDigitError : isSuccess ? styles.otpDigitSuccess : ''
                }`}
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                aria-label={`Verification digit ${idx + 1} of 6`}
                disabled={isVerifying || isSuccess}
              />
            ))}
          </div>

          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              className={`${styles.statusMsg} ${
                isError
                  ? styles.statusError
                  : isSuccess || statusMessage.startsWith('✓')
                  ? styles.statusSuccess
                  : ''
              }`}
            >
              {statusMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying || digits.some(d => !d) || isSuccess}
            className={styles.verifyBtn}
          >
            {isSuccess
              ? 'Verified ✓'
              : isVerifying
              ? 'Verifying...'
              : isSendingInitial
              ? 'Sending code...'
              : 'Verify email'}
          </button>
        </form>

        <div className={styles.resendRow}>
          Didn&apos;t receive the email?{' '}
          {countdown > 0 ? (
            <span>Resend in {countdown}s</span>
          ) : (
            <button
              type="button"
              onClick={handleResend}
              disabled={isResending}
              className={styles.resendBtn}
            >
              {isResending ? 'Sending...' : 'Click to resend'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
