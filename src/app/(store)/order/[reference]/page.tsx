import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { getOrderByReferenceAsync, validateAdminSession } from '@/lib/db';
import {
  ADMIN_COOKIE_NAME,
  CUSTOMER_SESSION_COOKIE,
  RECENT_ORDERS_COOKIE,
  hasRecentOrderCookieAccess,
  verifyOrderAccessToken,
  verifySignedCustomerToken,
} from '@/lib/auth';
import { getPaystackConfig, verifyAndReconcileOrderPayment } from '@/lib/payment';
import { formatNaira, formatDate } from '@/lib/formatters';
import DeliveryTrackingMap from '@/components/DeliveryTrackingMap';
import OrderPaymentRecoveryClient from './OrderPaymentRecoveryClient';
import styles from './order.module.css';

export const dynamic = 'force-dynamic';

function formatChannelLabel(channel?: string | null): string {
  if (!channel) return 'Paystack Checkout';
  const map: Record<string, string> = {
    card: 'Debit / Credit Card',
    bank_transfer: 'Bank Transfer (Paystack)',
    bank: 'Bank Account',
    ussd: 'USSD Banking',
    qr: 'QR Payment',
    mobile_money: 'Mobile Money',
  };
  return map[channel.toLowerCase()] || `Paystack (${channel})`;
}

function getEstimatedDeliveryText(state: string): string {
  const s = (state || '').toLowerCase();
  if (s.includes('lagos')) return '24 – 48 Hours (Lagos Dispatch)';
  if (['oyo', 'ogun', 'osun', 'ondo', 'ekiti', 'edo'].some(w => s.includes(w))) {
    return '2 – 4 Business Days (South-West & Benin Corridor)';
  }
  return '3 – 5 Business Days (Nationwide Tracked Courier)';
}

