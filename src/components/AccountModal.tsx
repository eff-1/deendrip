'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTheme } from '@/context/ThemeContext';
import type { OtpPurpose } from '@/lib/auth';
import PasswordInput from '@/components/PasswordInput';
import PasswordStrengthMeter from '@/components/PasswordStrengthMeter';
import GoogleAuthButton from '@/components/GoogleAuthButton';
import OtpVerificationModal, { VerifiedCustomerPayload } from '@/components/OtpVerificationModal';
import { ALL_NIGERIAN_STATES } from '@/lib/shipping';
import { getLgasForState } from '@/lib/nigeriaLgas';
import { scrollToAlertBanner, scrollToFirstFieldError } from '@/lib/scrollToError';
import {
  evaluatePasswordStrength,
  isValidEmailAddress,
  normalizeEmailInput,
  validatePhoneInput,
  validateUsernameInput,
} from '@/lib/validation';
import styles from './AccountModal.module.css';

type ModalView = 'signin' | 'register' | 'forgot' | 'reset';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCustomerChange?: (customerName: string | null) => void;
  initialTab?: 'signin' | 'register';
}

interface Customer {
  id?: string;
  username?: string;
  fullName?: string;
  name: string;
  email: string;
  phone?: string;
  streetAddress?: string;
  city?: string;
  state?: string;
  authProvider?: 'password' | 'google' | 'both';
  hasLocalPassword?: boolean;
}

interface PendingAccountData extends Customer {
  password?: string;
  isGoogleAuth?: boolean;
  mode?: 'signin' | 'signup';
}

