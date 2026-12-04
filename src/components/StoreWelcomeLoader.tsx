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
    // Remove pre-hydration white shield once React has painted the welcome overlay (or skipped it)
    try {
      document.documentElement.removeAttribute('data-welcome-pending');
    } catch {}
  }, []);

  useEffect(() => {
    if (phase !== 'active') return;
    const t = window.setTimeout(() => setPhase('exiting'), 2100);
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'exiting') return;
    const t = window.setTimeout(() => setPhase('done'), 460);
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
      {/* Subtle sky-blue editorial wave accents */}
      <svg className={styles.waveTopLeft} viewBox="0 0 320 220" fill="none">
        <path
          d="M-30 140C40 90 110 40 240 -20L320 -20C210 75 95 145 -30 210Z"
          fill="rgba(56, 189, 248, 0.16)"
        />
        <path
          d="M-10 185C80 120 175 65 295 0"
          stroke="rgba(56, 189, 248, 0.35)"
          strokeWidth="1.5"
        />
      </svg>

      <svg className={styles.waveBottomRight} viewBox="0 0 320 220" fill="none">
        <path
          d="M350 75C275 130 205 180 75 240L-10 240C105 145 220 75 350 10Z"
          fill="rgba(56, 189, 248, 0.18)"
        />
        <path
          d="M335 35C240 105 145 160 25 225"
          stroke="rgba(56, 189, 248, 0.35)"
          strokeWidth="1.5"
        />
      </svg>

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

        {/* Welcome Greeting */}
        <div className={styles.welcomeBlock}>
          <span className={styles.welcomeEyebrow}>WELCOME TO</span>
          <h1 className={styles.welcomeBrand}>Deen Drip</h1>
          <p className={styles.welcomeSlogan}>Drip Different.</p>
          <svg className={styles.sloganArc} viewBox="0 0 180 14" fill="none">
            <path
              d="M6 10C58 2 122 2 174 9"
              stroke="#38bdf8"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Minimalist Spinner + Loading */}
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
