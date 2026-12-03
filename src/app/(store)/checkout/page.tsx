'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import Script from 'next/script';
import { useRouter } from 'next/navigation';
import { useCart } from '@/context/CartContext';
import { useTheme } from '@/context/ThemeContext';
import type { OtpPurpose } from '@/lib/auth';
import type { PaymentStatus } from '@/lib/types';
import { formatNaira } from '@/lib/formatters';
import {
  calculateOrderShipping,
  calculateCartTotalWeightKg,
  ALL_NIGERIAN_STATES,
} from '@/lib/shipping';
import { evaluatePromoCode } from '@/lib/promo';
import { launchPaystackInDeenDrip } from '@/lib/paystackClient';
import { scrollToAlertBanner, scrollToFirstFieldError } from '@/lib/scrollToError';
import {
  CardIconTile,
  BankTransferIconTile,
  OPayIconTile,
  UssdIconTile,
  VerveBadge,
  VisaBadge,
  MastercardBadge,
} from '@/components/PaymentMethodIcons';
import AddressAutocompleteInput from '@/components/AddressAutocompleteInput';
import PasswordInput from '@/components/PasswordInput';
import PasswordStrengthMeter from '@/components/PasswordStrengthMeter';
import GoogleAuthButton from '@/components/GoogleAuthButton';
import OtpVerificationModal, { VerifiedCustomerPayload } from '@/components/OtpVerificationModal';
import { getLgasForState } from '@/lib/nigeriaLgas';
import {
  evaluatePasswordStrength,
  isValidEmailAddress,
  normalizeEmailInput,
  validatePhoneInput,
  validateUsernameInput,
} from '@/lib/validation';
import styles from './checkout.module.css';

interface CustomerSession {
  id?: string;
  username?: string;
  fullName: string;
  email: string;
  phone: string;
  streetAddress: string;
  city: string;
  state: string;
}

interface PendingPaymentSession {
  orderReference: string;
  orderAccessToken: string;
  totalKobo: number;
  customerEmail: string;
  paymentStatus: PaymentStatus;
  paymentReference?: string | null;
  authorizationUrl?: string | null;
  accessCode?: string | null;
  draftSignature: string;
  createdAt: string;
}

const DRAFT_STORAGE_KEY = 'deendrip_checkout_draft_v2';
const PENDING_PAYMENT_KEY = 'deendrip_pending_payment_v1';
const FALLBACK_CHECKOUT_IMAGE = '/assets/brand/deen-drip-logo-black.png';

function safeCheckoutImage(raw: unknown): string {
  if (typeof raw !== 'string') return FALLBACK_CHECKOUT_IMAGE;
  const s = raw.trim();
  if (
    s.startsWith('/') ||
    s.startsWith('https://') ||
    s.startsWith('http://') ||
    s.startsWith('data:image/')
  ) {
    return s;
  }
  return FALLBACK_CHECKOUT_IMAGE;
}

function replaceCheckoutUrlCleanly(cleanPath: string) {
  if (typeof window === 'undefined') return;
  window.requestAnimationFrame(() => {
    try {
      // Preserve Next.js App Router internal history state (__NA & __PRIVATE_NEXTJS_INTERNALS_TREE)
      window.history.replaceState(window.history.state ?? null, '', cleanPath);
    } catch {}
  });
}

function broadcastCustomerSession(cust: CustomerSession | null) {
  if (typeof window === 'undefined') return;
  try {
    const payload = cust
      ? { ...cust, name: cust.fullName || cust.username || 'Member' }
      : null;
    window.dispatchEvent(
      new CustomEvent('deendrip:session-changed', { detail: { customer: payload } })
    );
  } catch {}
}

function getEstimatedTimeline(state: string, deliveryMethod: string = 'standard'): string {
  if (deliveryMethod === 'stockpile') return 'Hold up to 2 months (ship anytime)';
  if (deliveryMethod === 'pau_locker') return '1–3 days after next-day pickup';
  if (deliveryMethod === 'unlisted') return 'Timeline confirmed after checkout';
  const s = String(state || '').toLowerCase();
  if (s.includes('lagos')) return '24–72 hrs (Fri–Sun orders → Tuesday)';
  return '2–5 working days after courier pickup';
}

