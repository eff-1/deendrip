import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrderByReferenceAsync, updateOrderPayment } from '@/lib/db';
import { formatNaira, formatDate } from '@/lib/formatters';
import { sendOrderConfirmationEmail, sendAdminOrderAlertEmail } from '@/lib/email';
import DeliveryTrackingMap from '@/components/DeliveryTrackingMap';
import styles from './order.module.css';

export const dynamic = 'force-dynamic';

export default async function OrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams?: Promise<{ reference?: string; trxref?: string }>;
}) {
  const { reference } = await params;
  const sParams = searchParams ? await searchParams : {};
  let order = await getOrderByReferenceAsync(reference);

  if (!order) {
    notFound();
  }

  // Auto-verify with Paystack if returning from external redirect (e.g. 3D Secure / USSD)
  if (order.paymentStatus !== 'paid' && process.env.PAYSTACK_SECRET_KEY) {
    const paystackRef = sParams.reference || sParams.trxref || order.orderReference;
    try {
      const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(paystackRef)}`, {
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        },
      });
      const data = await res.json();
      if (data.status && data.data?.status === 'success' && data.data?.amount === order.totalKobo) {
        updateOrderPayment(order.orderReference, 'paid', paystackRef);
        const refreshed = await getOrderByReferenceAsync(reference);
        if (refreshed) {
          order = refreshed;
          sendOrderConfirmationEmail(order).catch(console.error);
          sendAdminOrderAlertEmail(order).catch(console.error);
        }
      }
    } catch (err) {
      console.warn('Paystack auto-verify on return warning:', err);
    }
  }

  const isPaid = order.paymentStatus === 'paid';

  return (
    <div className={styles.container}>
      <div className="container">
        <div className={styles.confirmationCard}>
          <div className={styles.successHeader}>
            <div className={styles.checkIcon}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <h1 className={styles.title}>
              {isPaid ? 'Order Confirmed & Paid' : 'Order Placed (Payment Pending)'}
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
              Thank you for supporting Deen Drip. We have sent an email confirmation to <strong>{order.customerEmail}</strong>.
            </p>
            <div className={styles.orderRef}>
              Reference: {order.orderReference}
            </div>
          </div>

          <div className={styles.detailsGrid}>
            <div className={styles.detailCol}>
              <h3>Customer Information</h3>
              <p><strong>{order.customerName}</strong></p>
              <p>{order.customerEmail}</p>
              <p>{order.customerPhone}</p>
            </div>

            <div className={styles.detailCol}>
              <h3>Delivery Destination</h3>
              <p>{order.deliveryAddress}</p>
              <p>{order.deliveryCity}, {order.deliveryState}</p>
              <p style={{ marginTop: '0.25rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Status: <strong style={{ textTransform: 'uppercase', color: 'var(--accent-primary)' }}>{order.fulfillmentStatus}</strong>
              </p>
              {order.trackingReference && (
                <div style={{ marginTop: '0.5rem', padding: '0.45rem 0.65rem', backgroundColor: 'var(--bg-secondary)', borderRadius: '4px', fontSize: '0.82rem', border: '1px solid var(--border-light)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Waybill / Courier: </span>
                  <strong style={{ color: 'var(--accent-primary)' }}>{order.trackingReference}</strong>
                </div>
              )}
            </div>
          </div>

          <div className={styles.itemsSection}>
            <h3>Ordered Items ({order.items?.length || 0})</h3>
            {order.items?.map(item => (
              <div key={item.id} className={styles.itemRow}>
                <div className={styles.itemMeta}>
                  <span className={styles.itemName}>{item.productNameSnapshot}</span>
                  <span className={styles.itemVariant}>{item.variantNameSnapshot} × {item.quantity}</span>
                </div>
                <div className={styles.itemPrice}>{formatNaira(item.subtotalKobo)}</div>
              </div>
            ))}

            <div className={styles.totalsTable}>
              <div className={styles.totalLine}>
                <span>Subtotal</span>
                <span>{formatNaira(order.subtotalKobo)}</span>
              </div>
              <div className={styles.totalLine}>
                <span>Delivery Fee ({order.deliveryState})</span>
                <span>{order.deliveryFeeKobo === 0 ? 'FREE' : formatNaira(order.deliveryFeeKobo)}</span>
              </div>
              <div className={styles.finalTotal}>
                <span>Total Amount Paid</span>
                <span style={{ color: 'var(--accent-primary)' }}>{formatNaira(order.totalKobo)}</span>
              </div>
            </div>
          </div>

          {/* Interactive Delivery Tracking & Route Monitor */}
          <DeliveryTrackingMap
            orderReference={order.orderReference}
            deliveryAddress={order.deliveryAddress}
            deliveryCity={order.deliveryCity}
            deliveryState={order.deliveryState}
            fulfillmentStatus={order.fulfillmentStatus}
            deliveryFeeKobo={order.deliveryFeeKobo}
            trackingReference={order.trackingReference}
          />

          <div style={{ backgroundColor: 'var(--bg-secondary)', padding: 'var(--space-4)', borderRadius: 'var(--radius-xs)', fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 'var(--space-4)' }}>
            <p>
              <strong>Order Tracking & Updates:</strong> Our fulfillment hub in Lagos prepares all orders within 24 hours. You will receive dispatch notifications via SMS and WhatsApp. For support or modifications, reach out to <strong>orders@deendrip.com</strong> with your reference #{order.orderReference}.
            </p>
          </div>

          <div className={styles.actionRow}>
            <Link href="/shop" className="btn btn-primary">
              Continue Shopping ↗
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