export default async function OrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams?: Promise<{ reference?: string; trxref?: string; token?: string }>;
}) {
  const { reference } = await params;
  const sParams = searchParams ? await searchParams : {};
  let order = await getOrderByReferenceAsync(reference);

  if (!order) {
    notFound();
  }

  // Enforce strict IDOR protection on order confirmation details
  const cookieStore = await cookies();
  const adminToken = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  const isAdmin = Boolean(adminToken && validateAdminSession(adminToken));

  const queryAccessToken = sParams.token || null;
  const hasValidUrlToken = Boolean(
    queryAccessToken &&
      verifyOrderAccessToken(queryAccessToken, order.orderReference, order.customerEmail)
  );

  const recentOrdersCookie = cookieStore.get(RECENT_ORDERS_COOKIE)?.value;
  const hasRecentCookie = hasRecentOrderCookieAccess(
    recentOrdersCookie,
    order.orderReference,
    order.customerEmail
  );

  const signedInCustomer = verifySignedCustomerToken(
    cookieStore.get(CUSTOMER_SESSION_COOKIE)?.value
  );

  const isSignedInOwner = Boolean(
    signedInCustomer &&
      signedInCustomer.email.toLowerCase() === order.customerEmail.trim().toLowerCase()
  );

  const isAuthorizedOwner = isAdmin || hasValidUrlToken || hasRecentCookie || isSignedInOwner;

  // If a DIFFERENT customer is signed in and lacks ownership proof -> block cross-customer IDOR!
  if (signedInCustomer && !isAuthorizedOwner) {
    return (
      <div className={styles.container}>
        <div className="container">
          <div className={styles.confirmationCard} style={{ textAlign: 'center', maxWidth: '540px' }}>
            <div className={styles.failedIcon}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </div>
            <h1 className={styles.title} style={{ fontSize: '1.35rem' }}>
              Order Access Restricted
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
              This order belongs to a different account. Please sign in with the email address used at checkout to view full receipt details.
            </p>
            <div className={styles.actionRow}>
              <Link href="/orders" className="btn btn-sky">
                View My Orders
              </Link>
              <Link href="/shop" className="btn btn-outline">
                Continue Shopping
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // If unauthenticated without token/cookie (e.g. cold link opened on another device), prompt verification
  if (!isAuthorizedOwner) {
    return (
      <div className={styles.container}>
        <div className="container">
          <div className={styles.confirmationCard} style={{ textAlign: 'center', maxWidth: '540px' }}>
            <div className={styles.pendingIcon}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </div>
            <h1 className={styles.title} style={{ fontSize: '1.35rem' }}>
              Verify Your Order
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
              To protect your delivery details, confirm your checkout email address to view Order{' '}
              <strong>{order.orderReference}</strong>.
            </p>
            <div className={styles.actionRow}>
              <Link
                href={`/orders?ref=${encodeURIComponent(order.orderReference)}`}
                className="btn btn-sky"
              >
                Verify & Track Order →
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Server-side Paystack reconciliation on redirect return (3D Secure, Bank Transfer, USSD)
  const paystackCallbackRef = sParams.reference || sParams.trxref || null;
  if (order.paymentStatus !== 'paid' && getPaystackConfig().secretKey) {
    const reconciled = await verifyAndReconcileOrderPayment({
      order,
      paymentReference: paystackCallbackRef,
      actor: 'return_reconcile',
    });
    order = reconciled.order;
  }

  const isPaid = order.paymentStatus === 'paid';
  const isProcessing = order.paymentStatus === 'processing';
  const isFailed =
    order.paymentStatus === 'failed' ||
    order.paymentStatus === 'cancelled' ||
    order.paymentStatus === 'expired';

  return (
    <div className={styles.container}>
      <div className="container">
        <div className={styles.confirmationCard}>
          <div className={styles.successHeader}>
            <div
              className={
                isPaid
                  ? styles.checkIcon
                  : isFailed
                  ? styles.failedIcon
                  : styles.pendingIcon
              }
            >
              {isPaid ? (
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : isFailed ? (
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              ) : (
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              )}
            </div>

            <h1 className={styles.title}>
              {isPaid
                ? 'Order Confirmed & Paid'
                : isProcessing
                ? 'Payment Processing'
                : isFailed
                ? `Payment ${order.paymentStatus.toUpperCase()}`
                : 'Order Reserved — Awaiting Payment'}
            </h1>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', maxWidth: '540px', margin: '0 auto' }}>
              {isPaid ? (
                <>
                  Thank you for shopping with Deen Drip. Your receipt confirmation has been sent to{' '}
                  <strong>{order.customerEmail}</strong>.
                </>
              ) : isProcessing ? (
                <>
                  We are confirming your transfer with Paystack. As soon as settlement arrives, a confirmation receipt will be emailed to{' '}
                  <strong>{order.customerEmail}</strong>.
                </>
              ) : (
                <>
                  Your order details are saved for <strong>{order.customerEmail}</strong>. Confirmation email will be sent once payment is verified.
                </>
              )}
            </p>

            <div className={styles.metaBadgesRow}>
              <div className={styles.orderRef}>Order #{order.orderReference}</div>
              {order.paymentReference && (
                <div className={styles.paymentMetaBadge}>
                  Pay Ref: {order.paymentReference}
                </div>
              )}
              {isPaid && (
                <div className={styles.paymentMetaBadge}>
                  Method: {formatChannelLabel(order.paymentChannel)}
                </div>
              )}
              {order.paidAt && (
                <div className={styles.paymentMetaBadge}>
                  Paid: {formatDate(order.paidAt)}
                </div>
              )}
            </div>
          </div>

          {/* Live Payment Recovery & Polling Controller (Clears cart on 'paid', polls pending transfers) */}
          <OrderPaymentRecoveryClient
            orderReference={order.orderReference}
            initialStatus={order.paymentStatus}
            totalKobo={order.totalKobo}
            accessToken={queryAccessToken}
          />

          <div className={styles.detailsGrid}>
            <div className={styles.detailCol}>
              <h3>Contact Details</h3>
              <p>
                <strong>{order.customerName}</strong>
              </p>
              <p>{order.customerEmail}</p>
              <p>{order.customerPhone}</p>
            </div>

            <div className={styles.detailCol}>
              <h3>Delivery Destination</h3>
              <p>{order.deliveryAddress}</p>
              {order.deliveryLandmark && (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Landmark / Note: {order.deliveryLandmark}
                </p>
              )}
              <p>
                {order.deliveryCity}, {order.deliveryState}
              </p>
              <p style={{ marginTop: '0.35rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Est. Delivery: <strong>{getEstimatedDeliveryText(order.deliveryState)}</strong>
              </p>
              <p style={{ marginTop: '0.2rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Fulfilment:{' '}
                <strong style={{ textTransform: 'uppercase', color: 'var(--accent-primary)' }}>
                  {order.fulfillmentStatus.replace(/_/g, ' ')}
                </strong>
              </p>
              {order.trackingReference && (
                <div
                  style={{
                    marginTop: '0.5rem',
                    padding: '0.45rem 0.65rem',
                    backgroundColor: 'var(--bg-secondary)',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    border: '1px solid var(--border-light)',
                  }}
                >
                  <span style={{ color: 'var(--text-muted)' }}>Waybill / Courier: </span>
                  <strong style={{ color: 'var(--accent-primary)' }}>
                    {order.trackingReference}
                  </strong>
                </div>
              )}
            </div>
          </div>

          <div className={styles.itemsSection}>
            <h3>Ordered Items ({order.items?.length || 0})</h3>
            {order.items?.some(
              (it) =>
                it.variantNameSnapshot.includes('[MADE TO ORDER') ||
                it.variantNameSnapshot.includes('[PRE-ORDER')
            ) && (
              <div
                style={{
                  marginBottom: '1rem',
                  padding: '0.85rem 1rem',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(14, 165, 233, 0.08)',
                  border: '1px solid rgba(14, 165, 233, 0.28)',
                  fontSize: '0.84rem',
                  lineHeight: 1.5,
                  color: 'var(--text-primary)',
                }}
              >
                <strong style={{ display: 'block', color: 'var(--accent-primary)', marginBottom: '2px' }}>
                  Custom-Made / Pre-Order Production
                </strong>
                Your bespoke / pre-order piece enters production once payment is confirmed. Our Lagos studio will contact you directly via email &amp; WhatsApp as soon as it is completed and ready for dispatch.
              </div>
            )}
            {order.items?.map(item => (
              <div key={item.id} className={styles.itemRow}>
                <div className={styles.itemLeft}>
                  {item.imageUrlSnapshot && (
                    <div className={styles.itemThumb}>
                      <Image
                        src={item.imageUrlSnapshot}
                        alt={item.productNameSnapshot}
                        fill
                        sizes="52px"
                        style={{ objectFit: 'cover' }}
                      />
                    </div>
                  )}
                  <div className={styles.itemMeta}>
                    <span className={styles.itemName}>{item.productNameSnapshot}</span>
                    <span className={styles.itemVariant}>
                      {item.variantNameSnapshot} × {item.quantity} ({formatNaira(item.unitPriceKoboSnapshot)} each)
                    </span>
                  </div>
                </div>
                <div className={styles.itemPrice}>{formatNaira(item.subtotalKobo)}</div>
              </div>
            ))}

            <div className={styles.totalsTable}>
              <div className={styles.totalLine}>
                <span>Subtotal</span>
                <span>{formatNaira(order.subtotalKobo)}</span>
              </div>
              {(order.discountKobo ?? 0) > 0 && (
                <div className={styles.discountLine}>
                  <span>
                    Promo Discount {order.discountCode ? `(${order.discountCode})` : ''}
                  </span>
                  <span>− {formatNaira(order.discountKobo || 0)}</span>
                </div>
              )}
              <div className={styles.totalLine}>
                <span>Shipping Fee ({order.deliveryState})</span>
                <span>
                  {order.deliveryFeeKobo === 0 ? 'FREE' : formatNaira(order.deliveryFeeKobo)}
                </span>
              </div>
              <div className={styles.finalTotal}>
                <span>{isPaid ? 'Amount Paid' : 'Total Payable'}</span>
                <span style={{ color: 'var(--accent-primary)' }}>
                  {formatNaira(order.totalKobo)}
                </span>
              </div>
            </div>
          </div>

          {/* Mature Dispatch & Transit Hub + Support Desk */}
          {isPaid ? (
            <DeliveryTrackingMap
              orderReference={order.orderReference}
              deliveryAddress={order.deliveryAddress}
              deliveryCity={order.deliveryCity}
              deliveryState={order.deliveryState}
              fulfillmentStatus={order.fulfillmentStatus}
              deliveryFeeKobo={order.deliveryFeeKobo}
              trackingReference={order.trackingReference}
              showSupportBar
            />
          ) : (
            <div
              style={{
                backgroundColor: 'var(--bg-secondary)',
                padding: '0.95rem 1.15rem',
                borderRadius: '10px',
                fontSize: '0.8rem',
                color: 'var(--text-secondary)',
                marginTop: '1.25rem',
                lineHeight: 1.55,
                border: '1px solid var(--border-light)',
              }}
            >
              Need help completing Order <strong>#{order.orderReference}</strong>? Email{' '}
              <a
                href={`mailto:orders@deendrip.shop?subject=Order%20${encodeURIComponent(order.orderReference)}`}
                style={{ color: 'var(--accent-primary)', fontWeight: 700, textDecoration: 'underline' }}
              >
                orders@deendrip.shop
              </a>{' '}
              or visit our{' '}
              <Link
                href="/contact"
                style={{ color: 'var(--accent-primary)', fontWeight: 700, textDecoration: 'underline' }}
              >
                Contact Desk
              </Link>
              .
            </div>
          )}

          <div className={styles.actionRow}>
            <Link
              href={`/orders?ref=${encodeURIComponent(order.orderReference)}`}
              className="btn btn-sky"
            >
              Track Order Status →
            </Link>
            <Link href="/shop" className="btn btn-outline">
              Continue Shopping ↗
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
