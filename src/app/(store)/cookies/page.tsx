import React from 'react';
import Link from 'next/link';
import CookieSettingsTrigger from './CookieSettingsTrigger';
import styles from './legal.module.css';

export const metadata = {
  title: 'Cookie Policy | Deen Drip',
  description:
    'Learn how Deen Drip uses essential security cookies, cart storage, and optional display preferences.',
};

export default function CookiePolicyPage() {
  return (
    <div className={styles.pageShell}>
      <div className={styles.inner}>
        <header className={styles.headerCard}>
          <div className={styles.eyebrowRow}>
            <span className={styles.eyebrow}>Deen Drip Legal &amp; Trust</span>
            <span className={styles.updatedMeta}>Effective: 2026 &middot; NDPA Compliant</span>
          </div>
          <h1 className={styles.title}>Cookie Policy</h1>
          <p className={styles.lead}>
            Deen Drip uses a minimal, transparent set of cookies and browser storage keys to keep your shopping bag intact, protect your account session, and ensure smooth Paystack checkout settlement.
          </p>

          <nav className={styles.navTabs} aria-label="Legal policies">
            <Link href="/privacy" className={styles.tabLink}>
              Privacy Policy
            </Link>
            <Link href="/terms" className={styles.tabLink}>
              Terms of Service
            </Link>
            <Link href="/cookies" className={`${styles.tabLink} ${styles.tabActive}`}>
              Cookie Policy
            </Link>
          </nav>
        </header>

        <CookieSettingsTrigger />

        <div className={styles.sectionsStack}>
          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>1. What Are Cookies &amp; Local Storage?</h2>
            </div>
            <p className={styles.prose}>
              Cookies are small, encrypted text records saved by your browser when you visit Deen Drip. Alongside standard browser local storage, they allow our storefront to recognize your signed-in session, preserve items in your cart across page reloads, and verify genuine checkout requests without asking you to re-enter details on every page.
            </p>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>2. Strictly Necessary Cookies</h2>
              <span className={styles.pillTag}>Always Active</span>
            </div>
            <p className={styles.prose}>
              These cookies are required for core shopping, authentication, and payment security. Without them, sign-in persistence and checkout verification cannot operate safely.
            </p>
            <div className={styles.cookieTableWrap}>
              <table className={styles.cookieTable}>
                <thead>
                  <tr>
                    <th>Identifier</th>
                    <th>Purpose</th>
                    <th>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <span className={styles.codeChip}>deendrip_customer_session</span>
                    </td>
                    <td>Maintains your authenticated Deen Drip member session securely (HttpOnly).</td>
                    <td>Up to 30 days</td>
                  </tr>
                  <tr>
                    <td>
                      <span className={styles.codeChip}>deendrip_recent_order</span>
                    </td>
                    <td>Grants immediate guest receipt &amp; live tracking access right after checkout.</td>
                    <td>7 days</td>
                  </tr>
                  <tr>
                    <td>
                      <span className={styles.codeChip}>deendrip_cart_v1</span>
                    </td>
                    <td>Preserves your selected garments, sizes, and quantities in your shopping bag.</td>
                    <td>Persistent</td>
                  </tr>
                  <tr>
                    <td>
                      <span className={styles.codeChip}>deendrip_cookie_consent</span>
                    </td>
                    <td>Remembers your cookie consent selection so we do not prompt you repeatedly.</td>
                    <td>12 months</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>3. Functional Preference Storage</h2>
              <span className={styles.pillOptional}>Optional</span>
            </div>
            <p className={styles.prose}>
              Functional storage remembers convenience choices so your storefront feels tailored every time you visit:
            </p>
            <ul className={styles.list}>
              <li>
                <strong>Display Theme (<span className={styles.codeChip}>deendrip_theme_v1</span>):</strong> Remembers whether you prefer Light Editorial or Dark Mode.
              </li>
              <li>
                <strong>Checkout Draft (<span className={styles.codeChip}>deendrip_checkout_draft_v2</span>):</strong> Temporarily saves your delivery city and address fields on your own device so accidental refreshes never erase your form. Never stores payment card details.
              </li>
            </ul>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>4. Payment Gateway Security</h2>
              <span className={styles.pillTag}>PCI-DSS Level 1</span>
            </div>
            <p className={styles.prose}>
              When you initiate payment, Paystack loads inside a protected frame to process card, bank transfer, USSD, or OPay settlement. Paystack may set strictly necessary fraud-prevention cookies during payment authorization. Deen Drip never sees or stores your card number or CVV.
            </p>
          </section>
        </div>

        <div className={styles.contactFooter}>
          <span>Questions about how cookies or data are handled on Deen Drip?</span>
          <a href="mailto:orders@deendrip.shop" className={styles.contactLink}>
            Contact Support (orders@deendrip.shop) &rarr;
          </a>
        </div>
      </div>
    </div>
  );
}
