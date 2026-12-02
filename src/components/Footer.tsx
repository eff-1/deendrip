'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import styles from './Footer.module.css';

export default function Footer() {

  return (
    <footer className={styles.footer}>
      <div className="container">
        <div className={styles.footerInner}>
          <div className={styles.brandCol}>
            <Image
              src="/assets/brand/deen-drip-logo-white.png"
              alt="Deen Drip"
              width={160}
              height={58}
              className={styles.brandLogo}
            />
            <p className={styles.brandDesc}>
              Faith-driven streetwear. Boldly crafted for identity, culture, and community. Designed in Nigeria for the worldwide movement.
            </p>
            <div className={styles.socialRow}>
              <a
                href="https://www.instagram.com/deendripclothing"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Deen Drip on Instagram"
                title="Instagram"
                className={styles.socialIconBtn}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                </svg>
              </a>
              <a
                href="https://www.tiktok.com/@deendrip_clothing"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Deen Drip on TikTok"
                title="TikTok"
                className={styles.socialIconBtn}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.81a8.24 8.24 0 0 0 4.76 1.5V6.86a4.83 4.83 0 0 1-1-.17z" />
                </svg>
              </a>
            </div>
          </div>

          <div>
            <h4 className={styles.colTitle}>Collections</h4>
            <ul className={styles.linkList}>
              <li className={styles.linkItem}>
                <Link href="/shop">All Products</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/shop?category=tees">Tees & Graphic Tops</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/shop?category=caps">Caps & Headwear</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/shop?category=tracksuits">Tracksuits & Sets</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/shop?category=hoodies-polos">Hoodies & Polos</Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className={styles.colTitle}>Customer Care</h4>
            <ul className={styles.linkList}>
              <li className={styles.linkItem}>
                <Link href="/shipping">Shipping & Delivery</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/returns">Returns & Exchanges</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/faq">Frequently Asked Questions</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/contact">Contact Support</Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className={styles.colTitle}>Brand & Legal</h4>
            <ul className={styles.linkList}>
              <li className={styles.linkItem}>
                <Link href="/about">About Deen Drip</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/terms">Terms of Service</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/privacy">Privacy Policy</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/cookies">Cookie Policy</Link>
              </li>
              <li className={styles.linkItem}>
                <Link href="/vouchers">Vouchers & Promos</Link>
              </li>
            </ul>
          </div>
        </div>

        <div className={styles.bottomBar}>
          <div>
            &copy; 2026 Deen Drip. All rights reserved. Prices in Nigerian Naira (₦).
          </div>

          <div className={styles.haftechCredit}>
            <span>Crafted &amp; Engineered by</span>
            <a
              href="https://haftech.site/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="HafTech"
              className={styles.haftechLink}
            >
              <Image
                src="/assets/brand/haftech-logo.png"
                alt="HafTech"
                width={82}
                height={15}
                className={styles.haftechLogo}
              />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
