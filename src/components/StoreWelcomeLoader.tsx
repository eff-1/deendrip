'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import styles from './StoreWelcomeLoader.module.css';

const SESSION_FLAG = 'deendrip_welcome_seen_v1';

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function shouldShowWelcome(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const ua = navigator.userAgent || '';
    if (/bot|crawl|spider|slurp|mediapartners|lighthouse/i.test(ua)) return false;
    const params = new URLSearchParams(window.location.search);
    if (params.has('google_auth') || params.has('google_error') || params.has('code')) {
      sessionStorage.setItem(SESSION_FLAG, '1');
      return false;
    }
    if (sessionStorage.getItem(SESSION_FLAG) === '1') return false;
    sessionStorage.setItem(SESSION_FLAG, '1');
    return true;
  } catch {
    return false;
  }
}

export default function StoreWelcomeLoader() {
  const isClient = useSyncExternalStore(subscribeNoop, getClientSnapshot, getServerSnapshot);
  const [phase, setPhase] = useState<'idle' | 'active' | 'exiting' | 'done'>(() =>
    typeof window !== 'undefined' && shouldShowWelcome() ? 'active' : 'done'
  );

  useEffect(() => {
    if (phase !== 'active') return;
    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
    }, 640);
    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, 1060);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [phase]);

  if (!isClient || phase === 'done' || phase === 'idle') {
    return null;
  }

  return (
    <div
      className={`${styles.backdrop} ${phase === 'exiting' ? styles.exiting : ''}`}
      aria-hidden="true"
    >
      <div className={styles.inner}>
        <div className={styles.logoHalo}>
          <Image
            src="/assets/brand/deen-drip-logo-white.png"
            alt="Deen Drip"
            width={148}
            height={42}
            priority
            style={{ height: '34px', width: 'auto', objectFit: 'contain' }}
          />
        </div>
        <div className={styles.progressTrack}>
          <div className={styles.progressFill} />
        </div>
        <span className={styles.tagline}>Lagos · Faith-Driven Streetwear</span>
      </div>
    </div>
  );
}
