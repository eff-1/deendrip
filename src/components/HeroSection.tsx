'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import styles from './HeroSection.module.css';

interface SceneConfig {
  id: number;
  label: string;
  bgType: 'image' | 'video';
  bgSrc: string;
  bgAlt: string;
  hasRightColumnModel: boolean;
  modelSrc: string;
  modelAlt: string;
}

const SCENES: SceneConfig[] = [
  {
    id: 0,
    label: '01 // ARCH ATRIUM',
    bgType: 'image',
    bgSrc: '/assets/campaign/hero-arch-bg.webp',
    bgAlt: 'Deen Drip Signature Brutalist Arch Atrium',
    hasRightColumnModel: true,
    modelSrc: '/assets/campaign/hero-models-duo-clean.png',
    modelAlt: 'Deen Drip Streetwear Models Duo',
  },
  {
    id: 1,
    label: '02 // ARCH FILM',
    bgType: 'video',
    bgSrc: '/assets/campaign/hero-architectural-models-composite.mp4',
    bgAlt: 'Deen Drip Campaign Architectural Film with Models',
    hasRightColumnModel: false,
    modelSrc: '',
    modelAlt: '',
  },
];

export interface HeroCmsOverrides {
  headlinePrimary?: string;
  headlineSecondary?: string;
  mobileLine1?: string;
  mobileLine2?: string;
  subtitle?: string;
  primaryCtaLabel?: string;
  primaryCtaHref?: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
  specsLine?: string;
}