export default function AccountModal({
  isOpen,
  onClose,
  onCustomerChange,
  initialTab = 'signin',
}: AccountModalProps) {
  const { theme } = useTheme();
  const [activeView, setActiveView] = useState<ModalView>(initialTab);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [wishlistCount, setWishlistCount] = useState(0);

  // Sign-in / Register fields
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [state, setState] = useState('Lagos');
  const [city, setCity] = useState('Ikeja');
  const [isCustomCity, setIsCustomCity] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Forgot / Reset Password fields
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Validation & feedback
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [copiedVoucher, setCopiedVoucher] = useState<string | null>(null);
  const [showSetupPassword, setShowSetupPassword] = useState(false);
  const [setupPw, setSetupPw] = useState('');
  const [setupConfirmPw, setSetupConfirmPw] = useState('');
  const [isSettingUpPw, setIsSettingUpPw] = useState(false);

  // OTP Verification & Google Post-OTP Location Onboarding
  const [isOtpOpen, setIsOtpOpen] = useState(false);
  const [otpPurpose, setOtpPurpose] = useState<OtpPurpose>('register');
  const [otpAutoSend, setOtpAutoSend] = useState(true);
  const [otpTargetEmail, setOtpTargetEmail] = useState('');
  const [pendingCustomer, setPendingCustomer] = useState<PendingAccountData | null>(null);
  const [isCompletingOnboarding, setIsCompletingOnboarding] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errorMsg) {
      scrollToAlertBanner(cardRef.current);
    }
  }, [errorMsg]);

  const availableLgas = getLgasForState(state);
  const logoSrc =
    theme === 'dark'
      ? '/assets/brand/deen-drip-logo-white.png'
      : '/assets/brand/deen-drip-logo-black.png';

  const switchView = (next: ModalView) => {
    setActiveView(next);
    setFieldErrors({});
    setErrorMsg(null);
    setSuccessMsg(null);
    setInfoMsg(null);
  };

  // Official Google OAuth 2.0 redirect to accounts.google.com
  const handleGoogleAuth = (mode: 'signin' | 'signup' = 'signup') => {
    setErrorMsg(null);
    setIsGoogleLoading(true);
    const returnUrl = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
    window.location.href = `/api/auth/google?mode=${mode}&returnUrl=${encodeURIComponent(returnUrl)}`;
  };

  const finalizeSession = useCallback(
    (finalCust: Customer, message: string, autoClose = false) => {
      const normalized: Customer = {
        ...finalCust,
        fullName: finalCust.fullName || finalCust.name,
        name: finalCust.name || finalCust.fullName || 'Member',
      };
      setCustomer(normalized);
      setIsCompletingOnboarding(false);
      setPassword('');
      setConfirmPassword('');
      try {
        localStorage.setItem('deendrip_customer', JSON.stringify(normalized));
        window.dispatchEvent(
          new CustomEvent('deendrip:session-changed', { detail: { customer: normalized } })
        );
      } catch {}
      if (onCustomerChange) onCustomerChange(normalized.name);
      setInfoMsg(null);
      setSuccessMsg(message);
      setTimeout(() => {
        setSuccessMsg(null);
        if (autoClose) onClose();
      }, 1400);
    },
    [onClose, onCustomerChange]
  );

  // Sync initial tab when modal opens
  useEffect(() => {
    if (!isOpen) return;
    queueMicrotask(() => {
      setActiveView(initialTab);
      setFieldErrors({});
      setErrorMsg(null);
    });
  }, [isOpen, initialTab]);

  // Escape key closes modal when OTP is not open
  useEffect(() => {
    if (!isOpen || isOtpOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, isOtpOpen, onClose]);

  // Hydrate customer session from server HttpOnly cookie + localStorage
  useEffect(() => {
    if (!isOpen) return;
    queueMicrotask(() => {
      try {
        const stored = localStorage.getItem('deendrip_customer');
        if (stored) {
          const parsed = JSON.parse(stored);
          const displayName = parsed.name || parsed.fullName;
          if (parsed.email && displayName) {
            setCustomer({ ...parsed, name: displayName });
          }
        }
        const wishlist = JSON.parse(localStorage.getItem('deendrip_wishlist') || '[]');
        setWishlistCount(Array.isArray(wishlist) ? wishlist.length : 0);
      } catch {
        // ignore
      }
    });

    fetch('/api/customer/session', { cache: 'no-store', credentials: 'same-origin' })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data?.authenticated && data.customer) {
          const synced: Customer = {
            ...data.customer,
            name: data.customer.fullName || data.customer.username,
          };
          setCustomer(synced);
          try {
            localStorage.setItem('deendrip_customer', JSON.stringify(synced));
          } catch {}
          if (onCustomerChange) onCustomerChange(synced.name);
        } else if (data && data.authenticated === false) {
          setCustomer(null);
          try {
            localStorage.removeItem('deendrip_customer');
          } catch {}
          if (onCustomerChange) onCustomerChange(null);
        }
      })
      .catch(() => {});
  }, [isOpen, onCustomerChange]);

  // Handle Google OAuth return on non-checkout pages
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    if (window.location.pathname === '/checkout') return;

    const params = new URLSearchParams(window.location.search);
    const googleAuth = params.get('google_auth');
    const googleError = params.get('google_error');

    if (googleError) {
      window.history.replaceState(window.history.state ?? null, '', window.location.pathname);
      queueMicrotask(() => {
        if (googleError === 'access_denied') {
          setErrorMsg('Google sign-in was cancelled.');
        } else {
          setErrorMsg('Google sign-in is temporarily unavailable. Please sign in with your email.');
        }
      });
    } else if (googleAuth === 'active') {
      const cleanParams = new URLSearchParams(window.location.search);
      cleanParams.delete('google_auth');
      cleanParams.delete('onboarding');
      const nextUrl = cleanParams.toString()
        ? `${window.location.pathname}?${cleanParams.toString()}`
        : window.location.pathname;
      window.history.replaceState(window.history.state ?? null, '', nextUrl);

      fetch('/api/customer/session', { cache: 'no-store', credentials: 'same-origin' })
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (data?.authenticated && data.customer) {
            const c = data.customer;
            const hasLocation = Boolean(c.phone && c.streetAddress && c.city);
            if (!hasLocation) {
              setPendingCustomer({
                ...c,
                name: c.fullName,
                isGoogleAuth: true,
              });
              setName(c.fullName || '');
              setEmail(c.email || '');
              setPhone(c.phone || '');
              setStreetAddress(c.streetAddress || '');
              setState(c.state || 'Lagos');
              setCity(c.city || 'Ikeja');
              setIsCompletingOnboarding(true);
            } else {
              finalizeSession(
                { ...c, name: c.fullName },
                'Signed in with Google ✓',
                true
              );
            }
          }
        })
        .catch(() => {});
    } else if (googleAuth === 'verify') {
      window.history.replaceState(window.history.state ?? null, '', window.location.pathname);
      fetch('/api/auth/google/session')
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (data?.pending?.email) {
            const p = data.pending;
            setOtpTargetEmail(p.email);
            setOtpPurpose('google_login');
            setOtpAutoSend(!p.otpSent);
            setPendingCustomer({
              id: p.id,
              username: p.username,
              fullName: p.fullName,
              name: p.fullName,
              email: p.email,
              phone: p.phone || '',
              streetAddress: p.streetAddress || '',
              city: p.city || '',
              state: p.state || 'Lagos',
              isGoogleAuth: true,
              mode: p.mode,
            });
            setIsOtpOpen(true);
          }
        })
        .catch(() => {
          setErrorMsg('Failed to verify Google session. Please try again.');
        });
    }
  }, [isOpen, finalizeSession]);

  const handleOtpVerified = async (verifiedEmail: string, serverCustomer?: VerifiedCustomerPayload) => {
    setIsOtpOpen(false);

    // 1. Step-Up Login or Google OAuth (session cookie already issued by /api/customer/verify-otp)
    if (otpPurpose === 'step_up' && serverCustomer) {
      finalizeSession(
        { ...serverCustomer, name: serverCustomer.fullName },
        'Welcome back to Deen Drip! ✓',
        true
      );
      return;
    }

    if (otpPurpose === 'google_login' || pendingCustomer?.isGoogleAuth) {
      const custSource = serverCustomer || pendingCustomer;
      const hasLocation = Boolean(
        custSource?.phone && custSource?.streetAddress && custSource?.city
      );

      if (!hasLocation) {
        setName(custSource?.fullName || pendingCustomer?.name || '');
        setEmail(verifiedEmail);
        setPhone(custSource?.phone || '');
        setStreetAddress(custSource?.streetAddress || '');
        setState(custSource?.state || 'Lagos');
        setCity(custSource?.city || 'Ikeja');
        setIsCompletingOnboarding(true);
        return;
      }

      finalizeSession(
        {
          id: custSource?.id,
          username: custSource?.username,
          fullName: custSource?.fullName,
          name: custSource?.fullName || pendingCustomer?.name || 'Member',
          email: verifiedEmail,
          phone: custSource?.phone,
          streetAddress: custSource?.streetAddress,
          city: custSource?.city,
          state: custSource?.state,
        },
        'Signed in with Google! ✓',
        true
      );
      return;
    }

    // 2. First-time Email + Password Registration
    if (pendingCustomer?.password) {
      setIsSubmitting(true);
      try {
        const res = await fetch('/api/customer/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: pendingCustomer.username,
            fullName: pendingCustomer.name,
            email: verifiedEmail,
            phone: pendingCustomer.phone || '',
            streetAddress: pendingCustomer.streetAddress || '',
            city: pendingCustomer.city || '',
            state: pendingCustomer.state || 'Lagos',
            password: pendingCustomer.password,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.customer) {
          setErrorMsg(data?.error || 'Could not complete registration. Please try again.');
          return;
        }
        finalizeSession(
          { ...data.customer, name: data.customer.fullName },
          'Account verified and created! ✓'
        );
      } catch {
        setErrorMsg('Network error while creating your account. Please try again.');
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const errors: Record<string, string> = {};

    const phoneCheck = validatePhoneInput(phone);
    if (!phoneCheck.valid) errors.phone = phoneCheck.error || 'Enter a valid phone number.';
    if (streetAddress.trim().length < 3) errors.streetAddress = 'Enter your delivery street address.';
    if (city.trim().length < 2) errors.city = 'Select or enter your city / LGA.';

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      scrollToFirstFieldError(
        errors,
        [
          ['phone', 'onb-phone'],
          ['streetAddress', 'onb-street'],
          ['city', 'onb-city'],
        ],
        cardRef.current
      );
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/customer/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phoneCheck.normalized,
          streetAddress: streetAddress.trim(),
          city: city.trim(),
          state,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not save delivery details.');
        return;
      }

      const updatedCust: Customer = data?.customer
        ? { ...data.customer, name: data.customer.fullName }
        : {
          ...(pendingCustomer || {}),
          name: name || 'Member',
          fullName: name || 'Member',
          email,
          phone: phoneCheck.normalized,
          streetAddress: streetAddress.trim(),
          city: city.trim(),
          state,
        };

      finalizeSession(updatedCust, 'Welcome to Deen Drip! Profile complete. ✓');
    } catch {
      setErrorMsg('Network error saving profile. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const errors: Record<string, string> = {};

    if (!identifier.trim()) {
      errors.identifier = 'Enter your email address or username.';
    }
    if (!password) {
      errors.password = 'Enter your password.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      scrollToFirstFieldError(
        errors,
        [
          ['identifier', 'modal-signin-id'],
          ['password', 'modal-signin-pw'],
        ],
        cardRef.current
      );
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/customer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          rememberMe,
        }),
      });
      const data = await res.json().catch(() => null);

      // Step-up verification ONLY if suspicious activity + unrecognized device occurred
      if (data?.stepUpRequired && data.email) {
        setOtpTargetEmail(data.email);
        setOtpPurpose('step_up');
        setOtpAutoSend(true);
        setIsOtpOpen(true);
        return;
      }

      if (!res.ok || !data?.customer) {
        setErrorMsg(data?.error || 'Invalid email/username or password.');
        return;
      }

      finalizeSession(
        {
          ...data.customer,
          name: data.customer.fullName || data.customer.username,
        },
        'Welcome back to Deen Drip!',
        true
      );
    } catch {
      setErrorMsg('Network error. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const errors: Record<string, string> = {};

    if (name.trim().length < 2) {
      errors.name = 'Enter your full name.';
    }
    const userCheck = validateUsernameInput(username);
    if (!userCheck.valid) {
      errors.username = userCheck.error || 'Enter a valid username.';
    }
    const cleanMail = normalizeEmailInput(email);
    if (!isValidEmailAddress(cleanMail)) {
      errors.email = 'Enter a valid email address.';
    }
    const phoneCheck = validatePhoneInput(phone);
    if (!phoneCheck.valid) {
      errors.phone = phoneCheck.error || 'Enter a valid phone number.';
    }
    if (streetAddress.trim().length < 3) {
      errors.streetAddress = 'Enter your delivery street address.';
    }
    if (city.trim().length < 2) {
      errors.city = 'Select or enter your city / LGA.';
    }
    const pwCheck = evaluatePasswordStrength(password);
    if (!pwCheck.isValid) {
      errors.password = pwCheck.feedback || 'Choose a stronger password.';
    }
    if (password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      scrollToFirstFieldError(
        errors,
        [
          ['name', 'modal-reg-name'],
          ['username', 'modal-reg-username'],
          ['email', 'modal-reg-email'],
          ['phone', 'modal-reg-phone'],
          ['streetAddress', 'modal-reg-street'],
          ['city', 'modal-reg-city'],
          ['password', 'modal-reg-pw'],
          ['confirmPassword', 'modal-reg-conf'],
        ],
        cardRef.current
      );
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const checkRes = await fetch('/api/customer/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanMail,
          username: userCheck.normalized,
          password,
          purpose: 'register',
          checkOnly: true,
        }),
      });
      const checkData = await checkRes.json().catch(() => null);
      if (!checkRes.ok) {
        setErrorMsg(checkData?.error || 'Could not validate registration details.');
        return;
      }

      setOtpTargetEmail(cleanMail);
      setOtpPurpose('register');
      setOtpAutoSend(true);
      setPendingCustomer({
        username: userCheck.normalized,
        name: name.trim(),
        fullName: name.trim(),
        email: cleanMail,
        phone: phoneCheck.normalized,
        streetAddress: streetAddress.trim(),
        city: city.trim(),
        state,
        password,
      });
      setIsOtpOpen(true);
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanMail = normalizeEmailInput(resetEmail || identifier);
    if (!isValidEmailAddress(cleanMail)) {
      const fErr = { resetEmail: 'Enter a valid email address.' };
      setFieldErrors(fErr);
      scrollToFirstFieldError(fErr, [['resetEmail', 'forgot-email']], cardRef.current);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/customer/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanMail }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not process reset request.');
        return;
      }
      setResetEmail(cleanMail);
      setActiveView('reset');
      setSuccessMsg(null);
      setInfoMsg(
        data?.message || 'Password reset instructions have been sent to your email.'
      );
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const errors: Record<string, string> = {};

    if (!/^\d{6}$/.test(resetCode.trim())) {
      errors.resetCode = 'Enter the 6-digit code sent to your email.';
    }
    const pwCheck = evaluatePasswordStrength(newPassword);
    if (!pwCheck.isValid) {
      errors.newPassword = pwCheck.feedback || 'Choose a stronger password.';
    }
    if (newPassword !== confirmNewPassword) {
      errors.confirmNewPassword = 'Passwords do not match.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      scrollToFirstFieldError(
        errors,
        [
          ['resetCode', 'modal-reset-code'],
          ['newPassword', 'modal-new-pw'],
          ['confirmNewPassword', 'modal-conf-pw'],
        ],
        cardRef.current
      );
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/customer/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalizeEmailInput(resetEmail),
          code: resetCode.trim(),
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.error || 'Incorrect or expired reset code.');
        return;
      }

      setIdentifier(normalizeEmailInput(resetEmail));
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setActiveView('signin');
      setSuccessMsg('Password updated! Please sign in with your new password.');
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetupPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const pwCheck = evaluatePasswordStrength(setupPw);
    if (!pwCheck.isValid) {
      setErrorMsg(pwCheck.feedback || 'Please choose a stronger password.');
      return;
    }
    if (setupPw !== setupConfirmPw) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsSettingUpPw(true);
    try {
      const res = await fetch('/api/customer/setup-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: setupPw, confirmPassword: setupConfirmPw }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not configure password right now.');
        return;
      }
      if (customer) {
        const updated: Customer = {
          ...customer,
          authProvider: 'both',
          hasLocalPassword: true,
        };
        setCustomer(updated);
        try {
          localStorage.setItem('deendrip_customer', JSON.stringify(updated));
        } catch { }
      }
      setShowSetupPassword(false);
      setSetupPw('');
      setSetupConfirmPw('');
      setSuccessMsg(data?.message || 'Password added! You can now sign in with Google or email & password.');
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setIsSettingUpPw(false);
    }
  };

  const handleSignOut = async () => {
    setIsSubmitting(true);
    try {
      await fetch('/api/customer/session', { method: 'DELETE' });
    } catch { }
    setCustomer(null);
    setIsCompletingOnboarding(false);
    setShowSetupPassword(false);
    try {
      localStorage.removeItem('deendrip_customer');
      window.dispatchEvent(new CustomEvent('deendrip:session-changed', { detail: { customer: null } }));
    } catch { }
    if (onCustomerChange) onCustomerChange(null);
    setInfoMsg('Signed out cleanly across your sessions.');
    setSuccessMsg(null);
    setIsSubmitting(false);
    setTimeout(() => setInfoMsg(null), 1600);
  };

  const copyCode = (code: string) => {
    try {
      navigator.clipboard.writeText(code);
      setCopiedVoucher(code);
      setTimeout(() => setCopiedVoucher(null), 2000);
    } catch { }
  };

  if (!isOpen) return null;

  // REQUIREMENT: When receiving OTP, hide the underlying form completely — ONLY the OTP box is shown!
  if (isOtpOpen) {
    return (
      <OtpVerificationModal
        isOpen={isOtpOpen}
        email={otpTargetEmail}
        purpose={otpPurpose}
        autoSend={otpAutoSend}
        onVerified={handleOtpVerified}
        onClose={() => setIsOtpOpen(false)}
      />
    );
  }

  return (
    <div
      className={`${styles.overlay} ${isOpen ? styles.overlayOpen : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        ref={cardRef}
        className={`${styles.modalCard} ${activeView === 'register' && !customer ? styles.modalCardWide : ''
          }`}
        onClick={e => e.stopPropagation()}
      >
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close modal">
          ✕
        </button>

        {/* Deen Drip Official Brand Logo */}
        <div className={styles.logoHeader}>
          <Image
            src={logoSrc}
            alt="Deen Drip"
            width={116}
            height={32}
            style={{ height: '26px', width: 'auto', objectFit: 'contain' }}
            priority
          />
        </div>

        <div className={styles.modalHeader}>
          <h2 className={styles.title}>
            {customer
              ? 'My account'
              : isCompletingOnboarding
                ? 'Complete your profile'
                : activeView === 'signin'
                  ? 'Welcome back'
                  : activeView === 'register'
                    ? 'Create an account'
                    : activeView === 'forgot'
                      ? 'Forgot password?'
                      : 'Set new password'}
          </h2>
          {!customer && (
            <p className={styles.subtitle}>
              {isCompletingOnboarding
                ? 'Add your delivery phone and location to complete setup.'
                : activeView === 'signin'
                  ? 'Please enter your details'
                  : activeView === 'register'
                    ? 'Enter your details to join Deen Drip'
                    : activeView === 'forgot'
                      ? "Enter your email and we'll send you reset instructions."
                      : `Enter the 6-digit code sent to ${resetEmail}`}
            </p>
          )}
        </div>

        {errorMsg && (
          <div className={styles.errorBanner} role="alert">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className={styles.successBanner} role="status">
            {successMsg}
          </div>
        )}
        {infoMsg && (
          <div className={styles.neutralInfoBanner} role="status">
            <strong>Check your email:</strong> {infoMsg}{' '}
            {activeView === 'reset' && (
              <span style={{ display: 'block', marginTop: '0.25rem', color: 'var(--text-secondary)', fontSize: '0.74rem' }}>
                If it does not appear in a few minutes, check your spam folder or return to sign in.
              </span>
            )}
          </div>
        )}

        {customer ? (
          <div className={styles.profileCard}>
            <div className={styles.profileHero}>
              <div className={styles.avatar}>
                {customer.name.charAt(0).toUpperCase()}
              </div>
              <div className={styles.profileMeta}>
                <h3 className={styles.profileName}>{customer.name}</h3>
                <p className={styles.profileEmail}>{customer.email}</p>
                {customer.phone && <p className={styles.profilePhone}>{customer.phone}</p>}
                <span className={styles.verifiedBadge}>✓ Verified Member</span>
              </div>
            </div>

            <div className={styles.statsRow}>
              <Link href="/wishlist" onClick={onClose} className={styles.statBox}>
                <span className={styles.statNum}>{wishlistCount}</span>
                <span className={styles.statLabel}>Saved Items</span>
              </Link>
              <div className={styles.statBox}>
                <span className={styles.statNum}>2</span>
                <span className={styles.statLabel}>Active Vouchers</span>
              </div>
            </div>

            <div className={styles.infoSection}>
              <div className={styles.infoSectionHeader}>
                <span className={styles.infoSectionTitle}>Default Delivery Address</span>
              </div>
              {customer.streetAddress ? (
                <div className={styles.addressBox}>
                  <p>{customer.streetAddress}</p>
                  <p>
                    {customer.city}, {customer.state || 'Nigeria'}
                  </p>
                </div>
              ) : (
                <p className={styles.emptyNote}>
                  No address saved yet. You can set this during checkout.
                </p>
              )}
            </div>

            {customer.hasLocalPassword === false && (
              <div className={styles.securitySetupCard}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className={styles.infoSectionTitle}>Sign-In Security (Google)</span>
                  <button
                    type="button"
                    onClick={() => setShowSetupPassword(prev => !prev)}
                    className={styles.switchModeBtn}
                    style={{ marginLeft: 0, fontSize: '0.74rem' }}
                  >
                    {showSetupPassword ? 'Cancel' : 'Set up password'}
                  </button>
                </div>
                <p style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>
                  Your account was created using Google. You can continue signing in with Google or set up a password to also sign in using your email address.
                </p>
                {showSetupPassword && (
                  <form onSubmit={handleSetupPasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginTop: '0.25rem' }}>
                    <PasswordInput
                      id="setup-local-pw"
                      value={setupPw}
                      onChange={e => setSetupPw(e.target.value)}
                      placeholder="Create a strong password"
                      autoComplete="new-password"
                      required
                    />
                    <PasswordStrengthMeter password={setupPw} />
                    <PasswordInput
                      id="setup-local-pw-confirm"
                      value={setupConfirmPw}
                      onChange={e => setSetupConfirmPw(e.target.value)}
                      placeholder="Confirm password"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="submit"
                      disabled={isSettingUpPw}
                      className="btn btn-sky btn-sm"
                      style={{ width: '100%', justifyContent: 'center' }}
                    >
                      {isSettingUpPw ? 'Saving Password...' : 'Save Password & Enable Email Sign-In'}
                    </button>
                  </form>
                )}
              </div>
            )}

            <div className={styles.voucherSection}>
              <span className={styles.infoSectionTitle}>Your Active Member Vouchers</span>
              <div className={styles.voucherGrid}>
                <div className={styles.voucherCard} onClick={() => copyCode('DEEN10')}>
                  <div className={styles.voucherCode}>DEEN10</div>
                  <div className={styles.voucherDesc}>10% OFF on all items</div>
                  <button type="button" className={styles.voucherCopyBtn}>
                    {copiedVoucher === 'DEEN10' ? 'COPIED ✓' : 'TAP TO COPY'}
                  </button>
                </div>
                <div className={styles.voucherCard} onClick={() => copyCode('FREESHIP')}>
                  <div className={styles.voucherCode}>FREESHIP</div>
                  <div className={styles.voucherDesc}>Free Lagos delivery (₦120k+)</div>
                  <button type="button" className={styles.voucherCopyBtn}>
                    {copiedVoucher === 'FREESHIP' ? 'COPIED ✓' : 'TAP TO COPY'}
                  </button>
                </div>
              </div>
            </div>

            <div className={styles.profileActions}>
              <Link
                href="/shop"
                onClick={onClose}
                className="btn btn-sky btn-sm"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                Shop Latest AW-26 Drops →
              </Link>
              <Link
                href="/wishlist"
                onClick={onClose}
                className="btn btn-outline btn-sm"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                View Saved Items ({wishlistCount})
              </Link>
              <button type="button" onClick={handleSignOut} className={styles.signOutBtn}>
                Sign out
              </button>
            </div>
          </div>
        ) : isCompletingOnboarding ? (
          <form onSubmit={handleOnboardingSubmit} noValidate className={styles.form}>
            <div
              style={{
                padding: '0.65rem 0.85rem',
                borderRadius: '8px',
                backgroundColor: 'rgba(2, 132, 199, 0.08)',
                border: '1px solid rgba(2, 132, 199, 0.25)',
                fontSize: '0.79rem',
                lineHeight: 1.45,
              }}
            >
              <strong>✓ Verified:</strong> {name} ({email})
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="onb-phone">
                Phone / WhatsApp number
              </label>
              <input
                id="onb-phone"
                type="tel"
                required
                autoFocus
                value={phone}
                onChange={e => {
                  setPhone(e.target.value);
                  if (fieldErrors.phone) setFieldErrors(prev => ({ ...prev, phone: '' }));
                }}
                placeholder="+234 800 000 0000"
                className={`${styles.input} ${fieldErrors.phone ? styles.inputError : ''}`}
                autoComplete="tel"
              />
              {fieldErrors.phone && <p className={styles.fieldError}>{fieldErrors.phone}</p>}
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="onb-street">
                Street address
              </label>
              <input
                id="onb-street"
                type="text"
                required
                value={streetAddress}
                onChange={e => {
                  setStreetAddress(e.target.value);
                  if (fieldErrors.streetAddress)
                    setFieldErrors(prev => ({ ...prev, streetAddress: '' }));
                }}
                placeholder="House number, Street, Estate / Landmark"
                className={`${styles.input} ${fieldErrors.streetAddress ? styles.inputError : ''}`}
                autoComplete="street-address"
              />
              {fieldErrors.streetAddress && (
                <p className={styles.fieldError}>{fieldErrors.streetAddress}</p>
              )}
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="onb-state">
                  State
                </label>
                <select
                  id="onb-state"
                  value={state}
                  onChange={e => {
                    const nextState = e.target.value;
                    setState(nextState);
                    setIsCustomCity(false);
                    const lgas = getLgasForState(nextState);
                    setCity(lgas[0] || '');
                  }}
                  className={styles.input}
                >
                  {ALL_NIGERIAN_STATES.map(st => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.formGroup}>
                <div className={styles.labelRow}>
                  <label className={styles.label} htmlFor="onb-city">
                    City / LGA
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsCustomCity(prev => !prev)}
                    className={styles.miniModeBtn}
                  >
                    <svg
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {isCustomCity ? (
                        <>
                          <line x1="8" y1="6" x2="21" y2="6" />
                          <line x1="8" y1="12" x2="21" y2="12" />
                          <line x1="8" y1="18" x2="21" y2="18" />
                        </>
                      ) : (
                        <>
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </>
                      )}
                    </svg>
                    <span>{isCustomCity ? 'Pick LGA' : 'Manual'}</span>
                  </button>
                </div>

                {isCustomCity || availableLgas.length === 0 ? (
                  <input
                    id="onb-city"
                    type="text"
                    required
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    placeholder="e.g. Lekki, Ikeja"
                    className={`${styles.input} ${fieldErrors.city ? styles.inputError : ''}`}
                  />
                ) : (
                  <select
                    id="onb-city"
                    required
                    value={city}
                    onChange={e => {
                      if (e.target.value === '__custom__') {
                        setIsCustomCity(true);
                        setCity('');
                      } else {
                        setCity(e.target.value);
                      }
                    }}
                    className={styles.input}
                  >
                    <option value="">Select LGA...</option>
                    {availableLgas.map(lga => (
                      <option key={lga} value={lga}>
                        {lga}
                      </option>
                    ))}
                    <option value="__custom__">Other (Enter manually)</option>
                  </select>
                )}
                {fieldErrors.city && <p className={styles.fieldError}>{fieldErrors.city}</p>}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`btn btn-sky ${styles.submitBtn}`}
            >
              {isSubmitting ? 'Saving profile...' : 'Save location & continue'}
            </button>
          </form>
        ) : activeView === 'forgot' ? (
          <>
            <form onSubmit={handleForgotSubmit} noValidate className={styles.form}>
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="forgot-email">
                  Email address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  autoFocus
                  value={resetEmail}
                  onChange={e => {
                    setResetEmail(e.target.value);
                    if (fieldErrors.resetEmail) setFieldErrors({});
                  }}
                  placeholder="Enter your email"
                  className={`${styles.input} ${fieldErrors.resetEmail ? styles.inputError : ''}`}
                  autoComplete="email"
                />
                {fieldErrors.resetEmail && (
                  <p className={styles.fieldError}>{fieldErrors.resetEmail}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className={`btn btn-sky ${styles.submitBtn}`}
              >
                {isSubmitting ? 'Sending instructions...' : 'Send reset code'}
              </button>
            </form>

            <div className={styles.switchModeRow}>
              Remembered your password?
              <button
                type="button"
                onClick={() => switchView('signin')}
                className={styles.switchModeBtn}
              >
                Back to sign in
              </button>
            </div>
          </>
        ) : activeView === 'reset' ? (
          <>
            <form onSubmit={handleResetSubmit} noValidate className={styles.form}>
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="modal-reset-code">
                  6-digit reset code
                </label>
                <input
                  id="modal-reset-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  autoFocus
                  value={resetCode}
                  onChange={e => {
                    setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (fieldErrors.resetCode)
                      setFieldErrors(prev => ({ ...prev, resetCode: '' }));
                  }}
                  placeholder="Enter 6-digit code"
                  className={`${styles.input} ${fieldErrors.resetCode ? styles.inputError : ''}`}
                  style={{ letterSpacing: '0.2em', fontWeight: 700 }}
                  autoComplete="one-time-code"
                />
                {fieldErrors.resetCode && (
                  <p className={styles.fieldError}>{fieldErrors.resetCode}</p>
                )}
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="modal-new-pw">
                  New password
                </label>
                <PasswordInput
                  id="modal-new-pw"
                  required
                  value={newPassword}
                  onChange={e => {
                    setNewPassword(e.target.value);
                    if (fieldErrors.newPassword)
                      setFieldErrors(prev => ({ ...prev, newPassword: '' }));
                  }}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                />
                <PasswordStrengthMeter password={newPassword} />
                {fieldErrors.newPassword && (
                  <p className={styles.fieldError}>{fieldErrors.newPassword}</p>
                )}
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="modal-conf-pw">
                  Confirm new password
                </label>
                <PasswordInput
                  id="modal-conf-pw"
                  required
                  value={confirmNewPassword}
                  onChange={e => {
                    setConfirmNewPassword(e.target.value);
                    if (fieldErrors.confirmNewPassword)
                      setFieldErrors(prev => ({ ...prev, confirmNewPassword: '' }));
                  }}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                />
                {confirmNewPassword && confirmNewPassword !== newPassword && (
                  <p className={styles.fieldError}>Passwords do not match.</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className={`btn btn-sky ${styles.submitBtn}`}
              >
                {isSubmitting ? 'Updating password...' : 'Update password'}
              </button>
            </form>

            <div className={styles.switchModeRow}>
              <button
                type="button"
                onClick={() => switchView('signin')}
                className={styles.switchModeBtn}
              >
                ← Back to sign in
              </button>
            </div>
          </>
        ) : activeView === 'signin' ? (
          <>
            {/* EXACT REFERENCE LAYOUT: Credentials FIRST -> Remember & Forgot -> Blue Sign In -> Google Under */}
            <form onSubmit={handleSignIn} noValidate className={styles.form}>
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="modal-signin-id">
                  Email address
                </label>
                <input
                  id="modal-signin-id"
                  type="text"
                  required
                  value={identifier}
                  onChange={e => {
                    setIdentifier(e.target.value);
                    if (fieldErrors.identifier)
                      setFieldErrors(prev => ({ ...prev, identifier: '' }));
                  }}
                  placeholder="Enter your email or username"
                  className={`${styles.input} ${fieldErrors.identifier ? styles.inputError : ''}`}
                  autoComplete="username"
                />
                {fieldErrors.identifier && (
                  <p className={styles.fieldError}>{fieldErrors.identifier}</p>
                )}
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="modal-signin-pw">
                  Password
                </label>
                <PasswordInput
                  id="modal-signin-pw"
                  required
                  value={password}
                  onChange={e => {
                    setPassword(e.target.value);
                    if (fieldErrors.password)
                      setFieldErrors(prev => ({ ...prev, password: '' }));
                  }}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                />
                {fieldErrors.password && (
                  <p className={styles.fieldError}>{fieldErrors.password}</p>
                )}
              </div>

              <div className={styles.rememberForgotRow}>
                <label className={styles.rememberLabel}>
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={e => setRememberMe(e.target.checked)}
                    className={styles.checkbox}
                  />
                  <span>Remember for 30 days</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    if (identifier.includes('@')) setResetEmail(identifier.trim());
                    switchView('forgot');
                  }}
                  className={styles.forgotBtn}
                >
                  Forgot password
                </button>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className={`btn btn-sky ${styles.submitBtn}`}
              >
                {isSubmitting ? 'Signing in...' : 'Sign in'}
              </button>

              <GoogleAuthButton
                mode="signin"
                onClick={() => handleGoogleAuth('signin')}
                isLoading={isGoogleLoading}
              />
            </form>

            <div className={styles.switchModeRow}>
              Don&apos;t have an account?
              <button
                type="button"
                onClick={() => switchView('register')}
                className={styles.switchModeBtn}
              >
                Sign up
              </button>
            </div>

            <div className={styles.legalFooter}>
              <Link href="/privacy" onClick={onClose} className={styles.policyLink}>
                Privacy Policy
              </Link>{' '}
              ·{' '}
              <Link href="/terms" onClick={onClose} className={styles.policyLink}>
                Terms
              </Link>
            </div>
          </>
        ) : (
          <>
            {/* CREATE ACCOUNT VIEW: Form FIRST -> Blue Create Account -> Google Under */}
            <form onSubmit={handleRegister} noValidate className={styles.form}>
              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label className={styles.label} htmlFor="modal-reg-name">
                    Full name
                  </label>
                  <input
                    id="modal-reg-name"
                    type="text"
                    required
                    value={name}
                    onChange={e => {
                      setName(e.target.value);
                      if (fieldErrors.name) setFieldErrors(prev => ({ ...prev, name: '' }));
                    }}
                    placeholder="Tariq Al-Mansoor"
                    className={`${styles.input} ${fieldErrors.name ? styles.inputError : ''}`}
                    autoComplete="name"
                  />
                  {fieldErrors.name && <p className={styles.fieldError}>{fieldErrors.name}</p>}
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.label} htmlFor="modal-reg-username">
                    Username
                  </label>
                  <input
                    id="modal-reg-username"
                    type="text"
                    required
                    value={username}
                    onChange={e => {
                      setUsername(e.target.value);
                      if (fieldErrors.username)
                        setFieldErrors(prev => ({ ...prev, username: '' }));
                    }}
                    placeholder="tariq_deen"
                    className={`${styles.input} ${fieldErrors.username ? styles.inputError : ''}`}
                    autoComplete="username"
                  />
                  {fieldErrors.username && (
                    <p className={styles.fieldError}>{fieldErrors.username}</p>
                  )}
                </div>
              </div>

              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label className={styles.label} htmlFor="modal-reg-email">
                    Email address
                  </label>
                  <input
                    id="modal-reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={e => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) setFieldErrors(prev => ({ ...prev, email: '' }));
                    }}
                    placeholder="you@example.com"
                    className={`${styles.input} ${fieldErrors.email ? styles.inputError : ''}`}
                    autoComplete="email"
                  />
                  {fieldErrors.email && <p className={styles.fieldError}>{fieldErrors.email}</p>}
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.label} htmlFor="modal-reg-phone">
                    Phone / WhatsApp
                  </label>
                  <input
                    id="modal-reg-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={e => {
                      setPhone(e.target.value);
                      if (fieldErrors.phone) setFieldErrors(prev => ({ ...prev, phone: '' }));
                    }}
                    placeholder="0803 000 0000"
                    className={`${styles.input} ${fieldErrors.phone ? styles.inputError : ''}`}
                    autoComplete="tel"
                  />
                  {fieldErrors.phone && <p className={styles.fieldError}>{fieldErrors.phone}</p>}
                </div>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="modal-reg-street">
                  Delivery street address
                </label>
                <input
                  id="modal-reg-street"
                  type="text"
                  required
                  value={streetAddress}
                  onChange={e => {
                    setStreetAddress(e.target.value);
                    if (fieldErrors.streetAddress)
                      setFieldErrors(prev => ({ ...prev, streetAddress: '' }));
                  }}
                  placeholder="House number, Street, Estate / Landmark"
                  className={`${styles.input} ${fieldErrors.streetAddress ? styles.inputError : ''}`}
                  autoComplete="street-address"
                />
                {fieldErrors.streetAddress && (
                  <p className={styles.fieldError}>{fieldErrors.streetAddress}</p>
                )}
              </div>

              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label className={styles.label} htmlFor="modal-reg-state">
                    State
                  </label>
                  <select
                    id="modal-reg-state"
                    value={state}
                    onChange={e => {
                      const nextState = e.target.value;
                      setState(nextState);
                      setIsCustomCity(false);
                      const lgas = getLgasForState(nextState);
                      setCity(lgas[0] || '');
                    }}
                    className={styles.input}
                  >
                    {ALL_NIGERIAN_STATES.map(st => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.formGroup}>
                  <div className={styles.labelRow}>
                    <label className={styles.label} htmlFor="modal-reg-city">
                      City / LGA
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsCustomCity(prev => !prev)}
                      className={styles.miniModeBtn}
                    >
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {isCustomCity ? (
                          <>
                            <line x1="8" y1="6" x2="21" y2="6" />
                            <line x1="8" y1="12" x2="21" y2="12" />
                            <line x1="8" y1="18" x2="21" y2="18" />
                          </>
                        ) : (
                          <>
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                          </>
                        )}
                      </svg>
                      <span>{isCustomCity ? 'Pick LGA' : 'Manual'}</span>
                    </button>
                  </div>

                  {isCustomCity || availableLgas.length === 0 ? (
                    <input
                      id="modal-reg-city"
                      type="text"
                      required
                      value={city}
                      onChange={e => setCity(e.target.value)}
                      placeholder="e.g. Lekki, Ikeja"
                      className={`${styles.input} ${fieldErrors.city ? styles.inputError : ''}`}
                    />
                  ) : (
                    <select
                      id="modal-reg-city"
                      required
                      value={city}
                      onChange={e => {
                        if (e.target.value === '__custom__') {
                          setIsCustomCity(true);
                          setCity('');
                        } else {
                          setCity(e.target.value);
                        }
                      }}
                      className={styles.input}
                    >
                      {availableLgas.map(lga => (
                        <option key={lga} value={lga}>
                          {lga}
                        </option>
                      ))}
                      <option value="__custom__">Other (Enter manually)</option>
                    </select>
                  )}
                  {fieldErrors.city && <p className={styles.fieldError}>{fieldErrors.city}</p>}
                </div>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="modal-reg-pw">
                  Password
                </label>
                <PasswordInput
                  id="modal-reg-pw"
                  required
                  value={password}
                  onChange={e => {
                    setPassword(e.target.value);
                    if (fieldErrors.password)
                      setFieldErrors(prev => ({ ...prev, password: '' }));
                  }}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                />
                <PasswordStrengthMeter password={password} />
                {fieldErrors.password && (
                  <p className={styles.fieldError}>{fieldErrors.password}</p>
                )}
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="modal-reg-conf">
                  Confirm password
                </label>
                <PasswordInput
                  id="modal-reg-conf"
                  required
                  value={confirmPassword}
                  onChange={e => {
                    setConfirmPassword(e.target.value);
                    if (fieldErrors.confirmPassword)
                      setFieldErrors(prev => ({ ...prev, confirmPassword: '' }));
                  }}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                />
                {confirmPassword && confirmPassword !== password && (
                  <p className={styles.fieldError}>Passwords do not match.</p>
                )}
                {fieldErrors.confirmPassword && confirmPassword === password && (
                  <p className={styles.fieldError}>{fieldErrors.confirmPassword}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className={`btn btn-sky ${styles.submitBtn}`}
              >
                {isSubmitting ? 'Validating...' : 'Create account'}
              </button>

              <GoogleAuthButton
                mode="signup"
                onClick={() => handleGoogleAuth('signup')}
                isLoading={isGoogleLoading}
              />
            </form>

            <div className={styles.switchModeRow}>
              Already have an account?
              <button
                type="button"
                onClick={() => switchView('signin')}
                className={styles.switchModeBtn}
              >
                Sign in
              </button>
            </div>

            <div className={styles.legalFooter}>
              By signing up, you agree to our{' '}
              <Link href="/terms" onClick={onClose} className={styles.policyLink}>
                Terms
              </Link>{' '}
              &amp;{' '}
              <Link href="/privacy" onClick={onClose} className={styles.policyLink}>
                Privacy Policy
              </Link>
              .
            </div>
          </>
        )}
      </div>
    </div>
  );
}
