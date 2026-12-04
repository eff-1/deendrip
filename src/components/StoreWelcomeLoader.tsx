'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import styles from './StoreWelcomeLoader.module.css';

const WELCOME_SEEN_KEY = 'deendrip_welcome_seen_v3';

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function shouldPlayWelcome(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const ua = navigator.userAgent || '';
    if (/bot|crawl|spider|slurp|mediapartners|lighthouse/i.test(ua)) return false;

    const path = window.location.pathname || '/';
    if (path !== '/') return false;

    const params = new URLSearchParams(window.location.search);
    if (params.has('google_auth') || params.has('google_error') || params.has('code') || params.has('signin')) {
      return false;
    }

    if (sessionStorage.getItem(WELCOME_SEEN_KEY) === '1') {
      return false;
    }

    sessionStorage.setItem(WELCOME_SEEN_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export default function StoreWelcomeLoader() {
  const isClient = useSyncExternalStore(subscribeNoop, getClientSnapshot, getServerSnapshot);
  const [phase, setPhase] = useState<'active' | 'exiting' | 'done'>(() =>
    typeof window !== 'undefined' && shouldPlayWelcome() ? 'active' : 'done'
  );

  useEffect(() => {
    try {
      document.documentElement.removeAttribute('data-welcome-pending');
    } catch {}
  }, []);

  useEffect(() => {
    if (phase !== 'active') return;

    const minDelayMs = 1500;
    const maxCapMs = 4500;
    const startTime = Date.now();
    let cancelled = false;
    let exitTimer: ReturnType<typeof setTimeout> | null = null;

    const finishSplash = () => {
      if (cancelled) return;
      const elapsed = Date.now() - startTime;
      const waitMore = Math.max(0, minDelayMs - elapsed);
      exitTimer = setTimeout(() => {
        if (!cancelled) setPhase('exiting');
      }, waitMore);
    };

    const waitForHeroImages = () => {
      const heroImgs = Array.from(document.querySelectorAll('main section:first-of-type img')) as HTMLImageElement[];
      const allLoaded = heroImgs.length > 0 && heroImgs.every((img) => img.complete && img.naturalWidth > 0);
      if (allLoaded || document.readyState === 'complete') {
        finishSplash();
        return true;
      }
      return false;
    };

    if (!waitForHeroImages()) {
      const poll = setInterval(() => {
        if (waitForHeroImages()) {
          clearInterval(poll);
        }
      }, 120);

      const onLoad = () => {
        clearInterval(poll);
        finishSplash();
      };
      window.addEventListener('load', onLoad, { once: true });

      const capTimer = setTimeout(() => {
        clearInterval(poll);
        finishSplash();
      }, maxCapMs);

      return () => {
        cancelled = true;
        clearInterval(poll);
        clearTimeout(capTimer);
        if (exitTimer) clearTimeout(exitTimer);
        window.removeEventListener('load', onLoad);
      };
    }

    return () => {
      cancelled = true;
      if (exitTimer) clearTimeout(exitTimer);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'exiting') return;
    const t = window.setTimeout(() => setPhase('done'), 420);
    return () => window.clearTimeout(t);
  }, [phase]);

  if (!isClient || phase === 'done') {
    return null;
  }

  return (
    <div
      className={`${styles.root} ${phase === 'exiting' ? styles.rootExiting : ''}`}
      aria-hidden="true"
    >
      <div className={styles.stage}>
        {/* Calligraphy Logo */}
        <div className={styles.logoWrap}>
          <Image
            src="/assets/brand/deen-drip-logo-black.png"
            alt="Deen Drip"
            width={230}
            height={68}
            priority
            style={{ height: '54px', width: 'auto', objectFit: 'contain' }}
          />
        </div>

        <p className={styles.taglineTop}>FASHION &nbsp;&bull;&nbsp; STREETWEAR &nbsp;&bull;&nbsp; LIFESTYLE</p>

        {/* Studio Cap + Tee Showcase */}
        <div className={styles.showcaseWrap}>
          <div className={styles.showcaseCap}>
            <Image
              src="/assets/products/trucker-black.webp"
              alt=""
              width={160}
              height={130}
              priority
              className={styles.showcaseImg}
            />
          </div>
          <div className={styles.showcaseTee}>
            <Image
              src="/assets/products/deendrip-vt-shirt-black.jpeg"
              alt=""
              width={185}
              height={150}
              priority
              className={styles.showcaseImg}
            />
          </div>
        </div>

        {/* Monochrome Welcome Greeting (no underline) */}
        <div className={styles.welcomeBlock}>
          <span className={styles.welcomeEyebrow}>WELCOME TO</span>
          <h1 className={styles.welcomeBrand}>Deen Drip</h1>
          <p className={styles.welcomeSlogan}>Drip Different.</p>
        </div>

        {/* Minimalist Monochrome Spinner + Loading */}
        <div className={styles.spinnerBlock}>
          <div className={styles.spinnerRing} />
          <span className={styles.loadingText}>Loading...</span>
        </div>
      </div>

      <button
        type="button"
        className={styles.skipBtn}
        onClick={() => setPhase('exiting')}
        tabIndex={-1}
      >
        Skip →
      </button>
    </div>
  );
}