export default function HeroSection({ cms }: { cms?: HeroCmsOverrides }) {
  const [activeBgIndex, setActiveBgIndex] = useState(0); // 0 = Arch Atrium, 1 = Arch Film Video

  // 2 minutes interval rotation across backgrounds with smooth auto-cycle
  useEffect(() => {
    const interval = setInterval(() => {
      setActiveBgIndex(prev => (prev + 1) % SCENES.length);
    }, 2 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const activeScene = SCENES[activeBgIndex];
  const isVideoScene = activeScene.bgType === 'video';

  return (
    <section className={styles.hero} aria-label="AW-26 Campaign Hero">
      {/* 1. LAYER 1: Dual Rotating Background (Smooth crossfade) */}
      
      {/* Background Scene 0: Signature Brutalist Arch Atrium */}
      <div className={`${styles.heroBgLayer} ${activeBgIndex === 0 ? styles.heroBgActive : styles.heroBgInactive}`}>
        <Image
          src="/assets/campaign/hero-arch-bg.webp"
          alt="Deen Drip Signature Brutalist Arch Atrium"
          fill
          priority
          quality={92}
          sizes="100vw"
          className={styles.heroBgImage}
        />
      </div>

      {/* Background Scene 1: Full-Bleed Architectural Film Video with Models */}
      <div className={`${styles.heroBgLayer} ${activeBgIndex === 1 ? styles.heroBgActive : styles.heroBgInactive}`}>
        <video
          autoPlay
          loop
          muted
          playsInline
          className={styles.heroBgVideo}
        >
          <source src="/assets/campaign/hero-architectural-models-composite.mp4" type="video/mp4" />
        </video>
        {/* Soft left gradient vignette for high text contrast in video scene */}
        <div className={styles.videoTextContrastBackdrop} />
      </div>

      {/* Ambient luxury backlighting and arc glow */}
      <div className={styles.mobileAmbientGlow} />
      <div className={styles.mobileArcGlow} />

      {/* 2. LAYER 2 (Mobile only): Model overlay on static image scene */}
      {activeScene.hasRightColumnModel && (
        <div className={styles.mobileModelLayer}>
          <Image
            key={`mobile-image-model-${activeScene.id}`}
            src={activeScene.modelSrc}
            alt={activeScene.modelAlt}
            fill
            priority
            quality={92}
            sizes="(max-width: 900px) 100vw, 50vw"
            className={styles.mobileModelImage}
          />
        </div>
      )}

      {/* 3. LAYER 3: Dark contrast vignette overlay for mobile readability */}
      <div className={styles.heroVignette} />

      <div className="container" style={{ width: '100%', height: '100%' }}>
        <div className={styles.heroGrid}>
          {/* 4. LAYER 4: Brand Typography & Calls-to-Action */}
          <div className={styles.heroContent}>

            {/* ── MOBILE: Refined Editorial Streetwear Layout ── */}
            <div className={styles.heroContentMobile}>
              {/* Upper Header Block (Centered) */}
              <div className={styles.mobileHeaderBlock}>
                {/* Massive Condensed Headline */}
                <h1 className={styles.heroTitleMobileRef}>
                  <span>{cms?.mobileLine1 || 'WEAR'}</span>
                  <span>{cms?.mobileLine2 || 'YOUR DEEN.'}</span>
                </h1>

                {/* Editorial Subtitle */}
                <p className={styles.heroSubtitleMobileRef}>
                  {cms?.subtitle || 'A collision of faith, identity, and modern streetwear.'}
                </p>
              </div>

              {/* Bottom Action Group with user's asymmetric streetwear button shape */}
              <div className={styles.heroActionsMobileRef}>
                <Link
                  href={cms?.primaryCtaHref || '/shop'}
                  className={styles.mobilePrimaryBtnRef}
                >
                  <span>{cms?.primaryCtaLabel || 'SHOP THE COLLECTION'}</span>
                  <span className={styles.mobileBtnArrow}>→</span>
                </Link>
                <Link
                  href={cms?.secondaryCtaHref || '/collections'}
                  className={`${styles.mobileSecondaryBtnRef} ${isVideoScene ? styles.btnVideoSplashSecondary : ''}`}
                >
                  {cms?.secondaryCtaLabel || 'EXPLORE OUR STYLE'}
                </Link>
              </div>
            </div>

            {/* ── DESKTOP: Two-line headline hierarchy (Eyebrow badge removed as requested) ── */}
            <div className={styles.heroTitleGroupDesktop}>
              <h1 className={styles.heroTitlePrimary}>
                {cms?.headlinePrimary || 'Made to Move.'}
              </h1>
              <div className={styles.heroTitleSecondary}>
                {cms?.headlineSecondary || 'Grounded in Faith.'}
              </div>
            </div>

            {/* ── DESKTOP: Subtitle ── */}
            <p className={styles.heroSubtitleDesktop}>
              {cms?.subtitle || 'Everyday streetwear with purpose. Premium essentials, relaxed fits, and quality you can feel.'}
            </p>

            {/* ── DESKTOP: CTAs (Styled with user's asymmetric streetwear cut + video color splash on explore border) ── */}
            <div className={styles.heroCtasDesktop}>
              <Link
                href={cms?.primaryCtaHref || '/shop'}
                className={styles.asymPrimaryBtn}
              >
                {cms?.primaryCtaLabel || 'SHOP THE COLLECTION'}
              </Link>
              <Link
                href={cms?.secondaryCtaHref || '/collections'}
                className={`${styles.asymSecondaryBtn} ${isVideoScene ? styles.btnVideoSplashSecondary : ''}`}
              >
                {cms?.secondaryCtaLabel || 'EXPLORE OUR STYLE'}
              </Link>
            </div>

            {/* ── DESKTOP: Specs ── */}
            <div className={styles.quickSpecs}>
              <div className={styles.specItem}>
                <span className={styles.specDot} />
                <span>{cms?.specsLine || '280–400 GSM Heavyweight · Free Lagos Delivery on Orders Above ₦120,000'}</span>
              </div>
            </div>

          </div>

          {/* Desktop Right Column: Model Showcase (Active for image scenes) */}
          <div className={styles.modelShowcaseDesktop}>
            {activeScene.hasRightColumnModel ? (
              <>
                <div className={styles.groundShadow} />
                <div className={styles.modelContainer}>
                  <Image
                    key={`desktop-image-model-${activeScene.id}`}
                    src={activeScene.modelSrc}
                    alt={activeScene.modelAlt}
                    fill
                    priority
                    quality={92}
                    sizes="(max-width: 900px) 95vw, 600px"
                    className={styles.modelImage}
                  />
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* Discrete Luxury Scene Switcher Pill (10-minute automatic cycle + instant preview toggle) */}
      <div className={styles.sceneSwitcher} aria-label="Scene selector">
        {SCENES.map((scene, idx) => (
          <button
            key={scene.id}
            type="button"
            onClick={() => setActiveBgIndex(idx)}
            className={`${styles.sceneBtn} ${activeBgIndex === idx ? styles.sceneBtnActive : ''}`}
            title={`Switch to ${scene.label}`}
          >
            <span className={styles.sceneDot} />
            <span>{scene.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
