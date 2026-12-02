'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '@/context/CartContext';
import { formatNaira } from '@/lib/formatters';
import { launchPaystackInDeenDrip } from '@/lib/paystackClient';
import type { PaymentStatus } from '@/lib/types';

interface Props {
  orderReference: string;
  initialStatus: PaymentStatus;
  totalKobo: number;
  accessToken?: string | null;
}

export default function OrderPaymentRecoveryClient({
  orderReference,
  initialStatus,
  totalKobo,
  accessToken,
}: Props) {
  const router = useRouter();
  const { clearCart } = useCart();

  const [status, setStatus] = useState<PaymentStatus>(initialStatus);
  const [statusMsg, setStatusMsg] = useState<string>(
    initialStatus === 'processing'
      ? 'Your bank transfer or payment is currently processing on Paystack. This page checks automatically.'
      : initialStatus === 'failed'
      ? 'The previous payment attempt did not go through. Your order items are reserved — you can safely retry.'
      : 'Waiting for payment confirmation. If you just sent a bank transfer, we are checking automatically.'
  );
  const [isChecking, setIsChecking] = useState(false);
  const [isLaunchingPay, setIsLaunchingPay] = useState(false);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollCountRef = useRef(0);
  const unmountedRef = useRef(false);
  const didClearCartRef = useRef(false);

  // Clear cart & pending recovery state ONLY ONCE when server confirms 'paid'
  useEffect(() => {
    if (status === 'paid' && !didClearCartRef.current) {
      didClearCartRef.current = true;
      clearCart();
      try {
        const raw = localStorage.getItem('deendrip_pending_payment_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (!parsed?.orderReference || parsed.orderReference === orderReference) {
            localStorage.removeItem('deendrip_pending_payment_v1');
          }
        }
      } catch {
        // ignore storage errors
      }
    }
  }, [status, orderReference, clearCart]);

  const checkStatusOnce = async (manual = false) => {
    if (manual) setIsChecking(true);
    try {
      const qs = new URLSearchParams({ orderReference });
      if (accessToken) qs.set('token', accessToken);
      const res = await fetch(`/api/payment/status?${qs.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || unmountedRef.current) return false;

      if (data.authorizationUrl) {
        setAuthUrl(data.authorizationUrl);
      }
      if (data.message) {
        setStatusMsg(data.message);
      }

      if (data.paymentStatus === 'paid') {
        setStatus('paid');
        clearCart();
        try {
          localStorage.removeItem('deendrip_pending_payment_v1');
        } catch {}
        router.refresh();
        return true;
      }

      if (data.paymentStatus) {
        setStatus(data.paymentStatus);
      }

      return Boolean(data.terminal);
    } catch {
      if (manual) {
        setStatusMsg('Connection interrupted while checking status. Please tap Check Status again.');
      }
      return false;
    } finally {
      if (manual && !unmountedRef.current) {
        setIsChecking(false);
      }
    }
  };

  // Sensible exponential-backoff polling for unresolved payments; cleans up on terminal state or unmount
  useEffect(() => {
    unmountedRef.current = false;
    if (['paid', 'cancelled', 'expired', 'refunded'].includes(status)) {
      return;
    }

    const scheduleNext = () => {
      if (unmountedRef.current || pollCountRef.current >= 24) return;
      const attempt = pollCountRef.current;
      const delayMs =
        attempt < 3 ? 4000 : attempt < 7 ? 7000 : attempt < 14 ? 11000 : 16000;

      timerRef.current = setTimeout(async () => {
        pollCountRef.current += 1;
        const done = await checkStatusOnce(false);
        if (!done && !unmountedRef.current) {
          scheduleNext();
        }
      }, delayMs);
    };

    scheduleNext();

    return () => {
      unmountedRef.current = true;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [status, orderReference, accessToken]);

  const handleResumeOrRetry = async (forceNew: boolean) => {
    setIsLaunchingPay(true);
    setStatusMsg('Opening secure payment window...');
    try {
      const res = await fetch('/api/payment/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReference,
          accessToken: accessToken || undefined,
          forceNewAttempt: forceNew,
        }),
      });

      const data = await res.json().catch(() => null);
      if (data?.alreadyPaid) {
        setStatus('paid');
        router.refresh();
        return;
      }

      if (data?.alreadyProcessing) {
        setStatus('processing');
        setStatusMsg(
          data.message ||
            'Your previous bank transfer is currently processing. No second charge was initiated.'
        );
        return;
      }

      if (!res.ok || !data?.authorizationUrl) {
        setStatusMsg(data?.error || 'Could not start payment right now. Please try again.');
        return;
      }

      await launchPaystackInDeenDrip({
        accessCode: data.accessCode,
        authorizationUrl: data.authorizationUrl,
        onSuccess: async returnedRef => {
          setStatusMsg('Verifying payment confirmation...');
          await fetch('/api/payment/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderReference,
              paymentReference: returnedRef || data.reference,
              accessToken: accessToken || undefined,
            }),
          }).catch(() => {});
          await checkStatusOnce(true);
        },
        onCancel: () => {
          setStatusMsg('Payment window closed. Tap Complete Payment whenever you are ready.');
          void checkStatusOnce(false);
        },
      });
    } catch {
      setStatusMsg('Network error connecting to Paystack. Please check your internet and retry.');
    } finally {
      setIsLaunchingPay(false);
    }
  };

  if (status === 'paid') {
    return null;
  }

  const isProcessing = status === 'processing';
  const isFailed = status === 'failed';
  const isClosed = status === 'cancelled' || status === 'expired';

  return (
    <div
      style={{
        margin: '0 0 1.75rem 0',
        padding: '1.25rem 1.35rem',
        borderRadius: '10px',
        border: isFailed
          ? '1px solid rgba(239, 68, 68, 0.35)'
          : '1px solid rgba(2, 132, 199, 0.35)',
        backgroundColor: isFailed
          ? 'rgba(239, 68, 68, 0.06)'
          : 'rgba(2, 132, 199, 0.06)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
          marginBottom: '0.55rem',
        }}
      >
        <strong style={{ fontSize: '0.92rem', color: 'var(--text-primary)' }}>
          {isProcessing
            ? 'Payment Confirmation in Progress'
            : isFailed
            ? 'Payment Not Completed'
            : isClosed
            ? `Order ${status.toUpperCase()}`
            : 'Awaiting Payment Confirmation'}
        </strong>
        <span
          style={{
            fontSize: '0.75rem',
            fontWeight: 700,
            padding: '0.2rem 0.55rem',
            borderRadius: '999px',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-light)',
            color: isFailed ? '#ef4444' : 'var(--accent-primary)',
          }}
        >
          Amount Due: {formatNaira(totalKobo)}
        </span>
      </div>

      <p
        style={{
          fontSize: '0.84rem',
          color: 'var(--text-secondary)',
          lineHeight: 1.55,
          margin: '0 0 1rem 0',
        }}
      >
        {statusMsg}
      </p>

      {!isClosed && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
          <button
            type="button"
            onClick={() => checkStatusOnce(true)}
            disabled={isChecking || isLaunchingPay}
            className="btn btn-outline"
            style={{ height: '42px', fontSize: '0.8rem', padding: '0 1rem' }}
          >
            {isChecking ? 'Checking Paystack...' : 'Check Payment Status'}
          </button>

          {!isProcessing && (
            <button
              type="button"
              onClick={() => handleResumeOrRetry(isFailed)}
              disabled={isLaunchingPay || isChecking}
              className="btn btn-sky"
              style={{ height: '42px', fontSize: '0.8rem', padding: '0 1.15rem' }}
            >
              {isLaunchingPay
                ? 'Opening Paystack...'
                : isFailed
                ? `Retry Payment (${formatNaira(totalKobo)}) →`
                : `Complete Payment (${formatNaira(totalKobo)}) →`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