export default function CheckoutPage() {
  const router = useRouter();
  const { items, itemCount, subtotalKobo, updateQuantity, removeItem, clearCart, isHydrated } = useCart();
  const { theme } = useTheme();

  // Customer session & Auth Gate states
  const [customer, setCustomer] = useState<CustomerSession | null>(null);
  const [isSessionReady, setIsSessionReady] = useState(false);
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [isGuestCheckout, setIsGuestCheckout] = useState(false);
  const [authTab, setAuthTab] = useState<'signin' | 'register' | 'forgot' | 'reset'>('signin');

  // Auth form states
  const [authUsername, setAuthUsername] = useState('');
  const [authFullName, setAuthFullName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authAddress, setAuthAddress] = useState('');
  const [authCity, setAuthCity] = useState('Ikeja');
  const [authState, setAuthState] = useState('Lagos');
  const [isAuthCustomCity, setIsAuthCustomCity] = useState(false);
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Forgot / Reset Password states
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [checkoutErrors, setCheckoutErrors] = useState<Record<string, string>>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(false);

  // Checkout Contact & Shipping fields
  const [deliveryMode, setDeliveryMode] = useState<'saved' | 'new'>('saved');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [deliveryCity, setDeliveryCity] = useState('Ikeja');
  const [deliveryState, setDeliveryState] = useState('Lagos');
  const [deliveryMethod, setDeliveryMethod] = useState<
    'standard' | 'stockpile' | 'pau_locker' | 'unlisted'
  >('standard');
  const [isDeliveryCustomCity, setIsDeliveryCustomCity] = useState(false);

  // Promo & Payment method selection (Card, Bank transfer, OPay, USSD)
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [serverPromoResult, setServerPromoResult] = useState<ReturnType<typeof evaluatePromoCode> | null>(null);
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);
  const [liveStoreConfig, setLiveStoreConfig] = useState<{
    freeShippingThresholdKobo?: number;
    deliveryZones?: Array<{ id: string; feeKobo: number; freeThresholdKobo: number | null; isActive: boolean }>;
  } | null>(null);

  useEffect(() => {
    fetch('/api/store-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setLiveStoreConfig(d);
      })
      .catch(() => {});
  }, []);
  const [preferredChannel, setPreferredChannel] = useState<
    'card' | 'bank_transfer' | 'opay' | 'ussd'
  >('card');

  // Active Pending Payment Recovery state
  const [pendingPayment, setPendingPayment] = useState<PendingPaymentSession | null>(null);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [sessionIdemSeed] = useState(() =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 12)
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const submitLockRef = useRef(false);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollCountRef = useRef(0);
  const unmountedRef = useRef(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (authError || errorMessage) {
      scrollToAlertBanner();
    }
  }, [authError, errorMessage]);

  // OTP Verification (First-time Email+Password Sign-Up & Anomalous Step-Up Only)
  const [isOtpOpen, setIsOtpOpen] = useState(false);
  const [otpPurpose, setOtpPurpose] = useState<OtpPurpose>('register');
  const [otpAutoSend, setOtpAutoSend] = useState(true);
  const [otpTargetEmail, setOtpTargetEmail] = useState('');
  const [pendingCustomerData, setPendingCustomerData] = useState<Record<string, unknown> | null>(null);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const authLgas = getLgasForState(authState);
  const deliveryLgas = getLgasForState(deliveryState);

  const logoSrc =
    theme === 'dark'
      ? '/assets/brand/deen-drip-logo-white.png'
      : '/assets/brand/deen-drip-logo-black.png';

  const applySessionToCheckout = (session: CustomerSession, focusOnboarding = false) => {
    const cleanFullName = String(session.fullName || '').trim();
    const cleanEmail = String(session.email || '').trim();
    const cleanPhone = String(session.phone || '').trim();
    const cleanStreet = String(session.streetAddress || '').trim();
    const cleanCity = String(session.city || '').trim();
    const cleanState = String(session.state || 'Lagos').trim() || 'Lagos';

    const normalizedSession: CustomerSession = {
      id: session.id ? String(session.id) : undefined,
      username: session.username ? String(session.username) : undefined,
      fullName: cleanFullName || 'Valued Customer',
      email: cleanEmail,
      phone: cleanPhone,
      streetAddress: cleanStreet,
      city: cleanCity,
      state: cleanState,
    };

    setCustomer(normalizedSession);
    if (cleanFullName) {
      setCustomerName(prev => cleanFullName || prev);
    }
    if (cleanEmail) {
      setCustomerEmail(cleanEmail);
    }

    const hasSavedAddress = Boolean(cleanStreet && cleanCity && cleanPhone);
    if (hasSavedAddress) {
      setCustomerPhone(cleanPhone);
      setDeliveryAddress(cleanStreet);
      setDeliveryCity(cleanCity);
      setDeliveryState(cleanState);
      setDeliveryMode('saved');
    } else {
      if (cleanPhone) setCustomerPhone(cleanPhone);
      setDeliveryState(cleanState);
      setDeliveryCity(prev => (String(prev || '').trim() ? prev : 'Ikeja'));
      setDeliveryMode('new');
      if (focusOnboarding) {
        setTimeout(() => {
          const phoneEl = document.getElementById('phone');
          if (phoneEl) {
            phoneEl.focus();
            phoneEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 260);
      }
    }
  };

  useEffect(() => {
    unmountedRef.current = false;

    let focusOnboardingAfterGoogle = false;
    let awaitingGoogleCallbackSession = false;

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('google_auth') === 'active') {
        awaitingGoogleCallbackSession = true;
        focusOnboardingAfterGoogle = params.get('onboarding') === '1';
      }
    }

    queueMicrotask(() => {
      if (unmountedRef.current) return;

      try {
        const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (savedDraft) {
          const d = JSON.parse(savedDraft);
          if (d && typeof d === 'object') {
            if (typeof d.customerName === 'string' && d.customerName) setCustomerName(d.customerName);
            if (typeof d.customerEmail === 'string' && d.customerEmail) setCustomerEmail(d.customerEmail);
            if (typeof d.customerPhone === 'string' && d.customerPhone) setCustomerPhone(d.customerPhone);
            if (typeof d.deliveryAddress === 'string' && d.deliveryAddress) setDeliveryAddress(d.deliveryAddress);
            if (typeof d.deliveryLandmark === 'string' && d.deliveryLandmark) setDeliveryLandmark(d.deliveryLandmark);
            if (typeof d.deliveryCity === 'string' && d.deliveryCity) setDeliveryCity(d.deliveryCity);
            if (typeof d.deliveryState === 'string' && d.deliveryState) setDeliveryState(d.deliveryState);
            if (
              d.deliveryMethod === 'standard' ||
              d.deliveryMethod === 'stockpile' ||
              d.deliveryMethod === 'pau_locker' ||
              d.deliveryMethod === 'unlisted'
            ) {
              setDeliveryMethod(d.deliveryMethod);
            }
            if (typeof d.appliedPromoCode === 'string' && d.appliedPromoCode) {
              setAppliedPromoCode(d.appliedPromoCode);
              setPromoInput(d.appliedPromoCode);
            }
            if (
              d.preferredChannel === 'card' ||
              d.preferredChannel === 'bank_transfer' ||
              d.preferredChannel === 'opay' ||
              d.preferredChannel === 'ussd'
            ) {
              setPreferredChannel(d.preferredChannel);
            }
            if (d.isGuestCheckout === true) setIsGuestCheckout(true);
          }
        }
      } catch {}

      try {
        const rawPending = localStorage.getItem(PENDING_PAYMENT_KEY);
        if (rawPending) {
          const parsedPending = JSON.parse(rawPending) as PendingPaymentSession;
          const ageMs = Date.now() - new Date(parsedPending?.createdAt || 0).getTime();
          if (
            parsedPending?.orderReference &&
            parsedPending?.orderAccessToken &&
            ageMs < 2 * 60 * 60 * 1000
          ) {
            setPendingPayment(parsedPending);
            setIsGuestCheckout(true);
          } else {
            localStorage.removeItem(PENDING_PAYMENT_KEY);
          }
        }
      } catch {}

      let hydratedLocalCustomer = false;
      try {
        const stored = localStorage.getItem('deendrip_customer');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed.email === 'string' && parsed.email) {
            hydratedLocalCustomer = true;
            applySessionToCheckout({
              id: parsed.id ? String(parsed.id) : undefined,
              username: String(parsed.username || parsed.email.split('@')[0]),
              fullName: String(parsed.fullName || parsed.name || 'Valued Customer'),
              email: String(parsed.email),
              phone: String(parsed.phone || ''),
              streetAddress: String(parsed.streetAddress || ''),
              city: String(parsed.city || ''),
              state: String(parsed.state || 'Lagos'),
            });
          }
        }
      } catch {}

      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const googleAuth = params.get('google_auth');
        const googleError = params.get('google_error');

        if (googleError) {
          replaceCheckoutUrlCleanly(window.location.pathname);
          if (googleError === 'access_denied') {
            setAuthError('Google sign-in was cancelled.');
          } else {
            setAuthError('Google sign-in is temporarily unavailable. Please sign in with your email.');
          }
        } else if (googleAuth === 'active') {
          replaceCheckoutUrlCleanly(window.location.pathname);
        }
      }

      if (!awaitingGoogleCallbackSession || hydratedLocalCustomer) {
        setIsSessionReady(true);
      }
    });

    fetch('/api/customer/session', {
      cache: 'no-store',
      credentials: 'same-origin',
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (unmountedRef.current) return;
        if (data?.authenticated && data.customer) {
          const srv: CustomerSession = {
            id: data.customer.id ? String(data.customer.id) : undefined,
            username: String(data.customer.username || ''),
            fullName: String(data.customer.fullName || 'Valued Customer'),
            email: String(data.customer.email || ''),
            phone: String(data.customer.phone || ''),
            streetAddress: String(data.customer.streetAddress || ''),
            city: String(data.customer.city || ''),
            state: String(data.customer.state || 'Lagos'),
          };
          applySessionToCheckout(srv, focusOnboardingAfterGoogle);
          try {
            localStorage.setItem(
              'deendrip_customer',
              JSON.stringify({ ...srv, name: srv.fullName })
            );
          } catch {}
          broadcastCustomerSession(srv);
        } else if (data && data.authenticated === false) {
          setCustomer(null);
          try {
            localStorage.removeItem('deendrip_customer');
          } catch {}
          broadcastCustomerSession(null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!unmountedRef.current) {
          setIsSessionReady(true);
        }
      });

    return () => {
      unmountedRef.current = true;
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          customerName,
          customerEmail,
          customerPhone,
          deliveryAddress,
          deliveryLandmark,
          deliveryCity,
          deliveryState,
          deliveryMethod,
          appliedPromoCode,
          preferredChannel,
          isGuestCheckout,
        })
      );
    } catch {}
  }, [
    customerName,
    customerEmail,
    customerPhone,
    deliveryAddress,
    deliveryLandmark,
    deliveryCity,
    deliveryState,
    deliveryMethod,
    appliedPromoCode,
    preferredChannel,
    isGuestCheckout,
  ]);

  const totalWeightKg = calculateCartTotalWeightKg(items);
  const fallbackPromoPreview = evaluatePromoCode({
    code: appliedPromoCode,
    subtotalKobo,
    deliveryState,
  });
  const promoPreview =
    appliedPromoCode && serverPromoResult && serverPromoResult.normalizedCode === appliedPromoCode
      ? serverPromoResult
      : fallbackPromoPreview;

  const safeDeliveryState = String(deliveryState || 'Lagos');
  const safeDeliveryCity = String(deliveryCity || '');
  const safeDeliveryAddress = String(deliveryAddress || '');

  const shippingResult = calculateOrderShipping({
    state: safeDeliveryState,
    city: safeDeliveryCity,
    address: safeDeliveryAddress,
    subtotalKobo,
    totalWeightKg,
    deliveryMethod,
    freeLagosThresholdKobo: liveStoreConfig?.freeShippingThresholdKobo,
    dynamicZones: liveStoreConfig?.deliveryZones,
  });

  const deliveryFeeKobo =
    promoPreview.valid && promoPreview.freeLagosShipping && deliveryMethod !== 'pau_locker'
      ? 0
      : shippingResult.deliveryFeeKobo;
  const discountKobo = promoPreview.valid
    ? Math.min(promoPreview.discountKobo, subtotalKobo)
    : 0;
  const totalKobo = Math.max(10000, subtotalKobo - discountKobo + deliveryFeeKobo);

  const currentDraftSignature = JSON.stringify({
    items: items.map(i => `${i.variantId}:${i.quantity}`).sort(),
    email: normalizeEmailInput(customerEmail),
    state: safeDeliveryState,
    city: safeDeliveryCity.trim().toLowerCase(),
    addr: safeDeliveryAddress.trim().toLowerCase(),
    method: deliveryMethod,
    promo: appliedPromoCode || '',
    totalKobo,
  });

  const pollPendingOrderOnce = async (
    targetPending: PendingPaymentSession,
    manual = false
  ): Promise<boolean> => {
    if (manual) setIsCheckingStatus(true);
    try {
      const qs = new URLSearchParams({
        orderReference: targetPending.orderReference,
        token: targetPending.orderAccessToken,
      });
      const res = await fetch(`/api/payment/status?${qs.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || unmountedRef.current) return false;

      if (data.message) setRecoveryMessage(data.message);

      if (data.paymentStatus === 'paid') {
        try {
          localStorage.removeItem(PENDING_PAYMENT_KEY);
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        } catch {}
        clearCart();
        router.push(
          `/order/${encodeURIComponent(targetPending.orderReference)}?token=${encodeURIComponent(
            targetPending.orderAccessToken
          )}`
        );
        return true;
      }

      if (data.paymentStatus === 'cancelled' || data.paymentStatus === 'expired') {
        try {
          localStorage.removeItem(PENDING_PAYMENT_KEY);
        } catch {}
        setPendingPayment(null);
        setRecoveryMessage(null);
        return true;
      }

      setPendingPayment(prev =>
        prev && prev.orderReference === targetPending.orderReference
          ? {
              ...prev,
              paymentStatus: data.paymentStatus || prev.paymentStatus,
              paymentReference: data.paymentReference || prev.paymentReference,
              authorizationUrl: data.authorizationUrl || prev.authorizationUrl,
              accessCode: data.accessCode || prev.accessCode,
            }
          : prev
      );

      return Boolean(data.terminal);
    } catch {
      if (manual) {
        setRecoveryMessage('Brief connection issue checking status. Please tap Check status again.');
      }
      return false;
    } finally {
      if (manual && !unmountedRef.current) setIsCheckingStatus(false);
    }
  };

  useEffect(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    if (
      !pendingPayment ||
      ['paid', 'cancelled', 'expired', 'refunded'].includes(pendingPayment.paymentStatus)
    ) {
      return;
    }

    pollCountRef.current = 0;

    const scheduleNext = () => {
      if (unmountedRef.current || pollCountRef.current >= 20) return;
      const attempt = pollCountRef.current;
      const delay = attempt < 3 ? 4500 : attempt < 8 ? 8000 : 14000;

      pollTimerRef.current = setTimeout(async () => {
        pollCountRef.current += 1;
        const finished = await pollPendingOrderOnce(pendingPayment, false);
        if (!finished && !unmountedRef.current) {
          scheduleNext();
        }
      }, delay);
    };

    scheduleNext();

    return () => {
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [pendingPayment?.orderReference, pendingPayment?.paymentStatus]);

  // Clear stale pendingPayment automatically if user changed cart items after a previous attempt
  // MUST sit above all early returns so React Hook call order never varies across renders!
  useEffect(() => {
    if (
      pendingPayment &&
      items.length > 0 &&
      pendingPayment.draftSignature &&
      pendingPayment.draftSignature !== currentDraftSignature &&
      pendingPayment.paymentStatus !== 'processing'
    ) {
      queueMicrotask(() => {
        if (unmountedRef.current) return;
        try {
          localStorage.removeItem(PENDING_PAYMENT_KEY);
        } catch {}
        setPendingPayment(null);
        setRecoveryMessage(null);
      });
    }
  }, [currentDraftSignature, items.length, pendingPayment]);

  if (!isHydrated || !isSessionReady) {
    return (
      <div key="dd-checkout-hydrating" className={styles.pageRoot}>
        <div className={styles.innerWrapper}>
          <div
            style={{
              maxWidth: '480px',
              margin: '2.5rem auto',
              padding: '2.25rem 1.75rem',
              borderRadius: '14px',
              border: '1px solid var(--border-light)',
              backgroundColor: 'var(--bg-card)',
              textAlign: 'center',
            }}
            className="dd-section-enter"
          >
            <div style={{ display: 'inline-flex', marginBottom: '0.9rem' }}>
              <span className="dd-spinner" style={{ width: '24px', height: '24px', borderWidth: '2.5px' }} />
            </div>
            <p
              style={{
                fontSize: '0.88rem',
                fontWeight: 700,
                color: 'var(--text-primary)',
                marginBottom: '0.25rem',
              }}
            >
              Preparing your checkout...
            </p>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0 }}>
              Syncing your bag &amp; saved delivery details
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0 && !isOtpOpen && !pendingPayment) {
    return (
      <div key="dd-checkout-empty" className={styles.emptyContainer}>
        <div className={styles.emptyBox}>
          <h1 className={styles.emptyTitle}>Your shopping bag is empty</h1>
          <p className={styles.emptyText}>
            Add pieces from the collection to continue to checkout.
          </p>
          <Link href="/shop" className="btn btn-primary">
            Continue shopping
          </Link>
        </div>
      </div>
    );
  }

  const switchAuthTab = (next: 'signin' | 'register' | 'forgot' | 'reset') => {
    setAuthTab(next);
    setFieldErrors({});
    setAuthError(null);
    setAuthSuccess(null);
  };

  const handleGoogleAuth = (mode: 'signin' | 'signup' = 'signin') => {
    setAuthError(null);
    setIsGoogleLoading(true);
    window.location.href = `/api/auth/google?mode=${mode}&returnUrl=%2Fcheckout`;
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
    const errors: Record<string, string> = {};

    if (!authEmail.trim()) errors.loginId = 'Enter your email address or username.';
    if (!authPassword) errors.loginPw = 'Enter your password.';
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      scrollToFirstFieldError(errors, [
        ['loginId', 'login-id'],
        ['loginPw', 'login-pass'],
      ]);
      return;
    }

    setFieldErrors({});
    setIsAuthLoading(true);
    try {
      const res = await fetch('/api/customer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: authEmail.trim(),
          password: authPassword,
          rememberMe,
        }),
      });

      const data = await res.json().catch(() => null);
      if (data?.stepUpRequired && data.email) {
        setOtpTargetEmail(data.email);
        setOtpPurpose('step_up');
        setOtpAutoSend(true);
        setIsOtpOpen(true);
        return;
      }

      if (!res.ok || !data?.customer) {
        throw new Error(data?.error || 'Invalid email/username or password.');
      }

      const loggedCustomer: CustomerSession = data.customer;
      try {
        localStorage.setItem(
          'deendrip_customer',
          JSON.stringify({ ...loggedCustomer, name: loggedCustomer.fullName })
        );
      } catch {}
      broadcastCustomerSession(loggedCustomer);
      applySessionToCheckout(loggedCustomer);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleOtpVerified = async (
    verifiedEmail: string,
    serverCustomer?: VerifiedCustomerPayload
  ) => {
    setIsOtpOpen(false);

    if (otpPurpose === 'step_up' && serverCustomer) {
      try {
        localStorage.setItem(
          'deendrip_customer',
          JSON.stringify({ ...serverCustomer, name: serverCustomer.fullName })
        );
      } catch {}
      broadcastCustomerSession(serverCustomer);
      applySessionToCheckout(serverCustomer);
      return;
    }

    const data = pendingCustomerData || {};
    if (data.password) {
      setIsAuthLoading(true);
      try {
        const regRes = await fetch('/api/customer/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...data,
            email: verifiedEmail,
          }),
        });
        const regJson = await regRes.json().catch(() => null);
        if (!regRes.ok || !regJson?.customer) {
          setAuthError(regJson?.error || 'Could not complete account registration.');
          return;
        }

        const registered: CustomerSession = regJson.customer;
        try {
          localStorage.setItem(
            'deendrip_customer',
            JSON.stringify({ ...registered, name: registered.fullName })
          );
        } catch {}
        broadcastCustomerSession(registered);
        applySessionToCheckout(registered);
      } catch {
        setAuthError('Network error while creating your account. Please try again.');
      } finally {
        setIsAuthLoading(false);
      }
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
    const errors: Record<string, string> = {};

    const userCheck = validateUsernameInput(authUsername);
    if (!userCheck.valid) errors.username = userCheck.error || 'Enter a valid username.';
    if (authFullName.trim().length < 2) errors.fullName = 'Enter your full name.';
    const cleanMail = normalizeEmailInput(authEmail);
    if (!isValidEmailAddress(cleanMail)) errors.email = 'Enter a valid email address.';
    const phoneCheck = validatePhoneInput(authPhone);
    if (!phoneCheck.valid) errors.phone = phoneCheck.error || 'Enter a valid phone number.';
    if (authAddress.trim().length < 3) errors.address = 'Enter your delivery street address.';
    if (authCity.trim().length < 2) errors.city = 'Select or enter your city / LGA.';

    const pwCheck = evaluatePasswordStrength(authPassword);
    if (!pwCheck.isValid) {
      errors.password = pwCheck.feedback || 'Choose a stronger password.';
    }
    if (authPassword !== authConfirmPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      scrollToFirstFieldError(errors, [
        ['fullName', 'reg-name'],
        ['username', 'reg-username'],
        ['email', 'reg-email'],
        ['phone', 'reg-phone'],
        ['address', 'reg-address'],
        ['city', 'reg-city'],
        ['password', 'reg-pass'],
        ['confirmPassword', 'reg-conf'],
      ]);
      return;
    }

    setFieldErrors({});
    setIsAuthLoading(true);
    try {
      const checkRes = await fetch('/api/customer/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanMail,
          username: userCheck.normalized,
          password: authPassword,
          purpose: 'register',
          checkOnly: true,
        }),
      });
      const checkData = await checkRes.json().catch(() => null);
      if (!checkRes.ok) {
        setAuthError(checkData?.error || 'Could not validate account details.');
        return;
      }

      setOtpTargetEmail(cleanMail);
      setOtpPurpose('register');
      setOtpAutoSend(true);
      setPendingCustomerData({
        username: userCheck.normalized,
        fullName: authFullName.trim(),
        email: cleanMail,
        phone: phoneCheck.normalized,
        streetAddress: authAddress.trim(),
        city: authCity.trim(),
        state: authState,
        password: authPassword,
      });
      setIsOtpOpen(true);
    } catch {
      setAuthError('Network error validating account details. Please try again.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleCheckoutForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleanMail = normalizeEmailInput(resetEmail || authEmail);
    if (!isValidEmailAddress(cleanMail)) {
      const fErr = { resetEmail: 'Enter a valid email address.' };
      setFieldErrors(fErr);
      scrollToFirstFieldError(fErr, [['resetEmail', 'chk-forgot-email']]);
      return;
    }
    setFieldErrors({});
    setIsAuthLoading(true);
    try {
      const res = await fetch('/api/customer/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanMail }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAuthError(data?.error || 'Could not process reset request.');
        return;
      }
      setResetEmail(cleanMail);
      setAuthTab('reset');
      setAuthSuccess(
        data?.message || 'If an account exists for that email, reset instructions have been sent.'
      );
    } catch {
      setAuthError('Network error. Please try again.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleCheckoutResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const errors: Record<string, string> = {};
    if (!/^\d{6}$/.test(resetCode.trim())) {
      errors.resetCode = 'Enter the 6-digit code sent to your email.';
    }
    const pwCheck = evaluatePasswordStrength(newResetPassword);
    if (!pwCheck.isValid) {
      errors.newResetPassword = pwCheck.feedback || 'Choose a stronger password.';
    }
    if (newResetPassword !== confirmResetPassword) {
      errors.confirmResetPassword = 'Passwords do not match.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      scrollToFirstFieldError(errors, [
        ['resetCode', 'chk-reset-code'],
        ['newResetPassword', 'chk-reset-pw'],
        ['confirmResetPassword', 'chk-reset-conf'],
      ]);
      return;
    }
    setFieldErrors({});
    setIsAuthLoading(true);
    try {
      const res = await fetch('/api/customer/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalizeEmailInput(resetEmail),
          code: resetCode.trim(),
          newPassword: newResetPassword,
          confirmPassword: confirmResetPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAuthError(data?.error || 'Incorrect or expired reset code.');
        return;
      }
      setAuthEmail(normalizeEmailInput(resetEmail));
      setResetCode('');
      setNewResetPassword('');
      setConfirmResetPassword('');
      setAuthTab('signin');
      setAuthSuccess('Password updated! Please sign in with your new password.');
    } catch {
      setAuthError('Network error. Please try again.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleApplyPromo = async () => {
    setPromoFeedback(null);
    const candidate = promoInput.trim().toUpperCase();
    if (!candidate) {
      setAppliedPromoCode(null);
      setServerPromoResult(null);
      return;
    }
    setIsApplyingPromo(true);
    try {
      const apiRes = await fetch('/api/promotions/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: candidate,
          subtotalKobo,
          deliveryState: safeDeliveryState,
          customerEmail,
        }),
      });
      const res = await apiRes.json();
      if (!res?.valid) {
        setAppliedPromoCode(null);
        setServerPromoResult(null);
        setPromoFeedback(res?.error || 'Promo code is not valid for this bag.');
        return;
      }
      setAppliedPromoCode(res.normalizedCode);
      setServerPromoResult(res);
      setPromoFeedback(null);
    } catch {
      const res = evaluatePromoCode({ code: candidate, subtotalKobo, deliveryState: safeDeliveryState });
      if (!res.valid) {
        setAppliedPromoCode(null);
        setServerPromoResult(null);
        setPromoFeedback(res.error || 'Promo code is not valid for this bag.');
        return;
      }
      setAppliedPromoCode(res.normalizedCode);
      setServerPromoResult(res);
    } finally {
      setIsApplyingPromo(false);
    }
  };

  // Opens Paystack's inline frame right inside Deen Drip (works seamlessly on localhost & production!)
  const openPaystackModalInPage = async (params: {
    orderReference: string;
    orderAccessToken: string;
    paymentReference: string;
    accessCode?: string | null;
    authorizationUrl: string;
  }) => {
    await launchPaystackInDeenDrip({
      accessCode: params.accessCode,
      authorizationUrl: params.authorizationUrl,
      onOpened: () => {
        setIsSubmitting(false);
        submitLockRef.current = false;
      },
      onSuccess: async returnedRef => {
        setIsSubmitting(true);
        setRecoveryMessage('Verifying payment confirmation...');
        try {
          const verifyRes = await fetch('/api/payment/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderReference: params.orderReference,
              paymentReference: returnedRef || params.paymentReference,
              accessToken: params.orderAccessToken,
            }),
          });

          const verifyData = await verifyRes.json().catch(() => null);

          if (verifyRes.status === 200 && verifyData?.status === 'paid') {
            try {
              localStorage.removeItem(PENDING_PAYMENT_KEY);
              localStorage.removeItem(DRAFT_STORAGE_KEY);
            } catch {}
            clearCart();
            router.push(
              `/order/${encodeURIComponent(params.orderReference)}?token=${encodeURIComponent(
                params.orderAccessToken
              )}`
            );
            return;
          }

          if (verifyRes.status === 202) {
            setPendingPayment(prev =>
              prev
                ? {
                    ...prev,
                    paymentStatus: (verifyData?.paymentStatus as PaymentStatus) || 'processing',
                    paymentReference: returnedRef || params.paymentReference,
                  }
                : null
            );
            setRecoveryMessage(
              verifyData?.message ||
                'Your bank transfer is being confirmed by Paystack. Checking automatically...'
            );
            setIsSubmitting(false);
            submitLockRef.current = false;
            return;
          }

          setRecoveryMessage(
            verifyData?.error ||
              'Payment could not be verified yet. Tap Check status or Retry below.'
          );
          setIsSubmitting(false);
          submitLockRef.current = false;
        } catch {
          setRecoveryMessage(
            'Connection interrupted while verifying. Do not pay twice — tap Check status below.'
          );
          setIsSubmitting(false);
          submitLockRef.current = false;
        }
      },
      onCancel: () => {
        setIsSubmitting(false);
        submitLockRef.current = false;
        setRecoveryMessage(
          'Payment window closed. If you made a bank transfer, we are checking automatically — or tap Resume payment.'
        );
        setPendingPayment(curr => {
          if (curr) void pollPendingOrderOnce(curr, false);
          return curr;
        });
      },
      onError: msg => {
        setIsSubmitting(false);
        submitLockRef.current = false;
        setErrorMessage(msg);
      },
    });
  };

  const handleResumeOrRetryPayment = async (forceNewAttempt: boolean) => {
    if (!pendingPayment || submitLockRef.current) return;
    submitLockRef.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const initRes = await fetch('/api/payment/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReference: pendingPayment.orderReference,
          accessToken: pendingPayment.orderAccessToken,
          preferredChannel,
          forceNewAttempt,
        }),
      });

      const initData = await initRes.json().catch(() => null);

      if (initData?.alreadyPaid) {
        try {
          localStorage.removeItem(PENDING_PAYMENT_KEY);
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        } catch {}
        clearCart();
        router.push(
          `/order/${encodeURIComponent(
            pendingPayment.orderReference
          )}?token=${encodeURIComponent(pendingPayment.orderAccessToken)}`
        );
        return;
      }

      if (initData?.alreadyProcessing) {
        setPendingPayment(prev =>
          prev ? { ...prev, paymentStatus: 'processing' } : null
        );
        setRecoveryMessage(
          initData.message ||
            'Your transfer is currently processing. No duplicate payment was started.'
        );
        setIsSubmitting(false);
        submitLockRef.current = false;
        return;
      }

      if (!initRes.ok || !initData?.authorizationUrl) {
        setErrorMessage(
          initData?.error || 'Could not connect to Paystack right now. Please try again.'
        );
        setIsSubmitting(false);
        submitLockRef.current = false;
        return;
      }

      const updatedPending: PendingPaymentSession = {
        ...pendingPayment,
        paymentReference: initData.reference,
        authorizationUrl: initData.authorizationUrl,
        accessCode: initData.accessCode || null,
      };
      setPendingPayment(updatedPending);
      try {
        localStorage.setItem(PENDING_PAYMENT_KEY, JSON.stringify(updatedPending));
      } catch {}

      await openPaystackModalInPage({
        orderReference: updatedPending.orderReference,
        orderAccessToken: updatedPending.orderAccessToken,
        paymentReference: initData.reference,
        accessCode: initData.accessCode,
        authorizationUrl: initData.authorizationUrl,
      });
    } catch {
      setErrorMessage('Network error connecting to Paystack. Your order is saved — please retry.');
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const handleCancelPendingToEdit = async () => {
    if (!pendingPayment) return;
    setIsCheckingStatus(true);
    try {
      const res = await fetch('/api/payment/status', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReference: pendingPayment.orderReference,
          accessToken: pendingPayment.orderAccessToken,
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.alreadyPaid) {
        clearCart();
        router.push(
          `/order/${encodeURIComponent(
            pendingPayment.orderReference
          )}?token=${encodeURIComponent(pendingPayment.orderAccessToken)}`
        );
        return;
      }
      if (!res.ok) {
        setRecoveryMessage(
          data?.error || 'Cannot cancel while a payment is actively processing.'
        );
        return;
      }
      try {
        localStorage.removeItem(PENDING_PAYMENT_KEY);
      } catch {}
      setPendingPayment(null);
      setRecoveryMessage(null);
    } catch {
      setRecoveryMessage('Could not reach server. Please try again.');
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handlePaymentSubmit = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) e.preventDefault();
    if (submitLockRef.current) return;

    setErrorMessage(null);
    const errs: Record<string, string> = {};

    const cleanName = customerName.trim();
    if (cleanName.length < 2) errs.name = 'Please enter your full name.';

    const cleanMail = normalizeEmailInput(customerEmail);
    if (!isValidEmailAddress(cleanMail)) errs.email = 'Please enter a valid email address.';

    const phoneValidation = validatePhoneInput(customerPhone);
    if (!phoneValidation.valid) {
      errs.phone = phoneValidation.error || 'Enter a valid Nigerian phone number.';
    }

    if (deliveryAddress.trim().length < 5) {
      errs.address = 'Enter your street address and house number.';
    }
    if (deliveryCity.trim().length < 2) {
      errs.city = 'Select or enter your city / LGA.';
    }

    if (Object.keys(errs).length > 0) {
      setCheckoutErrors(errs);
      setErrorMessage('Please complete the highlighted shipping details.');
      scrollToFirstFieldError(errs, [
        ['name', 'name'],
        ['phone', 'phone'],
        ['email', 'email'],
        ['city', 'city'],
        ['address', 'address'],
      ]);
      return;
    }

    setCheckoutErrors({});

    if (
      pendingPayment &&
      pendingPayment.draftSignature === currentDraftSignature &&
      !['cancelled', 'expired', 'paid'].includes(pendingPayment.paymentStatus)
    ) {
      if (pendingPayment.paymentStatus === 'processing') {
        const settled = await pollPendingOrderOnce(pendingPayment, true);
        if (settled) return;
      }
      await handleResumeOrRetryPayment(
        pendingPayment.paymentStatus === 'failed' || pendingPayment.paymentStatus === 'processing'
      );
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);

    if (customer && (!customer.streetAddress || !customer.city || !customer.phone)) {
      const updatedSession: CustomerSession = {
        ...customer,
        phone: phoneValidation.normalized,
        streetAddress: deliveryAddress.trim(),
        city: deliveryCity.trim(),
        state: deliveryState,
      };
      setCustomer(updatedSession);
      try {
        localStorage.setItem('deendrip_customer', JSON.stringify(updatedSession));
      } catch {}
      fetch('/api/customer/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phoneValidation.normalized,
          streetAddress: deliveryAddress.trim(),
          city: deliveryCity.trim(),
          state: deliveryState,
        }),
      }).catch(() => {});
    }

    try {
      const rawKey = `${sessionIdemSeed}:${currentDraftSignature}`;
      let hashNum = 0;
      for (let i = 0; i < rawKey.length; i++) {
        hashNum = (hashNum * 31 + rawKey.charCodeAt(i)) | 0;
      }
      const idempotencyKey = `chk-${sessionIdemSeed}-${Math.abs(hashNum).toString(36)}`;

      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          customerName: cleanName,
          customerEmail: cleanMail,
          customerPhone: phoneValidation.normalized,
          deliveryAddress: deliveryAddress.trim(),
          deliveryLandmark: deliveryLandmark.trim() || undefined,
          deliveryCity: deliveryCity.trim(),
          deliveryState,
          deliveryMethod,
          promoCode: appliedPromoCode || undefined,
          idempotencyKey,
          replaceOrderReference: pendingPayment?.orderReference,
          replaceOrderAccessToken: pendingPayment?.orderAccessToken,
          items: items.map(i => ({
            variantId: i.variantId,
            quantity: i.quantity,
            ...(i.customNote ? { customNote: i.customNote } : {}),
          })),
        }),
      });

      const orderData = await res.json().catch(() => null);
      if (!res.ok || !orderData?.orderReference) {
        throw new Error(orderData?.error || 'Unable to validate order details.');
      }

      const newPending: PendingPaymentSession = {
        orderReference: orderData.orderReference,
        orderAccessToken: orderData.orderAccessToken,
        totalKobo: orderData.totalKobo,
        customerEmail: orderData.customerEmail,
        paymentStatus: orderData.paymentStatus || 'pending',
        draftSignature: currentDraftSignature,
        createdAt: new Date().toISOString(),
      };
      setPendingPayment(newPending);
      try {
        localStorage.setItem(PENDING_PAYMENT_KEY, JSON.stringify(newPending));
      } catch {}

      const initRes = await fetch('/api/payment/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReference: orderData.orderReference,
          accessToken: orderData.orderAccessToken,
          preferredChannel,
        }),
      });

      const initData = await initRes.json().catch(() => null);

      if (initData?.alreadyPaid) {
        try {
          localStorage.removeItem(PENDING_PAYMENT_KEY);
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        } catch {}
        clearCart();
        router.push(
          `/order/${encodeURIComponent(orderData.orderReference)}?token=${encodeURIComponent(
            orderData.orderAccessToken
          )}`
        );
        return;
      }

      if (!initRes.ok || !initData?.authorizationUrl) {
        setRecoveryMessage(
          initData?.error || 'Order saved, awaiting payment gateway configuration.'
        );
        throw new Error(
          initData?.error || 'Could not initialize Paystack payment gateway.'
        );
      }

      const initializedPending: PendingPaymentSession = {
        ...newPending,
        paymentReference: initData.reference,
        authorizationUrl: initData.authorizationUrl,
        accessCode: initData.accessCode || null,
      };
      setPendingPayment(initializedPending);
      try {
        localStorage.setItem(PENDING_PAYMENT_KEY, JSON.stringify(initializedPending));
      } catch {}

      await openPaystackModalInPage({
        orderReference: orderData.orderReference,
        orderAccessToken: orderData.orderAccessToken,
        paymentReference: initData.reference,
        accessCode: initData.accessCode,
        authorizationUrl: initData.authorizationUrl,
      });
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'An error occurred during checkout.');
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const isAuthGateView = !customer && !isGuestCheckout;

  return (
    <div
      key="dd-checkout-shell"
      className={`${styles.pageRoot} ${isAuthGateView ? styles.pageRootAuth : ''}`}
    >
      {/* Paystack V2 InlineJS keeps payment right inside Deen Drip as an in-page modal */}
      <Script src="https://js.paystack.co/v2/inline.js" strategy="afterInteractive" />

      {isGoogleLoading && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1400,
            backgroundColor: 'rgba(8, 10, 16, 0.72)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem',
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              borderRadius: '14px',
              padding: '1.6rem 2rem',
              textAlign: 'center',
              maxWidth: '320px',
              width: '100%',
              boxShadow: '0 24px 48px rgba(0, 0, 0, 0.28)',
            }}
            className="dd-section-enter"
          >
            <div style={{ display: 'inline-flex', marginBottom: '0.75rem' }}>
              <span className="dd-spinner" style={{ width: '24px', height: '24px', borderWidth: '2.5px' }} />
            </div>
            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.2rem' }}>
              Connecting to Google...
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              Returning right back to your checkout
            </div>
          </div>
        </div>
      )}

      <div className={styles.innerWrapper}>
        {/* ── FLOW 1: Sign In / Sign Up / Guest Gateway (Hidden when OTP modal is active) ── */}
        {isAuthGateView ? (
          isOtpOpen ? null : (
            <div
              key="dd-checkout-auth-gate"
              translate="no"
              className={`${styles.authGateWrapper} dd-section-enter ${
                authTab === 'register' ? styles.authGateWrapperWide : ''
              }`}
            >
              <div className={styles.authCard}>
                <div className={styles.authHeaderBlock}>
                  <div style={{ marginBottom: '0.55rem' }}>
                    <Image
                      src={logoSrc}
                      alt="Deen Drip"
                      width={110}
                      height={30}
                      style={{ height: '24px', width: 'auto', objectFit: 'contain' }}
                      priority
                    />
                  </div>
                  <h2 className={styles.authCardTitle}>
                    {authTab === 'signin'
                      ? 'Welcome back'
                      : authTab === 'register'
                      ? 'Create an account'
                      : authTab === 'forgot'
                      ? 'Forgot password?'
                      : 'Set new password'}
                  </h2>
                  <p className={styles.authCardSubtitle}>
                    {authTab === 'signin'
                      ? 'Sign in to use your saved shipping address, or continue below as a guest.'
                      : authTab === 'register'
                      ? 'Save your shipping details for faster checkout and order tracking.'
                      : authTab === 'forgot'
                      ? "Enter your email address and we'll send you reset instructions."
                      : `Enter the 6-digit reset code sent to ${resetEmail}`}
                  </p>
                </div>

                {authError && (
                  <div className={styles.errorAlert} role="alert">
                    {authError}
                  </div>
                )}
                {authSuccess && (
                  <div
                    role="status"
                    style={{
                      padding: '0.7rem 0.9rem',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(16, 185, 129, 0.1)',
                      border: '1px solid rgba(16, 185, 129, 0.28)',
                      color: '#10b981',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      marginBottom: '1rem',
                    }}
                  >
                    {authSuccess}
                  </div>
                )}

                {authTab === 'forgot' ? (
                  <form onSubmit={handleCheckoutForgotSubmit} noValidate className={styles.authForm}>
                    <div className={styles.formGridSingle}>
                      <div className={styles.formGroupFull}>
                        <label className={styles.label} htmlFor="chk-forgot-email">
                          Email address
                        </label>
                        <input
                          id="chk-forgot-email"
                          type="email"
                          required
                          value={resetEmail}
                          onChange={e => {
                            setResetEmail(e.target.value);
                            if (fieldErrors.resetEmail) setFieldErrors({});
                          }}
                          placeholder="Enter your email address"
                          className={styles.input}
                          autoComplete="email"
                        />
                        {fieldErrors.resetEmail && (
                          <p className={styles.fieldErrorText}>{fieldErrors.resetEmail}</p>
                        )}
                      </div>
                    </div>

                    <button type="submit" disabled={isAuthLoading} className={styles.authSubmitBtn}>
                      {isAuthLoading ? 'Sending instructions...' : 'Send reset code'}
                    </button>

                    <div className={styles.switchAuthRow}>
                      Remembered your password?{' '}
                      <button
                        type="button"
                        onClick={() => switchAuthTab('signin')}
                        className={styles.switchAuthLink}
                      >
                        Back to sign in
                      </button>
                    </div>
                  </form>
                ) : authTab === 'reset' ? (
                  <form onSubmit={handleCheckoutResetSubmit} noValidate className={styles.authForm}>
                    <div className={styles.formGridSingle}>
                      <div className={styles.formGroupFull}>
                        <label className={styles.label} htmlFor="chk-reset-code">
                          6-digit reset code
                        </label>
                        <input
                          id="chk-reset-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          value={resetCode}
                          onChange={e =>
                            setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="Enter 6-digit code"
                          className={styles.input}
                          style={{ letterSpacing: '0.2em', fontWeight: 700 }}
                          autoComplete="one-time-code"
                        />
                        {fieldErrors.resetCode && (
                          <p className={styles.fieldErrorText}>{fieldErrors.resetCode}</p>
                        )}
                      </div>

                      <div className={styles.formGroupFull}>
                        <PasswordInput
                          id="chk-reset-pw"
                          label="New Password"
                          required
                          value={newResetPassword}
                          onChange={e => setNewResetPassword(e.target.value)}
                          placeholder="At least 8 characters"
                          autoComplete="new-password"
                        />
                        <PasswordStrengthMeter password={newResetPassword} />
                        {fieldErrors.newResetPassword && (
                          <p className={styles.fieldErrorText}>{fieldErrors.newResetPassword}</p>
                        )}
                      </div>

                      <div className={styles.formGroupFull}>
                        <PasswordInput
                          id="chk-reset-conf"
                          label="Confirm New Password"
                          required
                          value={confirmResetPassword}
                          onChange={e => setConfirmResetPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          autoComplete="new-password"
                        />
                        {confirmResetPassword && confirmResetPassword !== newResetPassword && (
                          <p className={styles.fieldErrorText}>Passwords do not match.</p>
                        )}
                      </div>
                    </div>

                    <button type="submit" disabled={isAuthLoading} className={styles.authSubmitBtn}>
                      {isAuthLoading ? 'Updating password...' : 'Update password'}
                    </button>

                    <div className={styles.switchAuthRow}>
                      <button
                        type="button"
                        onClick={() => switchAuthTab('signin')}
                        className={styles.switchAuthLink}
                      >
                        ← Back to sign in
                      </button>
                    </div>
                  </form>
                ) : authTab === 'signin' ? (
                  <form onSubmit={handleSignInSubmit} noValidate className={styles.authForm}>
                    <div className={styles.formGridSingle}>
                      <div className={styles.formGroupFull}>
                        <label className={styles.label} htmlFor="login-id">
                          Email address
                        </label>
                        <input
                          id="login-id"
                          type="text"
                          required
                          placeholder="Enter your email or username"
                          value={authEmail}
                          onChange={e => {
                            setAuthEmail(e.target.value);
                            if (fieldErrors.loginId)
                              setFieldErrors(prev => ({ ...prev, loginId: '' }));
                          }}
                          className={styles.input}
                          autoComplete="username"
                        />
                        {fieldErrors.loginId && (
                          <p className={styles.fieldErrorText}>{fieldErrors.loginId}</p>
                        )}
                      </div>

                      <div className={styles.formGroupFull}>
                        <PasswordInput
                          id="login-pass"
                          label="Password"
                          required
                          placeholder="Enter your password"
                          value={authPassword}
                          onChange={e => {
                            setAuthPassword(e.target.value);
                            if (fieldErrors.loginPw)
                              setFieldErrors(prev => ({ ...prev, loginPw: '' }));
                          }}
                          autoComplete="current-password"
                        />
                        {fieldErrors.loginPw && (
                          <p className={styles.fieldErrorText}>{fieldErrors.loginPw}</p>
                        )}
                      </div>

                      <div className={styles.rememberForgotRow}>
                        <label className={styles.rememberCheckLabel}>
                          <input
                            type="checkbox"
                            checked={rememberMe}
                            onChange={e => setRememberMe(e.target.checked)}
                            style={{
                              width: '15px',
                              height: '15px',
                              accentColor: '#0284c7',
                              cursor: 'pointer',
                            }}
                          />
                          <span>Remember for 30 days</span>
                        </label>

                        <button
                          type="button"
                          onClick={() => {
                            if (authEmail.includes('@')) setResetEmail(authEmail.trim());
                            switchAuthTab('forgot');
                          }}
                          className={styles.forgotLinkBtn}
                        >
                          Forgot password
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isAuthLoading}
                      className={`${styles.authSubmitBtn} ${isAuthLoading ? 'dd-btn-loading' : ''}`}
                      style={{ gap: '8px' }}
                    >
                      {isAuthLoading && <span className="dd-spinner dd-spinner-light" />}
                      <span>{isAuthLoading ? 'Signing in...' : 'Sign in'}</span>
                    </button>

                    <div style={{ marginTop: '0.55rem' }}>
                      <GoogleAuthButton
                        mode="signin"
                        onClick={() => handleGoogleAuth('signin')}
                        isLoading={isGoogleLoading}
                      />
                    </div>

                    <div className={styles.switchAuthRow}>
                      Don&apos;t have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchAuthTab('register')}
                        className={styles.switchAuthLink}
                      >
                        Sign up
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleRegisterSubmit} noValidate className={styles.authForm}>
                    <div className={styles.formGrid}>
                      <div className={styles.formGroup}>
                        <label className={styles.label} htmlFor="reg-name">
                          Full name
                        </label>
                        <input
                          id="reg-name"
                          type="text"
                          required
                          placeholder="Enter your full name"
                          value={authFullName}
                          onChange={e => {
                            setAuthFullName(e.target.value);
                            if (fieldErrors.fullName)
                              setFieldErrors(prev => ({ ...prev, fullName: '' }));
                          }}
                          className={styles.input}
                          autoComplete="name"
                        />
                        {fieldErrors.fullName && (
                          <p className={styles.fieldErrorText}>{fieldErrors.fullName}</p>
                        )}
                      </div>

                      <div className={styles.formGroup}>
                        <label className={styles.label} htmlFor="reg-username">
                          Username
                        </label>
                        <input
                          id="reg-username"
                          type="text"
                          required
                          placeholder="Enter username"
                          value={authUsername}
                          onChange={e => {
                            setAuthUsername(e.target.value);
                            if (fieldErrors.username)
                              setFieldErrors(prev => ({ ...prev, username: '' }));
                          }}
                          className={styles.input}
                          autoComplete="username"
                        />
                        {fieldErrors.username && (
                          <p className={styles.fieldErrorText}>{fieldErrors.username}</p>
                        )}
                      </div>

                      <div className={styles.formGroup}>
                        <label className={styles.label} htmlFor="reg-email">
                          Email address
                        </label>
                        <input
                          id="reg-email"
                          type="email"
                          inputMode="email"
                          required
                          placeholder="Enter email address"
                          value={authEmail}
                          onChange={e => {
                            setAuthEmail(e.target.value);
                            if (fieldErrors.email)
                              setFieldErrors(prev => ({ ...prev, email: '' }));
                          }}
                          className={styles.input}
                          autoComplete="email"
                        />
                        {fieldErrors.email && (
                          <p className={styles.fieldErrorText}>{fieldErrors.email}</p>
                        )}
                      </div>

                      <div className={styles.formGroup}>
                        <label className={styles.label} htmlFor="reg-phone">
                          Phone number
                        </label>
                        <input
                          id="reg-phone"
                          type="tel"
                          inputMode="tel"
                          required
                          placeholder="0803 000 0000"
                          value={authPhone}
                          onChange={e => {
                            setAuthPhone(e.target.value);
                            if (fieldErrors.phone)
                              setFieldErrors(prev => ({ ...prev, phone: '' }));
                          }}
                          className={styles.input}
                          autoComplete="tel"
                        />
                        {fieldErrors.phone && (
                          <p className={styles.fieldErrorText}>{fieldErrors.phone}</p>
                        )}
                      </div>

                      <div className={styles.formGroupFull}>
                        <label className={styles.label} htmlFor="reg-address">
                          Street address
                        </label>
                        <AddressAutocompleteInput
                          id="reg-address"
                          value={authAddress}
                          onChange={val => {
                            setAuthAddress(val);
                            if (fieldErrors.address)
                              setFieldErrors(prev => ({ ...prev, address: '' }));
                          }}
                          onPlaceSelected={({ address, city, state }) => {
                            setAuthAddress(address);
                            if (city) setAuthCity(city);
                            if (state) {
                              const matched = ALL_NIGERIAN_STATES.find(
                                s =>
                                  s.toLowerCase().includes(state.toLowerCase()) ||
                                  state.toLowerCase().includes(s.toLowerCase())
                              );
                              if (matched) setAuthState(matched);
                            }
                          }}
                          className={styles.input}
                          placeholder="House number, street, area"
                          required
                        />
                        {fieldErrors.address && (
                          <p className={styles.fieldErrorText}>{fieldErrors.address}</p>
                        )}
                      </div>

                      <div className={styles.formGroup}>
                        <label className={styles.label} htmlFor="reg-state">
                          State
                        </label>
                        <select
                          id="reg-state"
                          value={authState}
                          onChange={e => {
                            const newState = e.target.value;
                            setAuthState(newState);
                            const lgas = getLgasForState(newState);
                            setIsAuthCustomCity(false);
                            setAuthCity(lgas[0] || '');
                          }}
                          className={styles.select}
                        >
                          {ALL_NIGERIAN_STATES.map(st => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className={styles.formGroup}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <label className={styles.label} htmlFor="reg-city">
                            City / LGA
                          </label>
                          <button
                            type="button"
                            onClick={() => setIsAuthCustomCity(prev => !prev)}
                            className={styles.toggleCityModeBtn}
                          >
                            {isAuthCustomCity ? 'Pick LGA' : 'Type manually'}
                          </button>
                        </div>

                        {isAuthCustomCity || authLgas.length === 0 ? (
                          <input
                            id="reg-city"
                            type="text"
                            required
                            placeholder="e.g. Lekki, Ikeja"
                            value={authCity}
                            onChange={e => setAuthCity(e.target.value)}
                            className={styles.input}
                          />
                        ) : (
                          <select
                            id="reg-city"
                            value={authCity}
                            onChange={e => {
                              if (e.target.value === '__custom__') {
                                setIsAuthCustomCity(true);
                                setAuthCity('');
                              } else {
                                setAuthCity(e.target.value);
                              }
                            }}
                            className={styles.select}
                            required
                          >
                            {authLgas.map(lga => (
                              <option key={lga} value={lga}>
                                {lga}
                              </option>
                            ))}
                            <option value="__custom__">Other (Type manually)</option>
                          </select>
                        )}
                        {fieldErrors.city && (
                          <p className={styles.fieldErrorText}>{fieldErrors.city}</p>
                        )}
                      </div>

                      <div className={styles.formGroupFull}>
                        <PasswordInput
                          id="reg-pass"
                          label="Password"
                          required
                          placeholder="At least 8 characters"
                          value={authPassword}
                          onChange={e => {
                            setAuthPassword(e.target.value);
                            if (fieldErrors.password)
                              setFieldErrors(prev => ({ ...prev, password: '' }));
                          }}
                          autoComplete="new-password"
                        />
                        <PasswordStrengthMeter password={authPassword} />
                        {fieldErrors.password && (
                          <p className={styles.fieldErrorText}>{fieldErrors.password}</p>
                        )}
                      </div>

                      <div className={styles.formGroupFull}>
                        <PasswordInput
                          id="reg-conf"
                          label="Confirm password"
                          required
                          placeholder="Re-enter password"
                          value={authConfirmPassword}
                          onChange={e => {
                            setAuthConfirmPassword(e.target.value);
                            if (fieldErrors.confirmPassword)
                              setFieldErrors(prev => ({ ...prev, confirmPassword: '' }));
                          }}
                          autoComplete="new-password"
                        />
                        {authConfirmPassword && authConfirmPassword !== authPassword && (
                          <p className={styles.fieldErrorText}>Passwords do not match.</p>
                        )}
                        {fieldErrors.confirmPassword && authConfirmPassword === authPassword && (
                          <p className={styles.fieldErrorText}>{fieldErrors.confirmPassword}</p>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isAuthLoading}
                      className={`${styles.authSubmitBtn} ${isAuthLoading ? 'dd-btn-loading' : ''}`}
                      style={{ marginTop: '0.9rem', gap: '8px' }}
                    >
                      {isAuthLoading && <span className="dd-spinner dd-spinner-light" />}
                      <span>{isAuthLoading ? 'Validating details...' : 'Create account & continue'}</span>
                    </button>

                    <div style={{ marginTop: '0.55rem' }}>
                      <GoogleAuthButton
                        mode="signup"
                        onClick={() => handleGoogleAuth('signup')}
                        isLoading={isGoogleLoading}
                      />
                    </div>

                    <div className={styles.switchAuthRow}>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchAuthTab('signin')}
                        className={styles.switchAuthLink}
                      >
                        Sign in
                      </button>
                    </div>
                  </form>
                )}

                <div className={styles.guestOptionRow}>
                  <span>Prefer to order without an account?</span>
                  <button
                    type="button"
                    onClick={() => setIsGuestCheckout(true)}
                    className={styles.guestBtn}
                  >
                    Continue as guest
                  </button>
                </div>

                <div className={styles.authLegalBottom}>
                  <Link href="/privacy" className={styles.legalLink} target="_blank">
                    Privacy Policy
                  </Link>{' '}
                  ·{' '}
                  <Link href="/terms" className={styles.legalLink} target="_blank">
                    Terms
                  </Link>
                </div>
              </div>
            </div>
          )
        ) : (
          /* ── FLOW 2: CLEAN TWO-COLUMN E-COMMERCE CHECKOUT ── */
          <div key="dd-checkout-active-flow" className="dd-section-enter">
            <nav className={styles.breadcrumbRow} aria-label="Breadcrumb">
              <Link href="/" className={styles.breadcrumbLink}>
                Home
              </Link>
              <span>›</span>
              <Link href="/shop" className={styles.breadcrumbLink}>
                Shop
              </Link>
              <span>›</span>
              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Checkout</span>
            </nav>

            <div className={styles.checkoutLayout}>
              {/* Left Column: Shipping, Item Details & Clean Payment Methods */}
              <form
                id="deendrip-checkout-form"
                onSubmit={handlePaymentSubmit}
                noValidate
                className={styles.leftColumn}
              >
              {/* Active Pending Payment Recovery Banner */}
              {pendingPayment && (
                <div className={styles.recoveryBanner} role="status">
                  <div className={styles.recoveryTitleRow}>
                    <strong>
                      {pendingPayment.paymentStatus === 'processing'
                        ? 'Confirming your transfer'
                        : pendingPayment.paymentStatus === 'failed'
                        ? 'Payment was not completed'
                        : 'Order reserved — complete payment'}
                    </strong>
                    <span className={styles.recoveryRefPill}>
                      #{pendingPayment.orderReference} · {formatNaira(pendingPayment.totalKobo)}
                    </span>
                  </div>

                  <p
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-secondary)',
                      lineHeight: 1.5,
                      margin: 0,
                    }}
                  >
                    {recoveryMessage ||
                      (pendingPayment.paymentStatus === 'processing'
                        ? 'Checking Paystack automatically for your transfer confirmation. Do not send a second transfer.'
                        : 'Your items and shipping details are saved. Resume payment right on this page or check status below.')}
                  </p>

                  <div className={styles.recoveryActions}>
                    <button
                      type="button"
                      disabled={isCheckingStatus || isSubmitting}
                      onClick={() => pollPendingOrderOnce(pendingPayment, true)}
                      className={styles.recoveryBtnSecondary}
                    >
                      {isCheckingStatus ? 'Checking...' : 'Check payment status'}
                    </button>

                    {pendingPayment.paymentStatus !== 'processing' && (
                      <button
                        type="button"
                        disabled={isSubmitting || isCheckingStatus}
                        onClick={() =>
                          handleResumeOrRetryPayment(pendingPayment.paymentStatus === 'failed')
                        }
                        className={styles.recoveryBtnPrimary}
                      >
                        {isSubmitting
                          ? 'Opening...'
                          : pendingPayment.paymentStatus === 'failed'
                          ? 'Retry payment'
                          : 'Resume payment'}
                      </button>
                    )}

                    {pendingPayment.paymentStatus !== 'processing' && (
                      <button
                        type="button"
                        disabled={isCheckingStatus || isSubmitting}
                        onClick={handleCancelPendingToEdit}
                        className={styles.recoveryBtnSecondary}
                      >
                        Edit details
                      </button>
                    )}
                  </div>
                </div>
              )}

              {errorMessage && (
                <div className={styles.errorAlert} role="alert">
                  {errorMessage}
                </div>
              )}

              {/* Account / Guest Sign-In Strip */}
              {customer ? (
                <div className={styles.accountBar}>
                  <div className={styles.accountBarInfo}>
                    <strong>{customer.fullName}</strong> ({customer.email})
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem('deendrip_customer');
                      fetch('/api/customer/session', { method: 'DELETE' }).catch(() => {});
                      broadcastCustomerSession(null);
                      setCustomer(null);
                      setIsGuestCheckout(false);
                    }}
                    className={styles.subtleActionBtn}
                  >
                    Switch account
                  </button>
                </div>
              ) : (
                <div className={styles.accountBar}>
                  <div className={styles.accountBarInfo}>
                    <strong>Guest checkout</strong> · Sign in to use saved addresses & track orders
                  </div>
                  <div className={styles.accountBarActions}>
                    <button
                      type="button"
                      onClick={() => handleGoogleAuth('signin')}
                      disabled={isGoogleLoading}
                      className={styles.subtleActionBtn}
                    >
                      <svg width="14" height="14" viewBox="0 0 48 48" aria-hidden="true">
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                      </svg>
                      <span>{isGoogleLoading ? 'Redirecting...' : 'Continue with Google'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsGuestCheckout(false)}
                      className={styles.subtleActionBtn}
                    >
                      Sign in
                    </button>
                  </div>
                </div>
              )}

              {/* ── SECTION 1: DELIVERY DETAILS & CONTACT ── */}
              <section className={styles.sectionBlock}>
                <div className={styles.sectionHeaderRow}>
                  <h2 className={styles.sectionTitle}>Delivery Details</h2>
                </div>

                {customer && customer.streetAddress ? (
                  <div className={styles.savedAddressList}>
                    <div
                      onClick={() => {
                        setDeliveryMode('saved');
                        setDeliveryAddress(customer.streetAddress);
                        setDeliveryCity(customer.city);
                        setDeliveryState(customer.state || 'Lagos');
                        if (customer.phone) setCustomerPhone(customer.phone);
                      }}
                      className={`${styles.savedAddressRow} ${
                        deliveryMode === 'saved' ? styles.savedAddressRowActive : ''
                      }`}
                      role="radio"
                      aria-checked={deliveryMode === 'saved'}
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          setDeliveryMode('saved');
                          setDeliveryAddress(customer.streetAddress);
                          setDeliveryCity(customer.city);
                          setDeliveryState(customer.state || 'Lagos');
                        }
                      }}
                    >
                      <span
                        className={`${styles.cleanRadio} ${
                          deliveryMode === 'saved' ? styles.cleanRadioSelected : ''
                        }`}
                        style={{ marginTop: '2px' }}
                      />
                      <div style={{ fontSize: '0.84rem', lineHeight: 1.45 }}>
                        <strong style={{ color: 'var(--text-primary)' }}>
                          {customer.fullName}
                        </strong>{' '}
                        <span style={{ color: 'var(--text-secondary)' }}>
                          · {customer.phone}
                        </span>
                        <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {customer.streetAddress}, {customer.city}, {customer.state}
                        </div>
                      </div>
                    </div>

                    <div
                      onClick={() => setDeliveryMode('new')}
                      className={`${styles.savedAddressRow} ${
                        deliveryMode === 'new' ? styles.savedAddressRowActive : ''
                      }`}
                      role="radio"
                      aria-checked={deliveryMode === 'new'}
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') setDeliveryMode('new');
                      }}
                    >
                      <span
                        className={`${styles.cleanRadio} ${
                          deliveryMode === 'new' ? styles.cleanRadioSelected : ''
                        }`}
                        style={{ marginTop: '2px' }}
                      />
                      <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', fontWeight: 500 }}>
                        Use a different delivery address
                      </div>
                    </div>
                  </div>
                ) : null}

                {(!customer || !customer.streetAddress || deliveryMode === 'new') && (
                  <div className={styles.formGrid}>
                    <div className={styles.formGroup}>
                      <label className={styles.label} htmlFor="name">
                        Full name *
                      </label>
                      <input
                        id="name"
                        type="text"
                        required
                        placeholder="First and last name"
                        value={customerName}
                        onChange={e => {
                          setCustomerName(e.target.value);
                          if (checkoutErrors.name)
                            setCheckoutErrors(prev => ({ ...prev, name: '' }));
                        }}
                        className={styles.input}
                        autoComplete="name"
                      />
                      {checkoutErrors.name && (
                        <p className={styles.fieldErrorText}>{checkoutErrors.name}</p>
                      )}
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label} htmlFor="phone">
                        Phone number (Nigeria) *
                      </label>
                      <input
                        id="phone"
                        type="tel"
                        inputMode="tel"
                        required
                        placeholder="0803 000 0000"
                        value={customerPhone}
                        onChange={e => {
                          setCustomerPhone(e.target.value);
                          if (checkoutErrors.phone)
                            setCheckoutErrors(prev => ({ ...prev, phone: '' }));
                        }}
                        className={styles.input}
                        autoComplete="tel"
                      />
                      {checkoutErrors.phone && (
                        <p className={styles.fieldErrorText}>{checkoutErrors.phone}</p>
                      )}
                    </div>

                    <div className={styles.formGroupFull}>
                      <label className={styles.label} htmlFor="email">
                        Email address (for order receipt) *
                      </label>
                      <input
                        id="email"
                        type="email"
                        inputMode="email"
                        required
                        placeholder="you@example.com"
                        value={customerEmail}
                        onChange={e => {
                          setCustomerEmail(e.target.value);
                          if (checkoutErrors.email)
                            setCheckoutErrors(prev => ({ ...prev, email: '' }));
                        }}
                        className={styles.input}
                        autoComplete="email"
                      />
                      {checkoutErrors.email && (
                        <p className={styles.fieldErrorText}>{checkoutErrors.email}</p>
                      )}
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label} htmlFor="state">
                        State *
                      </label>
                      <select
                        id="state"
                        value={deliveryState}
                        onChange={e => {
                          const newState = e.target.value;
                          setDeliveryState(newState);
                          const lgas = getLgasForState(newState);
                          setIsDeliveryCustomCity(false);
                          setDeliveryCity(lgas[0] || '');
                        }}
                        className={styles.select}
                      >
                        {ALL_NIGERIAN_STATES.map(st => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className={styles.formGroup}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <label className={styles.label} htmlFor="city">
                          City / LGA *
                        </label>
                        <button
                          type="button"
                          onClick={() => setIsDeliveryCustomCity(prev => !prev)}
                          className={styles.toggleCityModeBtn}
                        >
                          {isDeliveryCustomCity ? 'Select from list' : 'Type manually'}
                        </button>
                      </div>

                      {isDeliveryCustomCity || deliveryLgas.length === 0 ? (
                        <input
                          id="city"
                          type="text"
                          required
                          placeholder="e.g. Lekki, Ikeja, Wuse 2"
                          value={deliveryCity}
                          onChange={e => {
                            setDeliveryCity(e.target.value);
                            if (checkoutErrors.city)
                              setCheckoutErrors(prev => ({ ...prev, city: '' }));
                          }}
                          className={styles.input}
                        />
                      ) : (
                        <select
                          id="city"
                          value={deliveryCity}
                          onChange={e => {
                            if (e.target.value === '__custom__') {
                              setIsDeliveryCustomCity(true);
                              setDeliveryCity('');
                            } else {
                              setDeliveryCity(e.target.value);
                            }
                          }}
                          className={styles.select}
                          required
                        >
                          {!deliveryCity && <option value="">Select City / LGA...</option>}
                          {deliveryCity && !deliveryLgas.includes(deliveryCity) && (
                            <option value={deliveryCity}>{deliveryCity}</option>
                          )}
                          {deliveryLgas.map(lga => (
                            <option key={lga} value={lga}>
                              {lga}
                            </option>
                          ))}
                          <option value="__custom__">Other (Type manually)</option>
                        </select>
                      )}
                      {checkoutErrors.city && (
                        <p className={styles.fieldErrorText}>{checkoutErrors.city}</p>
                      )}
                    </div>

                    <div className={styles.formGroupFull}>
                      <label className={styles.label} htmlFor="address">
                        Street address *
                      </label>
                      <AddressAutocompleteInput
                        id="address"
                        value={deliveryAddress}
                        onChange={val => {
                          setDeliveryAddress(val);
                          if (checkoutErrors.address)
                            setCheckoutErrors(prev => ({ ...prev, address: '' }));
                        }}
                        onPlaceSelected={({ address, city, state }) => {
                          setDeliveryAddress(address);
                          if (state) {
                            const matched = ALL_NIGERIAN_STATES.find(
                              s =>
                                s.toLowerCase().includes(state.toLowerCase()) ||
                                state.toLowerCase().includes(s.toLowerCase())
                            );
                            if (matched) {
                              setDeliveryState(matched);
                              if (city) {
                                const lgas = getLgasForState(matched);
                                const matchedLga = lgas.find(
                                  l =>
                                    l.toLowerCase().includes(city.toLowerCase()) ||
                                    city.toLowerCase().includes(l.toLowerCase().split(' ')[0])
                                );
                                if (matchedLga) {
                                  setDeliveryCity(matchedLga);
                                  setIsDeliveryCustomCity(false);
                                } else {
                                  setDeliveryCity(city);
                                  setIsDeliveryCustomCity(true);
                                }
                              }
                            } else if (city) {
                              setDeliveryCity(city);
                              setIsDeliveryCustomCity(true);
                            }
                          } else if (city) {
                            setDeliveryCity(city);
                          }
                        }}
                        className={styles.input}
                        placeholder="House number, street name, estate"
                        required
                      />
                      {checkoutErrors.address && (
                        <p className={styles.fieldErrorText}>{checkoutErrors.address}</p>
                      )}
                    </div>
                  </div>
                )}

                <div className={styles.formGroupFull} style={{ marginTop: '0.85rem' }}>
                  <label className={styles.label} htmlFor="landmark">
                    Nearest landmark or delivery note (optional)
                  </label>
                  <input
                    id="landmark"
                    type="text"
                    placeholder="e.g. Opposite Gate 2, call on arrival"
                    value={deliveryLandmark}
                    onChange={e => setDeliveryLandmark(e.target.value)}
                    className={styles.input}
                  />
                </div>

                <div className={styles.formGroupFull} style={{ marginTop: '0.85rem' }}>
                  <label className={styles.label} htmlFor="delivery-method">
                    Fulfillment Option
                  </label>
                  <select
                    id="delivery-method"
                    value={deliveryMethod}
                    onChange={(e) => {
                      const nextMethod = e.target.value as typeof deliveryMethod;
                      setDeliveryMethod(nextMethod);
                      if (nextMethod === 'pau_locker') {
                        setDeliveryState('Lagos');
                        setDeliveryCity('Ibeju-Lekki (PAU Safe Locker)');
                        if (!deliveryAddress.trim()) {
                          setDeliveryAddress('Cooperative Queens Hostel, Pan-Atlantic University');
                        }
                      } else if (nextMethod === 'stockpile' && !deliveryAddress.trim()) {
                        setDeliveryAddress('Stockpile Hold (Up to 2 Months - Lagos Hub)');
                      }
                    }}
                    className={styles.select}
                  >
                    <option value="standard">Doorstep Delivery (Auto-priced by location)</option>
                    <option value="pau_locker">Pan Atlantic University Safe Locker — Cooperative Queens Hostel (₦2,500)</option>
                    <option value="stockpile">Stockpiling — Hold items up to 2 months (₦0.00 now, ship later)</option>
                    <option value="unlisted">Location Not Listed? (₦0.00 now — confirm fee after checkout)</option>
                  </select>
                </div>

                <div className={styles.shippingInlineLine}>
                  <span>
                    <strong>{shippingResult.zoneLabel}</strong> · {getEstimatedTimeline(deliveryState, deliveryMethod)}
                    <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {shippingResult.notes}
                    </span>
                  </span>
                  <strong>
                    {deliveryFeeKobo === 0
                      ? deliveryMethod === 'stockpile' || deliveryMethod === 'unlisted'
                        ? '₦0.00 now'
                        : 'Free shipping'
                      : formatNaira(deliveryFeeKobo)}
                  </strong>
                </div>
              </section>

              {/* ── SECTION 2: YOUR BAG ── */}
              <section className={styles.sectionBlock}>
                <div className={styles.sectionHeaderRow}>
                  <h2 className={styles.sectionTitle}>
                    Your Bag ({itemCount} {itemCount === 1 ? 'piece' : 'pieces'})
                  </h2>
                </div>

                <div className={styles.reviewItemsList}>
                  {items.map(item => (
                    <div key={item.variantId} className={styles.reviewItemRow}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
                        <Link href={`/products/${item.slug || item.productId}`}>
                          <div className={styles.itemThumb}>
                            <Image
                              src={safeCheckoutImage(item.imageUrl)}
                              alt={item.name || 'Deen Drip Piece'}
                              fill
                              sizes="54px"
                              style={{ objectFit: 'cover' }}
                            />
                          </div>
                        </Link>
                        <div style={{ minWidth: 0 }}>
                          <div className={styles.itemName}>{item.name}</div>
                          <div className={styles.itemSub}>
                            Size: {item.size}
                            {item.color ? ` · ${item.color}` : ''} · {formatNaira(item.priceKobo)}
                          </div>
                          {(item.orderType === 'custom_made' || item.orderType === 'preorder') && (
                            <div
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                letterSpacing: '0.05em',
                                textTransform: 'uppercase',
                                color: item.orderType === 'custom_made' ? '#8b5e3c' : '#1d4ed8',
                                marginTop: '2px',
                              }}
                            >
                              {item.orderType === 'custom_made' ? 'Custom Made Atelier' : 'Pre-Order Drop'}
                              {item.productionLeadTime ? ` · ${item.productionLeadTime}` : ''}
                            </div>
                          )}
                          {item.customNote && (
                            <div style={{ fontSize: '0.75rem', color: 'rgba(17,17,17,0.72)', marginTop: '2px', wordBreak: 'break-word' }}>
                              Tailoring note: {item.customNote}
                            </div>
                          )}
                          <div className={styles.qtyStepper}>
                            <button
                              type="button"
                              className={styles.qtyBtn}
                              aria-label={`Decrease quantity of ${item.name}`}
                              onClick={() =>
                                item.quantity > 1
                                  ? updateQuantity(item.variantId, item.quantity - 1)
                                  : removeItem(item.variantId)
                              }
                            >
                              −
                            </button>
                            <span className={styles.qtyCount}>{item.quantity}</span>
                            <button
                              type="button"
                              className={styles.qtyBtn}
                              aria-label={`Increase quantity of ${item.name}`}
                              disabled={item.quantity >= item.maxStock}
                              onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                      <div className={styles.itemPrice}>
                        {formatNaira(item.priceKobo * item.quantity)}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* ── SECTION 3: PAYMENT METHOD ── */}
              <section className={styles.sectionBlockLast}>
                <div className={styles.sectionHeaderRow}>
                  <h2 className={styles.sectionTitle}>Payment Method</h2>
                </div>

                <div
                  className={styles.paymentMethodsList}
                  role="radiogroup"
                  aria-label="Payment methods"
                >
                  {/* 1. Card (Verve, VISA, Mastercard) */}
                  <div
                    onClick={() => setPreferredChannel('card')}
                    className={`${styles.paymentRow} ${
                      preferredChannel === 'card' ? styles.paymentRowSelected : ''
                    }`}
                    role="radio"
                    aria-checked={preferredChannel === 'card'}
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') setPreferredChannel('card');
                    }}
                  >
                    <div className={styles.paymentRowMain}>
                      <span
                        className={`${styles.cleanRadio} ${
                          preferredChannel === 'card' ? styles.cleanRadioSelected : ''
                        }`}
                      />
                      <CardIconTile />
                      <span className={styles.paymentMethodLabel}>Card</span>
                      <span className={styles.brandMarksInline}>
                        <VerveBadge />
                        <VisaBadge />
                        <MastercardBadge />
                      </span>
                    </div>
                  </div>

                  {/* 2. Bank transfer */}
                  <div
                    onClick={() => setPreferredChannel('bank_transfer')}
                    className={`${styles.paymentRow} ${
                      preferredChannel === 'bank_transfer' ? styles.paymentRowSelected : ''
                    }`}
                    role="radio"
                    aria-checked={preferredChannel === 'bank_transfer'}
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') setPreferredChannel('bank_transfer');
                    }}
                  >
                    <div className={styles.paymentRowMain}>
                      <span
                        className={`${styles.cleanRadio} ${
                          preferredChannel === 'bank_transfer' ? styles.cleanRadioSelected : ''
                        }`}
                      />
                      <BankTransferIconTile />
                      <span className={styles.paymentMethodLabel}>Bank transfer</span>
                    </div>
                    {preferredChannel === 'bank_transfer' && (
                      <p className={styles.paymentRowHint}>
                        A dedicated transfer account opens right on this page so you can transfer from any Nigerian banking app.
                      </p>
                    )}
                  </div>

                  {/* 3. OPay */}
                  <div
                    onClick={() => setPreferredChannel('opay')}
                    className={`${styles.paymentRow} ${
                      preferredChannel === 'opay' ? styles.paymentRowSelected : ''
                    }`}
                    role="radio"
                    aria-checked={preferredChannel === 'opay'}
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') setPreferredChannel('opay');
                    }}
                  >
                    <div className={styles.paymentRowMain}>
                      <span
                        className={`${styles.cleanRadio} ${
                          preferredChannel === 'opay' ? styles.cleanRadioSelected : ''
                        }`}
                      />
                      <OPayIconTile />
                      <span className={styles.paymentMethodLabel}>OPay</span>
                    </div>
                    {preferredChannel === 'opay' && (
                      <p className={styles.paymentRowHint}>
                        Pay via OPay instant transfer (or enabled Paystack OPay channel) inside the checkout window without leaving Deen Drip.
                      </p>
                    )}
                  </div>

                  {/* 4. USSD / Bank account */}
                  <div
                    onClick={() => setPreferredChannel('ussd')}
                    className={`${styles.paymentRow} ${
                      preferredChannel === 'ussd' ? styles.paymentRowSelected : ''
                    }`}
                    role="radio"
                    aria-checked={preferredChannel === 'ussd'}
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') setPreferredChannel('ussd');
                    }}
                  >
                    <div className={styles.paymentRowMain}>
                      <span
                        className={`${styles.cleanRadio} ${
                          preferredChannel === 'ussd' ? styles.cleanRadioSelected : ''
                        }`}
                      />
                      <UssdIconTile />
                      <span className={styles.paymentMethodLabel}>USSD / Bank account</span>
                    </div>
                  </div>
                </div>

                {/* Mobile Checkout Button */}
                <div className={styles.mobileSubmitWrapper}>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`${styles.submitOrderBtn} ${isSubmitting ? 'dd-btn-loading' : ''}`}
                    style={{ gap: '8px' }}
                  >
                    {isSubmitting && <span className="dd-spinner dd-spinner-light" />}
                    <span>{isSubmitting ? 'Opening Paystack...' : `Pay ${formatNaira(totalKobo)}`}</span>
                  </button>
                </div>
              </section>
            </form>

            {/* Right Sticky Column: Deen Drip Order Summary */}
            <aside className={styles.rightColumnSticky}>
              <div className={styles.summaryCard}>
                <h2 className={styles.summaryHeading}>Order Summary</h2>

                <div className={styles.promoCompactRow}>
                  <input
                    type="text"
                    value={promoInput}
                    onChange={e => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="Promo or voucher code"
                    className={styles.promoInput}
                    aria-label="Voucher code"
                  />
                  <button
                    type="button"
                    disabled={isApplyingPromo}
                    onClick={handleApplyPromo}
                    className={styles.promoApplyBtn}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    {isApplyingPromo && <span className="dd-spinner" style={{ width: '12px', height: '12px' }} />}
                    <span>{isApplyingPromo ? '...' : 'Apply'}</span>
                  </button>
                </div>

                {promoFeedback && (
                  <p className={styles.fieldErrorText} style={{ marginBottom: '0.75rem' }}>
                    {promoFeedback}
                  </p>
                )}

                {appliedPromoCode && promoPreview.valid && (
                  <div className={styles.promoTag}>
                    <span>✓ {appliedPromoCode} applied</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromoCode(null);
                        setPromoInput('');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'inherit',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                        fontSize: '0.72rem',
                      }}
                    >
                      Remove
                    </button>
                  </div>
                )}

                <div className={styles.summaryRow}>
                  <span>Subtotal</span>
                  <span className={styles.summaryRowVal}>{formatNaira(subtotalKobo)}</span>
                </div>

                {discountKobo > 0 && (
                  <div className={styles.summaryRow}>
                    <span>Promo Discount</span>
                    <span className={styles.freeLabel}>−{formatNaira(discountKobo)}</span>
                  </div>
                )}

                <div className={styles.summaryRow}>
                  <span>Delivery ({deliveryState})</span>
                  <span
                    className={
                      deliveryFeeKobo === 0 ? styles.freeLabel : styles.summaryRowVal
                    }
                  >
                    {deliveryFeeKobo === 0 ? 'FREE' : formatNaira(deliveryFeeKobo)}
                  </span>
                </div>

                <div className={styles.summaryDivider} />

                <div className={styles.summaryTotalRow}>
                  <span className={styles.summaryTotalLabel}>Total</span>
                  <span className={styles.summaryTotalAmount}>{formatNaira(totalKobo)}</span>
                </div>

                <button
                  type="button"
                  onClick={handlePaymentSubmit}
                  disabled={isSubmitting}
                  className={`${styles.submitOrderBtn} ${isSubmitting ? 'dd-btn-loading' : ''}`}
                  style={{ gap: '8px' }}
                >
                  {isSubmitting && <span className="dd-spinner dd-spinner-light" />}
                  <span>{isSubmitting ? 'Opening Paystack...' : `Pay ${formatNaira(totalKobo)}`}</span>
                </button>

                <div className={styles.summaryTrustFooter}>
                  <div className={styles.summaryTrustNote}>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      style={{ flexShrink: 0, marginTop: '2px' }}
                      aria-hidden="true"
                    >
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <span>
                      Inline Paystack checkout — card &amp; transfer details stay inside Paystack. Tracked 24–48h Lagos studio dispatch.
                    </span>
                  </div>
                  <div className={styles.miniBadgesRow}>
                    <VerveBadge />
                    <VisaBadge />
                    <MastercardBadge />
                    <OPayIconTile />
                  </div>
                </div>
              </div>
            </aside>
            </div>
          </div>
        )}
      </div>

      {/* OTP Verification Modal (First-time Email+Password Sign-Up & Anomalous Step-Up Only) */}
      <OtpVerificationModal
        isOpen={isOtpOpen}
        email={otpTargetEmail}
        purpose={otpPurpose}
        autoSend={otpAutoSend}
        onVerified={handleOtpVerified}
        onClose={() => setIsOtpOpen(false)}
      />
    </div>
  );
}
