'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ALL_NIGERIAN_STATES } from '@/lib/shipping';
import { getLgasForState } from '@/lib/nigeriaLgas';
import { validatePhoneInput } from '@/lib/validation';

interface SessionCustomer {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  streetAddress: string;
  city: string;
  state: string;
}

const DEFER_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours if dismissed via "Do this later"

function isProfileComplete(c: SessionCustomer | null): boolean {
  if (!c) return true;
  return Boolean(c.phone?.trim() && c.streetAddress?.trim() && c.city?.trim());
}

export default function CustomerOnboardingPrompt() {
  const pathname = usePathname();
  const [customer, setCustomer] = useState<SessionCustomer | null>(null);
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [phone, setPhone] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [stateName, setStateName] = useState('Lagos');
  const [city, setCity] = useState('Ikeja');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSuppressedRoute =
    pathname?.startsWith('/checkout') ||
    pathname?.startsWith('/order') ||
    pathname?.startsWith('/reset-password') ||
    pathname?.startsWith('/unsubscribe');

  const evaluateCustomer = (c: SessionCustomer | null) => {
    setCustomer(c);
    if (!c || isProfileComplete(c)) {
      setVisible(false);
      return;
    }

    try {
      const deferKey = `deendrip_onboarding_later_${c.id}`;
      const rawDefer = localStorage.getItem(deferKey);
      if (rawDefer && Number(rawDefer) > Date.now()) {
        setVisible(false);
        return;
      }
    } catch {
      // Ignore storage failures
    }

    setPhone(c.phone || '');
    setStreetAddress(c.streetAddress || '');
    setStateName(c.state || 'Lagos');
    setCity(c.city || getLgasForState(c.state || 'Lagos')[0] || 'Ikeja');
    setVisible(true);
  };

  useEffect(() => {
    if (isSuppressedRoute) {
      return;
    }

    let cancelled = false;
    fetch('/api/customer/session')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.authenticated && data.customer) {
          evaluateCustomer(data.customer);
        } else {
          setCustomer(null);
          setVisible(false);
        }
      })
      .catch(() => {});

    const onSessionChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ customer?: SessionCustomer | null }>).detail;
      if (detail && 'customer' in detail) {
        evaluateCustomer(detail.customer || null);
      } else {
        fetch('/api/customer/session')
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => evaluateCustomer(data?.authenticated ? data.customer : null))
          .catch(() => {});
      }
    };

    window.addEventListener('deendrip:session-changed', onSessionChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('deendrip:session-changed', onSessionChanged);
    };
  }, [isSuppressedRoute]);

  if (!visible || !customer || isSuppressedRoute) return null;

  const lgas = getLgasForState(stateName);

  const handleLater = () => {
    try {
      localStorage.setItem(
        `deendrip_onboarding_later_${customer.id}`,
        String(Date.now() + DEFER_DURATION_MS)
      );
    } catch {
      // Ignore storage errors
    }
    setExpanded(false);
    setVisible(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const phoneCheck = validatePhoneInput(phone);
    if (!phoneCheck.valid) {
      setError(phoneCheck.error || 'Enter a valid WhatsApp / delivery phone number.');
      return;
    }
    if (streetAddress.trim().length < 4) {
      setError('Please enter your delivery street address.');
      return;
    }
    if (city.trim().length < 2) {
      setError('Please select or enter your city / LGA.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/customer/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phoneCheck.normalized,
          streetAddress: streetAddress.trim(),
          city: city.trim(),
          state: stateName,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not save delivery details.');
        return;
      }

      const updated: SessionCustomer = {
        ...customer,
        phone: phoneCheck.normalized,
        streetAddress: streetAddress.trim(),
        city: city.trim(),
        state: stateName,
      };
      try {
        localStorage.removeItem(`deendrip_onboarding_later_${customer.id}`);
        localStorage.setItem(
          'deendrip_customer',
          JSON.stringify({ ...updated, name: updated.fullName })
        );
        window.dispatchEvent(new CustomEvent('deendrip:session-changed', { detail: { customer: updated } }));
      } catch {
        // Ignore storage errors
      }
      setVisible(false);
    } catch {
      setError('Network error while saving profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside
      aria-label="Complete your account setup"
      style={{
        position: 'fixed',
        right: '16px',
        bottom: '20px',
        zIndex: 920,
        width: 'min(390px, calc(100vw - 32px))',
        backgroundColor: 'var(--bg-card)',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-strong)',
        borderRadius: '14px',
        boxShadow: '0 20px 44px rgba(10, 10, 12, 0.16)',
        padding: '16px 18px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div>
          <p
            style={{
              fontSize: '0.68rem',
              fontWeight: 800,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: 'var(--accent-primary)',
              marginBottom: '4px',
            }}
          >
            Welcome to Deen Drip
          </p>
          <h3 style={{ fontSize: '0.98rem', fontWeight: 800, margin: 0, lineHeight: 1.25 }}>
            Let&apos;s get your account ready.
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '5px 0 0 0', lineHeight: 1.4 }}>
            Add your delivery details to make your next order quicker and easier.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLater}
          aria-label="Dismiss setup prompt"
          style={{
            color: 'var(--text-muted)',
            fontSize: '0.9rem',
            lineHeight: 1,
            padding: '2px 4px',
          }}
        >
          ✕
        </button>
      </div>

      {!expanded ? (
        <div style={{ display: 'flex', gap: 8, marginTop: '12px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="btn btn-sky btn-sm"
            style={{ flex: '1 1 auto', justifyContent: 'center' }}
          >
            Continue setup
          </button>
          <button
            type="button"
            onClick={handleLater}
            className="btn btn-outline btn-sm"
            style={{ flex: '0 0 auto' }}
          >
            Do this later
          </button>
        </div>
      ) : (
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
          {error && (
            <div style={{ color: '#b91c1c', background: '#fef2f2', padding: '7px 10px', borderRadius: 6, fontSize: '0.76rem', fontWeight: 600 }}>
              {error}
            </div>
          )}
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="WhatsApp / Delivery Phone (e.g. 0803...)"
            required
            style={{
              padding: '9px 11px',
              borderRadius: 7,
              border: '1px solid var(--border-strong)',
              backgroundColor: 'var(--bg-primary)',
              color: 'var(--text-primary)',
              fontSize: '0.85rem',
            }}
          />
          <input
            type="text"
            value={streetAddress}
            onChange={(e) => setStreetAddress(e.target.value)}
            placeholder="Delivery street address"
            required
            style={{
              padding: '9px 11px',
              borderRadius: 7,
              border: '1px solid var(--border-strong)',
              backgroundColor: 'var(--bg-primary)',
              color: 'var(--text-primary)',
              fontSize: '0.85rem',
            }}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <select
              value={stateName}
              onChange={(e) => {
                const nextState = e.target.value;
                setStateName(nextState);
                const nextLgas = getLgasForState(nextState);
                setCity(nextLgas[0] || '');
              }}
              style={{
                padding: '9px 10px',
                borderRadius: 7,
                border: '1px solid var(--border-strong)',
                backgroundColor: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                fontSize: '0.82rem',
              }}
            >
              {ALL_NIGERIAN_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {lgas.length > 0 ? (
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                style={{
                  padding: '9px 10px',
                  borderRadius: 7,
                  border: '1px solid var(--border-strong)',
                  backgroundColor: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.82rem',
                }}
              >
                {lgas.map((lga) => (
                  <option key={lga} value={lga}>
                    {lga}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City / LGA"
                required
                style={{
                  padding: '9px 10px',
                  borderRadius: 7,
                  border: '1px solid var(--border-strong)',
                  backgroundColor: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.82rem',
                }}
              />
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
            <button type="submit" disabled={saving} className="btn btn-sky btn-sm" style={{ flex: 1, justifyContent: 'center' }}>
              {saving ? 'Saving...' : 'Save delivery details'}
            </button>
            <button type="button" onClick={handleLater} className="btn btn-outline btn-sm">
              Later
            </button>
          </div>
        </form>
      )}
    </aside>
  );
}
