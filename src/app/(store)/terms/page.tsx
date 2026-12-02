import React from 'react';
import Link from 'next/link';
import styles from '../cookies/legal.module.css';

export const metadata = {
  title: 'Terms of Service | Deen Drip',
  description:
    'Deen Drip online store terms of service, order fulfillment standards, and customer agreement.',
};

export default function TermsPage() {
  return (
    <div className={styles.pageShell}>
      <div className={styles.inner}>
        <header className={styles.headerCard}>
          <div className={styles.eyebrowRow}>
            <span className={styles.eyebrow}>Terms &amp; Conditions</span>
            <span className={styles.updatedMeta}>Effective: 2026 &middot; Lagos, Nigeria</span>
          </div>
          <h1 className={styles.title}>Terms of Service</h1>
          <p className={styles.lead}>
            Please read these terms carefully before placing an order. By shopping on Deen Drip or creating a member account, you agree to the purchasing, fulfillment, and brand terms outlined below.
          </p>

          <nav className={styles.navTabs} aria-label="Legal policies">
            <Link href="/privacy" className={styles.tabLink}>
              Privacy Policy
            </Link>
            <Link href="/terms" className={`${styles.tabLink} ${styles.tabActive}`}>
              Terms of Service
            </Link>
            <Link href="/cookies" className={styles.tabLink}>
              Cookie Policy
            </Link>
          </nav>
        </header>

        <div className={styles.sectionsStack}>
          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>1. Storefront Overview</h2>
            </div>
            <p className={styles.prose}>
              This website is operated by Deen Drip (&ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;). By accessing our storefront, registering an account, or purchasing garments from any drop, you engage in our service and agree to be bound by these Terms of Service.
            </p>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>2. Garments, Editions &amp; Pricing</h2>
              <span className={styles.pillTag}>NGN (₦)</span>
            </div>
            <p className={styles.prose}>
              All prices are listed and settled in Nigerian Naira (₦). Every order total—including applicable promotional vouchers and state delivery rates—is verified authoritatively on our server prior to payment initialization. While our studio photography represents colorways and heavyweight textures accurately, slight variations may occur across individual screen calibrations.
            </p>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>3. Order Confirmation &amp; Stock Allocation</h2>
            </div>
            <p className={styles.prose}>
              Orders are confirmed once payment is cryptographically verified via Paystack. During high-demand capsule releases, stock is allocated strictly in order of verified settlement. In the rare event an item becomes unavailable simultaneously, our team will contact you promptly to arrange an immediate full refund or preferred size/item exchange.
            </p>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>4. Dispatch, Exchanges &amp; Care</h2>
            </div>
            <p className={styles.prose}>
              Orders placed within Lagos typically dispatch within 24–48 hours, while nationwide orders ship via tracked courier within 2–5 business days. Size exchange requests on unworn, tag-attached garments can be initiated within 7 days of delivery in accordance with our{' '}
              <Link href="/returns" className={styles.contactLink}>
                Returns &amp; Exchanges Policy
              </Link>
              .
            </p>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>5. Intellectual Property</h2>
            </div>
            <p className={styles.prose}>
              The Deen Drip name, calligraphic script emblem, garment silhouettes, campaign photography, and original artwork are the exclusive intellectual property of Deen Drip. Unauthorized reproduction, counterfeiting, or commercial use is strictly prohibited.
            </p>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>6. Governing Law</h2>
            </div>
            <p className={styles.prose}>
              These Terms of Service and all transactions conducted through Deen Drip are governed by and construed in accordance with the laws of the Federal Republic of Nigeria.
            </p>
          </section>
        </div>

        <div className={styles.contactFooter}>
          <span>Need clarification on an order, capsule release, or policy?</span>
          <Link href="/contact" className={styles.contactLink}>
            Visit Support Desk &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}
