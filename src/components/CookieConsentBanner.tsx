'use client';

import React, { useEffect, useState, useCallback, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './CookieConsentBanner.module.css';

export interface CookieConsentState {
  essential: true;
  preferences: boolean;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
}

export const COOKIE_CONSENT_STORAGE_KEY = 'deendrip_cookie_consent_v1';
export const COOKIE_CONSENT_COOKIE_NAME = 'deendrip_cookie_consent';

export function readStoredConsent(): CookieConsentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.essential === true) {
      return {
        essential: true,
        preferences: Boolean(parsed.preferences),
        analytics: Boolean(parsed.analytics),
        marketing: Boolean(parsed.marketing),
        updatedAt: String(parsed.updatedAt || new Date().toISOString()),
      };
    }
  } catch {
    // Ignore storage read issues
  }
  return null;
}

export function hasOptionalCookieConsent(
  category: 'preferences' | 'analytics' | 'marketing'
): boolean {
  const consent = readStoredConsent();
  if (!consent) return false;
  return Boolean(consent[category]);
}

function persistConsent(next: CookieConsentState) {
  try {
    localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(next));
    const compactValue = encodeURIComponent(
      `e:1|p:${next.preferences ? 1 : 0}|a:${next.analytics ? 1 : 0}|m:${next.marketing ? 1 : 0}`
    );
    document.cookie = `${COOKIE_CONSENT_COOKIE_NAME}=${compactValue}; Max-Age=31536000; Path=/; SameSite=Lax`;
    window.dispatchEvent(new CustomEvent('deendrip:cookie-consent-updated', { detail: next }));
  } catch {
    // Ignore storage write issues
  }
}

const emptySubscribe = () => () => {};

