'use client';

import React from 'react';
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

export default function DeliveryTrackingMap({
  orderReference,
  deliveryAddress,
  deliveryCity,
  deliveryState,
  fulfillmentStatus,
  trackingReference,
  showSupportBar = true,
}: DeliveryTrackingMapProps) {
  const statusLower = (fulfillmentStatus || 'pending').toLowerCase();

  let activeStep = 1;
  if (statusLower === 'processing') activeStep = 2;
  if (statusLower === 'shipped' || statusLower === 'out_for_delivery' || statusLower === 'dispatched') {
    activeStep = 3;
  }
  if (statusLower === 'delivered') activeStep = 4;

  const progressPercent =
    activeStep === 1 ? 38 : activeStep === 2 ? 58 : activeStep === 3 ? 80 : 96;

  const whatsappMessage = encodeURIComponent(
    `Hello Deen Drip Dispatch Desk, I would like an update on Order #${orderReference} (${deliveryCity}, ${deliveryState}).`
  );

  const steps = [
    { num: 1, label: 'Order Placed' },
    { num: 2, label: 'Quality Check & Packed' },
    { num: 3, label: 'In Transit with Courier' },
    { num: 4, label: 'Delivered' },
  ];

  return (
    <div className={styles.wrapper}>
      <div className={styles.hubCard}>
        {/* Top Row: Live Badge + Heading + WhatsApp Dispatch Button */}
        <div className={styles.headerRow}>
          <div className={styles.headerLeft}>
            <div className={styles.badgeMetaRow}>
              <span className={styles.liveBadge}>
                <span className={styles.liveDot} />
                <span>LIVE TRACKING</span>
              </span>
              <span className={styles.orderRefMeta}>Order #{orderReference}</span>
            </div>

            <h2 className={styles.hubTitle}>Dispatch &amp; Transit Hub</h2>

            <p className={styles.routeSubline}>
              Origin: Deen Drip Lagos Studio Hub → Destination:{' '}
              <strong>
                {deliveryCity}, {deliveryState}
              </strong>
            </p>
          </div>

          <a
            href={`https://wa.me/2349064147689?text=${whatsappMessage}`}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.chatDispatchBtn}
          >
            <span>Chat with Dispatch</span>
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 3C6.48 3 2 6.92 2 11.75c0 2.18.92 4.18 2.45 5.71-.18 1.24-.68 2.57-1.36 3.54 1.62-.2 3.38-.78 4.65-1.56 1.32.45 2.75.7 4.26.7 5.52 0 10-3.92 10-8.75S17.52 3 12 3zm-4 9.75a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm4 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm4 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
            </svg>
          </a>
        </div>

        {/* 4-Step Mature Fulfillment Stepper */}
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
                  {isDone ? (
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    step.num
                  )}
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

        {/* Inner Dark Slate Real-Time Logistics Route Monitor */}
        <div className={styles.monitorCard}>
          <div className={styles.monitorHeader}>
            <div className={styles.monitorHeaderLeft}>
              <span className={styles.monitorDot} />
              <span>REAL-TIME LOGISTICS ROUTE MONITOR</span>
            </div>
            {trackingReference && (
              <span className={styles.waybillPill}>Waybill: {trackingReference}</span>
            )}
          </div>

          <div className={styles.corridorRow}>
            {/* Origin Hub */}
            <div className={styles.corridorEndpoint}>
              <div className={styles.endpointIconWrap} aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <rect x="4" y="3" width="10" height="18" rx="1.5" fill="#475569" stroke="#94a3b8" strokeWidth="1.3" />
                  <rect x="14" y="8" width="6" height="13" rx="1" fill="#334155" stroke="#94a3b8" strokeWidth="1.3" />
                  <rect x="6.5" y="6" width="2" height="2" rx="0.4" fill="#bae6fd" />
                  <rect x="9.5" y="6" width="2" height="2" rx="0.4" fill="#bae6fd" />
                  <rect x="6.5" y="10" width="2" height="2" rx="0.4" fill="#bae6fd" />
                  <rect x="9.5" y="10" width="2" height="2" rx="0.4" fill="#bae6fd" />
                  <rect x="6.5" y="14" width="2" height="2" rx="0.4" fill="#bae6fd" />
                  <rect x="9.5" y="14" width="2" height="2" rx="0.4" fill="#bae6fd" />
                  <rect x="16" y="11" width="2" height="2" rx="0.4" fill="#bae6fd" />
                  <rect x="16" y="15" width="2" height="2" rx="0.4" fill="#bae6fd" />
                </svg>
              </div>
              <div className={styles.endpointText}>
                <strong>Lagos Hub Central</strong>
                <span>Main Fulfillment Center</span>
              </div>
            </div>

            {/* Progress Beam & Vector Delivery Van */}
            <div className={styles.progressTrackWrap} aria-hidden="true">
              <div className={styles.progressTrackBg}>
                <div
                  className={styles.progressTrackFill}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div
                className={styles.truckMarker}
                style={{ left: `${progressPercent}%` }}
              >
                <svg width="30" height="20" viewBox="0 0 34 22" fill="none">
                  {/* Cargo Box */}
                  <rect x="11" y="3" width="20" height="13" rx="2" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
                  {/* Cab */}
                  <path
                    d="M3 10.5L6.2 6.5H11V16H3V10.5Z"
                    fill="#60a5fa"
                    stroke="#93c5fd"
                    strokeWidth="0.9"
                  />
                  {/* Windshield */}
                  <path d="M4.6 10.2L6.8 7.5H10V10.2H4.6Z" fill="#1e293b" />
                  {/* Chassis */}
                  <rect x="2.5" y="15.2" width="29" height="1.8" rx="0.9" fill="#475569" />
                  {/* Wheels */}
                  <circle cx="8" cy="17.5" r="2.8" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1.2" />
                  <circle cx="25" cy="17.5" r="2.8" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1.2" />
                </svg>
              </div>
            </div>

            {/* Destination */}
            <div className={styles.corridorEndpoint}>
              <div className={styles.endpointIconWrap} aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#cbd5e1"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
              </div>
              <div className={styles.endpointText}>
                <strong>{deliveryCity || deliveryState}</strong>
                <span title={deliveryAddress}>{deliveryAddress}</span>
              </div>
            </div>
          </div>

          <div className={styles.monitorFooter}>
            <span className={styles.monitorFooterItem}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span>Estimated Delivery: {getEstimatedWindow(deliveryState)}</span>
            </span>

            <span className={styles.monitorFooterItem}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <polyline points="9 12 11 14 15 10" />
              </svg>
              <span>
                {trackingReference
                  ? `Courier Waybill Active (${trackingReference})`
                  : 'Courier Handover: Active Tamper-Proof Seal'}
              </span>
            </span>
          </div>
        </div>
      </div>

      {showSupportBar && (
        <div className={styles.supportBar}>
          <div className={styles.supportBarLeft}>
            <strong>Customer Support &amp; Dispatch</strong>
            <p>
              Orders placed from Lagos dispatch within 24–48 hours; nationwide orders ship via tracked courier.
            </p>
          </div>

          <div className={styles.supportBarRight}>
            <a
              href={`mailto:orders@deendrip.shop?subject=Order%20${encodeURIComponent(orderReference)}`}
              className={styles.supportEmailLink}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
              <div>
                Email <span>orders@deendrip.shop</span>
              </div>
            </a>

            <Link href="/contact" className={styles.contactDeskBtn}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
              </svg>
              <span>Contact Desk</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
