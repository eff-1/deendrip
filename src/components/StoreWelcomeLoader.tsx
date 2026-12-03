'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import styles from './StoreWelcomeLoader.module.css';

const WELCOME_TS_KEY = 'deendrip_welcome_ts_v2';
const COOLDOWN_MS = 10 * 60 * 1000; // Replay smoothly if returning after 10+ minutes or in a fresh tab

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
    if (path.startsWith('/checkout') || path.startsWith('/order') || path.startsWith('/reset-password')) {
      return false;
    }

    const params = new URLSearchParams(window.location.search);
    if (params.has('google_auth') || params.has('google_error') || params.has('code') || params.has('signin')) {
      return false;
    }

    const lastShown = Number(sessionStorage.getItem(WELCOME_TS_KEY) || '0');
    if (lastShown > 0 && Date.now() - lastShown < COOLDOWN_MS) {
      return false;
    }

    sessionStorage.setItem(WELCOME_TS_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

export default function StoreWelcomeLoader() {
  const isClient = useSyncExternalStore(subscribeNoop, getClientSnapshot, getServerSnapshot);
  const [phase, setPhase] = useState<'active' | 'seam' | 'exiting' | 'done'>(() =>
    typeof window !== 'undefined' && shouldPlayWelcome() ? 'active' : 'done'
  );
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    if (phase !== 'active') return;

    const start = performance.now();
    const duration = 1750; // Smooth 1.75s count-up + 0.78s split-shutter reveal (~2.5s total)
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      // Ease-out cubic curve so progress feels snappy at first and lands crisply on 100%
      const eased = 1 - Math.pow(1 - t, 2.6);
      setPercent(Math.min(100, Math.round(eased * 100)));

      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setPhase('seam');
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [phase]);

  useEffect(() => {
    if (phase === 'seam') {
      const t = window.setTimeout(() => setPhase('exiting'), 180);
      return () => window.clearTimeout(t);
    }
    if (phase === 'exiting') {
      const t = window.setTimeout(() => setPhase('done'), 800);
      return () => window.clearTimeout(t);
    }
  }, [phase]);

  if (!isClient || phase === 'done') {
    return null;
  }

  const stageCaption =
    percent < 38
      ? 'Lagos Atelier'
      : percent < 78
      ? 'Faith-Driven Streetwear'
      : 'Wear Your Deen';

  return (
    <div
      className={`${styles.root} ${phase === 'exiting' ? styles.rootExiting : ''}`}
      aria-hidden="true"
    >
      <div className={styles.shutterTop} />
      <div className={styles.shutterBottom} />
      <div
        className={`${styles.horizonSeam} ${
          phase === 'seam' || phase === 'exiting' ? styles.seamActive : ''
        }`}
      />
      <div className={styles.gridOverlay} />

      <div className={styles.stage}>
        <div className={styles.eyebrowPill}>
          <span className={styles.pulseDot} />
          <span>AW-26 Official Flagship</span>
        </div>

        <div className={styles.logoBox}>
          <Image
            src="/assets/brand/deen-drip-logo-white.png"
            alt="Deen Drip"
            width={186}
            height={52}
            priority
            style={{ height: '42px', width: 'auto', objectFit: 'contain' }}
          />
        </div>

        <div className={styles.meterWrap}>
          <div className={styles.meterTopRow}>
            <span className={styles.phaseLabel}>{stageCaption}</span>
            <span className={styles.percentValue}>{String(percent).padStart(2, '0')}%</span>
          </div>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${percent}%` }} />
          </div>
        </div>
      </div>

      <button
        type="button"
        className={styles.skipBtn}
        onClick={() => setPhase('exiting')}
        tabIndex={-1}
      >
        Enter Store →
      </button>
    </div>
  );
}