export default function CookieConsentBanner() {
  const pathname = usePathname();
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [preferences, setPreferences] = useState(() => readStoredConsent()?.preferences ?? false);
  const [analytics, setAnalytics] = useState(() => readStoredConsent()?.analytics ?? false);
  const [marketing, setMarketing] = useState(() => readStoredConsent()?.marketing ?? false);

  const isSuppressedCheckoutFlow =
    Boolean(pathname?.startsWith('/checkout')) ||
    Boolean(pathname?.startsWith('/order')) ||
    Boolean(pathname?.startsWith('/unsubscribe'));

  // Trigger contextually once browsing begins (scroll or meaningful interaction) when no consent choice exists
  useEffect(() => {
    if (!mounted || isSuppressedCheckoutFlow) return;

    const existing = readStoredConsent();
    if (existing) {
      return;
    }

    let triggered = false;
    const triggerContextualPrompt = () => {
      if (triggered || readStoredConsent()) return;
      triggered = true;
      setVisible(true);
    };

    const onScroll = () => {
      if (window.scrollY > 220) {
        triggerContextualPrompt();
      }
    };

    const onInteraction = (ev: Event) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('a[href*="/products"], a[href*="/shop"], button[aria-label*="bag" i], button[aria-label*="cart" i]')) {
        window.setTimeout(triggerContextualPrompt, 450);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('click', onInteraction, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('click', onInteraction);
    };
  }, [mounted, isSuppressedCheckoutFlow]);

  // Allow `/cookies` page or footer trigger to reopen preferences anytime
  useEffect(() => {
    const handleOpenSettings = () => {
      const existing = readStoredConsent();
      if (existing) {
        setPreferences(existing.preferences);
        setAnalytics(existing.analytics);
        setMarketing(existing.marketing);
      }
      setExpanded(true);
      setVisible(true);
    };

    window.addEventListener('deendrip:open-cookie-settings', handleOpenSettings);
    return () => window.removeEventListener('deendrip:open-cookie-settings', handleOpenSettings);
  }, []);

  const saveAndClose = useCallback((prefs: boolean, stats: boolean, mkt: boolean) => {
    persistConsent({
      essential: true,
      preferences: prefs,
      analytics: stats,
      marketing: mkt,
      updatedAt: new Date().toISOString(),
    });
    setVisible(false);
    setExpanded(false);
  }, []);

  if (!mounted || isSuppressedCheckoutFlow) return null;

  return (
    <aside
      className={`${styles.wrapper} ${visible ? styles.wrapperVisible : ''}`}
      aria-label="Cookie preferences"
      role="region"
    >
      <div className={styles.card}>
        <div className={styles.topRow}>
          <div className={styles.badgeTitle}>
            <span className={styles.iconBox} aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5" />
                <path d="M8.5 8.5v.01" />
                <path d="M16 15.5v.01" />
                <path d="M12 12v.01" />
                <path d="M11 17v.01" />
                <path d="M7 14v.01" />
              </svg>
            </span>
            <h2 className={styles.heading}>Your Privacy &amp; Cookies</h2>
          </div>

          <button
            type="button"
            className={styles.closeBtn}
            onClick={() => saveAndClose(false, false, false)}
            aria-label="Reject optional cookies"
            title="Reject optional cookies"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <p className={styles.copy}>
          We use essential cookies to keep this site working smoothly and optional cookies to remember preferences and understand how visitors browse Deen Drip.{' '}
          <Link href="/cookies" className={styles.policyLink} onClick={() => setVisible(false)}>
            Read more
          </Link>
        </p>

        {expanded && (
          <div className={styles.prefsPanel}>
            <div className={styles.prefRow}>
              <div className={styles.prefInfo}>
                <span className={styles.prefTitle}>Essential Cookies</span>
                <span className={styles.prefDesc}>Necessary for core navigation, shopping bag, and account security.</span>
              </div>
              <span className={styles.alwaysBadge}>Always On</span>
            </div>

            <div className={styles.prefRow}>
              <div className={styles.prefInfo}>
                <span className={styles.prefTitle}>Analytics</span>
                <span className={styles.prefDesc}>Helps us understand how visitors browse and improve performance.</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={analytics}
                aria-label="Toggle analytics cookies"
                onClick={() => setAnalytics((v) => !v)}
                className={`${styles.switch} ${analytics ? styles.switchActive : ''}`}
              >
                <span className={styles.switchThumb} />
              </button>
            </div>

            <div className={styles.prefRow}>
              <div className={styles.prefInfo}>
                <span className={styles.prefTitle}>Marketing</span>
                <span className={styles.prefDesc}>Used to share relevant drop updates and seasonal announcements.</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={marketing}
                aria-label="Toggle marketing cookies"
                onClick={() => setMarketing((v) => !v)}
                className={`${styles.switch} ${marketing ? styles.switchActive : ''}`}
              >
                <span className={styles.switchThumb} />
              </button>
            </div>

            <div className={styles.prefRow}>
              <div className={styles.prefInfo}>
                <span className={styles.prefTitle}>Functional Preferences</span>
                <span className={styles.prefDesc}>Remembers your display theme and browsing preferences.</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences}
                aria-label="Toggle functional preference cookies"
                onClick={() => setPreferences((v) => !v)}
                className={`${styles.switch} ${preferences ? styles.switchActive : ''}`}
              >
                <span className={styles.switchThumb} />
              </button>
            </div>
          </div>
        )}

        <div className={styles.actions}>
          {expanded ? (
            <>
              <button
                type="button"
                className={styles.acceptBtn}
                onClick={() => saveAndClose(preferences, analytics, marketing)}
              >
                Save Preferences
              </button>
              <button
                type="button"
                className={styles.essentialBtn}
                onClick={() => saveAndClose(false, false, false)}
              >
                Reject Optional
              </button>
              <button
                type="button"
                className={styles.customizeBtn}
                onClick={() => saveAndClose(true, true, true)}
              >
                Accept All
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={styles.acceptBtn}
                onClick={() => saveAndClose(true, true, true)}
              >
                Accept All
              </button>
              <button
                type="button"
                className={styles.essentialBtn}
                onClick={() => saveAndClose(false, false, false)}
              >
                Reject Optional
              </button>
              <button
                type="button"
                className={styles.customizeBtn}
                onClick={() => setExpanded(true)}
              >
                Customize
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
