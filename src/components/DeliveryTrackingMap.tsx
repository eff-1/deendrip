'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import styles from './DeliveryTrackingMap.module.css';

interface DeliveryTrackingMapProps {
  orderReference: string;
  deliveryAddress: string;
  deliveryCity: string;
  deliveryState: string;
  fulfillmentStatus: string;
  deliveryFeeKobo?: number;
  trackingReference?: string | null;
  showSupportBar?: boolean;
}

function getEstimatedWindow(state: string): string {
  const s = (state || '').toLowerCase();
  if (s.includes('lagos')) return '24–48 Hours';
  if (['oyo', 'ogun', 'osun', 'ondo', 'ekiti', 'edo'].some(w => s.includes(w))) {
    return '2–4 Business Days';
  }
  return '3–5 Business Days';
}

function extractDispatchPhone(trackingReference?: string | null): string | null {
  if (!trackingReference) return null;
  const digits = trackingReference.replace(/\D/g, '');
  if (digits.length >= 10) {
    if (digits.startsWith('0') && digits.length === 11) {
      return `234${digits.slice(1)}`;
    }
    return digits;
  }
  return null;
}

export default function DeliveryTrackingMap({
  orderReference,
  deliveryAddress,
  deliveryCity,
  deliveryState,
  fulfillmentStatus,
  trackingReference,
  showSupportBar = true,
}: DeliveryTrackingMapProps) {
  const [dispatchNoticeOpen, setDispatchNoticeOpen] = useState(false);

  const statusLower = (fulfillmentStatus || 'pending').toLowerCase();

  let activeStep = 1;
  if (statusLower === 'processing') activeStep = 2;
  if (statusLower === 'shipped' || statusLower === 'out_for_delivery' || statusLower === 'dispatched') {
    activeStep = 3;
  }
  if (statusLower === 'delivered') activeStep = 4;

  const isInTransit = activeStep === 3;
  const dispatchPhone = extractDispatchPhone(trackingReference);

  const whatsappMessage = encodeURIComponent(
    `Hello Dispatch, I am checking on my Deen Drip Order #${orderReference} (${deliveryCity}, ${deliveryState}).`
  );

  const steps = [
    { num: 1, label: 'Order Placed' },
    { num: 2, label: 'Packed' },
    { num: 3, label: 'In Transit' },
    { num: 4, label: 'Delivered' },
  ];

  // Coordinates along the downward-sloping winding road (viewBox 0 0 600 135)
  const vanCoords =
    activeStep === 1
      ? { left: '12%', top: '24%' }
      : activeStep === 2
      ? { left: '36%', top: '36%' }
      : activeStep === 3
      ? { left: '64%', top: '56%' }
      : { left: '86%', top: '70%' };

  return (
    <div className={styles.wrapper}>
      <div className={styles.hubCard}>
        {/* Header */}
        <div className={styles.headerRow}>
          <div className={styles.headerLeft}>
            <div className={styles.badgeMetaRow}>
              <span className={styles.liveBadge}>
                <span className={styles.liveDot} />
                <span>{activeStep === 4 ? 'DELIVERED' : 'LIVE TRACKING'}</span>
              </span>
              <span className={styles.orderRefMeta}>#{orderReference}</span>
            </div>

            <h2 className={styles.hubTitle}>Dispatch &amp; Delivery Route</h2>

            <p className={styles.routeSubline}>
              Lagos Studio →{' '}
              <strong>
                {deliveryCity}, {deliveryState}
              </strong>
            </p>
          </div>

          {dispatchPhone ? (
            <a
              href={`https://wa.me/${dispatchPhone}?text=${whatsappMessage}`}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.chatDispatchBtn}
            >
              <span>Chat with Dispatch</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setDispatchNoticeOpen(true)}
              className={styles.chatDispatchBtn}
            >
              <span>Chat with Dispatch</span>
            </button>
          )}
        </div>

        {dispatchNoticeOpen && (
          <div className={styles.dispatchNoticeBox} role="status">
            <span>
              Dispatch has not yet been connected. You will get a message for your dispatch contact info very soon.
            </span>
            <button
              type="button"
              onClick={() => setDispatchNoticeOpen(false)}
              className={styles.dispatchNoticeClose}
              aria-label="Dismiss notice"
            >
              ×
            </button>
          </div>
        )}

        {/* 4-Step Minimalist Stepper */}
        <div className={styles.stepperGrid}>
          {steps.map(step => {
            const isDone = activeStep > step.num || (step.num === 1 && activeStep === 1) || activeStep === 4;
            const isCurrent = activeStep === step.num;
            const lineDone = activeStep > step.num;

            return (
              <div
                key={step.num}
                className={`${styles.stepItem} ${lineDone ? styles.stepItemLineDone : ''}`}
              >
                <div
                  className={`${styles.stepNode} ${
                    isCurrent
                      ? styles.stepNodeCurrent
                      : isDone
                      ? styles.stepNodeDone
                      : ''
                  }`}
                >
                  {isDone ? '✓' : step.num}
                </div>
                <span
                  className={`${styles.stepText} ${
                    isCurrent || activeStep >= step.num ? styles.stepTextActive : ''
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Sloped Winding Road Map & Deen Drip Delivery Vehicle */}
        <div className={styles.monitorCard}>
          <div className={styles.monitorHeader}>
            <span>ROUTE PROGRESS</span>
            {trackingReference && (
              <span className={styles.waybillPill}>Waybill: {trackingReference}</span>
            )}
          </div>

          <div className={styles.slopedRoadWrap}>
            <svg
              viewBox="0 0 600 135"
              preserveAspectRatio="none"
              className={styles.slopedRoadSvg}
              aria-hidden="true"
            >
              {/* Road asphalt */}
              <path
                d="M 24 24 C 170 24, 240 52, 330 68 C 420 84, 480 108, 576 108"
                fill="none"
                stroke="#27272a"
                strokeWidth="20"
                strokeLinecap="round"
              />
              {/* Road dashed center markings */}
              <path
                d="M 24 24 C 170 24, 240 52, 330 68 C 420 84, 480 108, 576 108"
                fill="none"
                stroke="#71717a"
                strokeWidth="2"
                strokeDasharray="10 10"
                strokeLinecap="round"
              />
            </svg>

            {/* Origin & Destination Labels */}
            <div className={styles.roadOriginTag}>Lagos Hub</div>
            <div className={styles.roadDestTag}>{deliveryCity || deliveryState}</div>

            {/* Deen Drip Delivery Van facing right/downward along the sloped road */}
            <div
              className={`${styles.vanMarker} ${isInTransit ? styles.vanGliding : ''}`}
              style={{ left: vanCoords.left, top: vanCoords.top }}
              aria-hidden="true"
            >
              <svg width="46" height="26" viewBox="0 0 56 30" fill="none">
                {/* Cargo body */}
                <rect x="3" y="5" width="33" height="17" rx="2.5" fill="#18181b" stroke="#e4e4e7" strokeWidth="1.2" />
                {/* Subtle DD badge on van */}
                <text x="11" y="16" fill="#ffffff" fontSize="8" fontWeight="800" fontFamily="monospace">
                  DD
                </text>
                {/* Cab facing right */}
                <path
                  d="M36 9H46.5L52 15.5V22H36V9Z"
                  fill="#27272a"
                  stroke="#e4e4e7"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                {/* Windshield */}
                <path d="M38.5 11H45.2L49.2 15.5H38.5V11Z" fill="#d4d4d8" />
                {/* Wheels */}
                <circle cx="14" cy="23.5" r="4" fill="#09090b" stroke="#e4e4e7" strokeWidth="1.4" />
                <circle cx="44" cy="23.5" r="4" fill="#09090b" stroke="#e4e4e7" strokeWidth="1.4" />
              </svg>
            </div>
          </div>

          <div className={styles.monitorFooter}>
            <span>Est. Delivery: {getEstimatedWindow(deliveryState)}</span>
            <span title={deliveryAddress}>{deliveryAddress}</span>
          </div>
        </div>
      </div>

      {showSupportBar && (
        <div className={styles.supportBar}>
          <div className={styles.supportBarLeft}>
            <strong>Customer Support</strong>
            <p>
              Lagos orders dispatch within 24–48 hours; nationwide orders ship via tracked courier.
            </p>
          </div>
          <div className={styles.supportBarRight}>
            <Link href="/contact" className={styles.contactDeskBtn}>
              Contact Support
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
