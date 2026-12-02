'use client';

import React, { useEffect, useState } from 'react';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  type CookieConsentState,
} from '@/components/CookieConsentBanner';
import styles from './legal.module.css';

export default function CookieSettingsTrigger() {
  const [statusLabel, setStatusLabel] = useState<string>('Default (Essential Active)');

  useEffect(() => {
    const syncLabel = () => {
      try {
        const raw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
        if (!raw) {
          setStatusLabel('No custom choice saved yet (Essential Active)');
          return;
        }
        const parsed = JSON.parse(raw) as CookieConsentState;
        if (parsed.preferences && parsed.analytics) {
          setStatusLabel('All Cookies Accepted');
        } else if (!parsed.preferences && !parsed.analytics) {
          setStatusLabel('Essential Cookies Only');
        } else {
          setStatusLabel('Custom Cookie Preferences Saved');
        }
      } catch {
        setStatusLabel('Essential Cookies Active');
      }
    };

    syncLabel();
    window.addEventListener('deendrip:cookie-consent-updated', syncLabel);
    return () => window.removeEventListener('deendrip:cookie-consent-updated', syncLabel);
  }, []);

  const handleOpen = () => {
    window.dispatchEvent(new CustomEvent('deendrip:open-cookie-settings'));
  };

  return (
    <div className={styles.controlBanner}>
      <div className={styles.controlText}>
        <span className={styles.controlTitle}>Your Current Cookie Status: {statusLabel}</span>
        <span className={styles.controlSub}>
          You can update or withdraw optional cookie permissions at any time with one click.
        </span>
      </div>
      <div className={styles.controlActions}>
        <button type="button" onClick={handleOpen} className={styles.manageBtn}>
          Manage Cookie Preferences
        </button>
      </div>
    </div>
  );
}
