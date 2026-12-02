import React from 'react';
import Link from 'next/link';
import styles from '../cookies/legal.module.css';

export const metadata = {
  title: 'Privacy Policy | Deen Drip',
  description:
    'Deen Drip customer privacy policy, data protection, and Nigeria Data Protection Act (NDPA) compliance.',
};

export default function PrivacyPage() {
  return (
    <div className={styles.pageShell}>
      <div className={styles.inner}>
        <header className={styles.headerCard}>
          <div className={styles.eyebrowRow}>
            <span className={styles.eyebrow}>Privacy &amp; Data Protection</span>
            <span className={styles.updatedMeta}>Effective: 2026 &middot; NDPA / NDPC Compliant</span>
          </div>
          <h1 className={styles.title}>Privacy Policy</h1>
          <p className={styles.lead}>
            We respect your privacy and safeguard every piece of personal information entrusted to Deen Drip—from account sign-in to nationwide courier delivery.
          </p>

          <nav className={styles.navTabs} aria-label="Legal policies">
            <Link href="/privacy" className={`${styles.tabLink} ${styles.tabActive}`}>
              Privacy Policy
            </Link>
            <Link href="/terms" className={styles.tabLink}>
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
              <h2 className={styles.sectionTitle}>1. Information We Collect</h2>
            </div>
            <p className={styles.prose}>
              When you purchase a piece, create a member account, or reach out to our support desk, we collect only the details necessary to fulfill your order and provide live delivery updates:
            </p>
            <ul className={styles.list}>
              <li>
                <strong>Contact Information:</strong> Full name, email address, and Nigerian or international phone number.
              </li>
              <li>
                <strong>Fulfillment Details:</strong> Street delivery address, landmark notes, city, and state.
              </li>
              <li>
                <strong>Transaction Records:</strong> Verified order totals, garment selections, and Paystack settlement references.
              </li>
            </ul>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>2. Payment Data Security</h2>
              <span className={styles.pillTag}>Zero Card Storage</span>
            </div>
            <p className={styles.prose}>
              <strong>We never store, log, or process payment card numbers (PANs), bank PINs, or CVVs on Deen Drip servers.</strong> All transactions are handled directly by Paystack under PCI-DSS Level 1 certification. Deen Drip receives only cryptographic verification tokens and settlement status confirmations.
            </p>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>3. How We Use Your Information</h2>
            </div>
            <p className={styles.prose}>Your information is used strictly to:</p>
            <ul className={styles.list}>
              <li>Pack, dispatch, and deliver your Deen Drip order via vetted logistics couriers.</li>
              <li>Send essential order confirmation receipts, dispatch waybills, and account security codes.</li>
              <li>Detect duplicate charges, prevent unauthorized account access, and resolve support inquiries.</li>
            </ul>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>4. Cookies &amp; Browser Preferences</h2>
            </div>
            <p className={styles.prose}>
              We use essential session cookies to keep you signed in and preserve your shopping bag, alongside optional preference cookies. You can review every cookie identifier or adjust your consent at any time on our{' '}
              <Link href="/cookies" className={styles.contactLink}>
                Cookie Policy
              </Link>{' '}
              page.
            </p>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>5. Data Retention &amp; Your Rights (NDPA)</h2>
            </div>
            <p className={styles.prose}>
              Deen Drip operates in full compliance with the Nigeria Data Protection Act (NDPA) and NDPC regulations. Order invoices are retained only as required for Nigerian tax and accounting compliance. You may request access, correction, or deletion of your personal profile data at any time.
            </p>
          </section>
        </div>

        <div className={styles.contactFooter}>
          <span>Need to request an account data export or privacy update?</span>
          <a href="mailto:orders@deendrip.shop" className={styles.contactLink}>
            Email Privacy Desk (orders@deendrip.shop) &rarr;
          </a>
        </div>
      </div>
    </div>
  );
}
