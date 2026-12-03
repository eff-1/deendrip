'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import PasswordInput from '@/components/PasswordInput';
import PasswordStrengthMeter from '@/components/PasswordStrengthMeter';
import { scrollToAlertBanner, scrollToFirstFieldError } from '@/lib/scrollToError';
import {
  evaluatePasswordStrength,
  isValidEmailAddress,
  normalizeEmailInput,
} from '@/lib/validation';

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { theme } = useTheme();
  const { items } = useCart();

  const initialEmail = searchParams.get('email') || '';
  const urlToken = searchParams.get('token') || '';

  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    if (serverError) {
      scrollToAlertBanner();
    }
  }, [serverError]);

  const logoSrc =
    theme === 'dark'
      ? '/assets/brand/deen-drip-logo-white.png'
      : '/assets/brand/deen-drip-logo-black.png';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const errors: Record<string, string> = {};

    const cleanEmail = normalizeEmailInput(email);
    if (!isValidEmailAddress(cleanEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!urlToken && !/^\d{6}$/.test(code.trim())) {
      errors.code = 'Enter the 6-digit reset code from your email.';
    }

    const pwCheck = evaluatePasswordStrength(newPassword);
    if (!pwCheck.isValid) {
      errors.newPassword = pwCheck.feedback || 'Please choose a stronger password.';
    }

    if (newPassword !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      scrollToFirstFieldError(errors, [
        ['email', 'reset-email'],
        ['code', 'reset-code'],
        ['newPassword', 'reset-new-pw'],
      ]);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/customer/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          token: urlToken || undefined,
          code: urlToken ? undefined : code.trim(),
          newPassword,
          confirmPassword,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setServerError(data?.error || 'Could not reset password. Your reset link may have expired.');
        return;
      }

      try {
        localStorage.removeItem('deendrip_customer');
      } catch {}

      setIsDone(true);
    } catch {
      setServerError('Network error. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '82vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2.5rem 1rem 4rem',
        backgroundColor: 'var(--bg-primary)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '430px',
          backgroundColor: 'var(--bg-card, #ffffff)',
          border: '1px solid var(--border-light, #e2e8f0)',
          borderRadius: '14px',
          padding: '2rem 1.85rem',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.08)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.1rem' }}>
          <Link href="/" aria-label="Deen Drip Home">
            <Image
              src={logoSrc}
              alt="Deen Drip"
              width={120}
              height={34}
              style={{ height: '28px', width: 'auto', objectFit: 'contain' }}
              priority
            />
          </Link>
        </div>

        {isDone ? (
          <div style={{ textAlign: 'center' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                color: '#10b981',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '0.85rem',
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <h1
              style={{
                fontSize: '1.45rem',
                fontWeight: 800,
                color: 'var(--text-primary)',
                marginBottom: '0.45rem',
              }}
            >
              Password updated
            </h1>
            <p
              style={{
                fontSize: '0.86rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.55,
                marginBottom: '1.5rem',
              }}
            >
              Your password has been securely updated and active sessions on other devices have been signed out.
            </p>
            <button
              type="button"
              onClick={() => router.push(items.length > 0 ? '/checkout' : '/?signin=1')}
              className="btn btn-sky"
              style={{ width: '100%', justifyContent: 'center', height: '46px' }}
            >
              {items.length > 0 ? 'Continue to Checkout Sign In' : 'Continue to Sign In'}
            </button>
          </div>
        ) : (
          <>
            <div style={{ marginBottom: '1.35rem' }}>
              <h1
                style={{
                  fontSize: '1.5rem',
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  color: 'var(--text-primary)',
                  marginBottom: '0.3rem',
                }}
              >
                Set new password
              </h1>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: 0 }}>
                Choose a strong password that you haven&apos;t used before on Deen Drip.
              </p>
            </div>

            {serverError && (
              <div
                role="alert"
                style={{
                  padding: '0.65rem 0.85rem',
                  backgroundColor: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.28)',
                  color: '#ef4444',
                  borderRadius: '8px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  marginBottom: '1rem',
                }}
              >
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div>
                <label
                  htmlFor="reset-email"
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    marginBottom: '0.35rem',
                  }}
                >
                  Email address
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  readOnly={Boolean(initialEmail && urlToken)}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  style={{
                    width: '100%',
                    height: '46px',
                    padding: '0 14px',
                    borderRadius: '8px',
                    border: `1.5px solid ${fieldErrors.email ? '#ef4444' : 'var(--border-light, #cbd5e1)'}`,
                    backgroundColor: initialEmail && urlToken ? 'var(--bg-secondary)' : 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.9rem',
                    boxSizing: 'border-box',
                  }}
                />
                {fieldErrors.email && (
                  <p style={{ color: '#ef4444', fontSize: '0.73rem', margin: '0.28rem 0 0', fontWeight: 600 }}>
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              {!urlToken && (
                <div>
                  <label
                    htmlFor="reset-code"
                    style={{
                      display: 'block',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      marginBottom: '0.35rem',
                    }}
                  >
                    6-digit reset code
                  </label>
                  <input
                    id="reset-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={code}
                    onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit code"
                    autoComplete="one-time-code"
                    style={{
                      width: '100%',
                      height: '46px',
                      padding: '0 14px',
                      borderRadius: '8px',
                      border: `1.5px solid ${fieldErrors.code ? '#ef4444' : 'var(--border-light, #cbd5e1)'}`,
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                      fontSize: '1rem',
                      letterSpacing: '0.2em',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                    }}
                  />
                  {fieldErrors.code && (
                    <p style={{ color: '#ef4444', fontSize: '0.73rem', margin: '0.28rem 0 0', fontWeight: 600 }}>
                      {fieldErrors.code}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="reset-new-pw"
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    marginBottom: '0.35rem',
                  }}
                >
                  New password
                </label>
                <PasswordInput
                  id="reset-new-pw"
                  required
                  value={newPassword}
                  onChange={e => {
                    setNewPassword(e.target.value);
                    if (fieldErrors.newPassword) {
                      setFieldErrors(prev => ({ ...prev, newPassword: '' }));
                    }
                  }}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                />
                <PasswordStrengthMeter password={newPassword} />
                {fieldErrors.newPassword && (
                  <p style={{ color: '#ef4444', fontSize: '0.73rem', margin: '0.28rem 0 0', fontWeight: 600 }}>
                    {fieldErrors.newPassword}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="reset-confirm-pw"
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    marginBottom: '0.35rem',
                  }}
                >
                  Confirm new password
                </label>
                <PasswordInput
                  id="reset-confirm-pw"
                  required
                  value={confirmPassword}
                  onChange={e => {
                    setConfirmPassword(e.target.value);
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors(prev => ({ ...prev, confirmPassword: '' }));
                    }
                  }}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                />
                {confirmPassword && confirmPassword !== newPassword && (
                  <p style={{ color: '#ef4444', fontSize: '0.73rem', margin: '0.28rem 0 0', fontWeight: 600 }}>
                    Passwords do not match.
                  </p>
                )}
                {fieldErrors.confirmPassword && confirmPassword === newPassword && (
                  <p style={{ color: '#ef4444', fontSize: '0.73rem', margin: '0.28rem 0 0', fontWeight: 600 }}>
                    {fieldErrors.confirmPassword}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="btn btn-sky"
                style={{ width: '100%', justifyContent: 'center', height: '46px', marginTop: '0.25rem' }}
              >
                {isSubmitting ? 'Updating password...' : 'Reset password'}
              </button>
            </form>

            <div style={{ textAlign: 'center', marginTop: '1.15rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <Link href="/" style={{ color: 'var(--accent-primary, #0284c7)', fontWeight: 600 }}>
                ← Back to storefront
              </Link>
            </div>
          </>
        )}

        <div
          style={{
            marginTop: '1.35rem',
            paddingTop: '0.9rem',
            borderTop: '1px solid var(--border-light, #e2e8f0)',
            textAlign: 'center',
            fontSize: '0.72rem',
            color: 'var(--text-muted, #64748b)',
          }}
        >
          Protected under NDPC guidelines ·{' '}
          <Link href="/privacy" style={{ color: 'var(--accent-primary, #0284c7)', textDecoration: 'underline' }}>
            Privacy Policy
          </Link>{' '}
          ·{' '}
          <Link href="/terms" style={{ color: 'var(--accent-primary, #0284c7)', textDecoration: 'underline' }}>
            Terms
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '70vh' }} />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
