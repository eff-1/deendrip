'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import Image from 'next/image';
import type { Product } from '@/lib/types';
import { formatNaira } from '@/lib/formatters';
import { useCart } from '@/context/CartContext';
import styles from './ProductCard.module.css';

interface ProductCardProps {
  product: Product;
  index?: number;
}

export default function ProductCard({ product, index }: ProductCardProps) {
  const [viewMode, setViewMode] = useState<'auto' | 'front' | 'back'>('auto');
  const [isHovered, setIsHovered] = useState(false);
  const [isWishlisted, setIsWishlisted] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [stockNotice, setStockNotice] = useState('');
  const [bespokeModalOpen, setBespokeModalOpen] = useState(false);
  const [modalVariantId, setModalVariantId] = useState(product.variants[0]?.id || '');
  const [modalNote, setModalNote] = useState('');

  const { items, addItem, updateQuantity, removeItem } = useCart();

  const primaryImage = product.images.find(img => img.isPrimary) || product.images[0];
  const alternateImage = product.images.find(img => img.isAlternate) || product.images[1] || primaryImage;
  const hasAlternate = alternateImage && alternateImage.imageUrl !== primaryImage.imageUrl;

  const isShowingBack = Boolean(hasAlternate && (viewMode === 'back' || (viewMode === 'auto' && isHovered)));

  // Cart item matching this product
  const cartItem = items.find(i => i.productId === product.id);
  const inCartQty = cartItem ? cartItem.quantity : 0;

  const toggleFlip = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!hasAlternate) return;
    setViewMode((prev) => {
      const wasShowingBack = prev === 'back' || (prev === 'auto' && isHovered);
      return wasShowingBack ? 'front' : 'back';
    });
  };

  const totalStock = product.variants.reduce((sum, v) => sum + v.stockQuantity, 0);
  const orderType = product.orderType || product.details?.orderType || 'ready_stock';
  const isCustomMade = orderType === 'custom_made';
  const isPreorder = orderType === 'preorder';
  const isBespokeOrPreorder = isCustomMade || isPreorder;
  const isOutOfStock = !isBespokeOrPreorder && totalStock <= 0;

  const indexLabel = index !== undefined ? String(index).padStart(2, '0') : null;

  // Load wishlist state from localStorage
  useEffect(() => {
    try {
      const wishlist = JSON.parse(localStorage.getItem('deendrip_wishlist') || '[]');
      setIsWishlisted(wishlist.includes(product.id));
    } catch {}
  }, [product.id]);

  const toggleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const wishlist: string[] = JSON.parse(localStorage.getItem('deendrip_wishlist') || '[]');
      let updated: string[];
      if (wishlist.includes(product.id)) {
        updated = wishlist.filter(id => id !== product.id);
      } else {
        updated = [...wishlist, product.id];
      }
      localStorage.setItem('deendrip_wishlist', JSON.stringify(updated));
      setIsWishlisted(!isWishlisted);
    } catch {}
  };

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isOutOfStock || !product.variants[0]) return;
    if (isBespokeOrPreorder) {
      setModalVariantId(product.variants[0].id);
      setModalNote('');
      setBespokeModalOpen(true);
      return;
    }
    const variant = product.variants[0];
    addItem({
      productId: product.id,
      variantId: variant.id,
      slug: product.slug,
      name: product.name,
      size: variant.size,
      color: variant.color || '',
      priceKobo: product.priceKobo,
      quantity: 1,
      imageUrl: primaryImage?.imageUrl || '',
      maxStock: variant.stockQuantity,
      orderType,
      productionLeadTime: product.productionLeadTime || product.details?.productionLeadTime,
    }, false); // Do NOT pop open drawer!

    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 900);
  };

  const confirmBespokeAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const variant = product.variants.find((v) => v.id === modalVariantId) || product.variants[0];
    if (!variant) return;
    addItem({
      productId: product.id,
      variantId: variant.id,
      slug: product.slug,
      name: product.name,
      size: variant.size,
      color: variant.color || '',
      priceKobo: product.priceKobo,
      quantity: 1,
      imageUrl: primaryImage?.imageUrl || '',
      maxStock: Math.max(10, variant.stockQuantity),
      orderType,
      productionLeadTime: product.productionLeadTime || product.details?.productionLeadTime || '5–7 business days',
      customNote: modalNote.trim() || undefined,
    }, false);
    setBespokeModalOpen(false);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 900);
  };

  const handleIncrease = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!cartItem) {
      handleQuickAdd(e);
      return;
    }
    if (inCartQty < cartItem.maxStock) {
      updateQuantity(cartItem.variantId, inCartQty + 1);
      setStockNotice('');
    } else {
      setStockNotice(
        cartItem.maxStock === 1
          ? 'Only 1 left — out of stock'
          : `Out of stock (max ${cartItem.maxStock})`
      );
      setTimeout(() => setStockNotice(''), 2000);
    }
  };

  const handleDecrease = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!cartItem) return;
    if (inCartQty > 1) {
      updateQuantity(cartItem.variantId, inCartQty - 1);
    } else {
      removeItem(cartItem.variantId);
    }
  };

  return (
    <div
      className={`${styles.card} ${isShowingBack ? styles.showBack : styles.showFront}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setViewMode('auto');
      }}
    >
      <div className={styles.imageWrapper}>
        <Link href={`/products/${product.slug}`} aria-label={`View ${product.name}`} className={styles.imageLink}>
          {primaryImage && (
            <Image
              src={primaryImage.imageUrl}
              alt={primaryImage.altText || product.name}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className={`${styles.productImage} ${styles.primaryImage}`}
              style={{
                opacity: isShowingBack ? 0 : 1,
                zIndex: isShowingBack ? 1 : 2,
                transition: 'opacity 0.35s ease',
              }}
            />
          )}

          {hasAlternate && (
            <Image
              src={alternateImage.imageUrl}
              alt={alternateImage.altText || `${product.name} alternate view`}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className={`${styles.productImage} ${styles.alternateImage}`}
              style={{
                opacity: isShowingBack ? 1 : 0,
                zIndex: isShowingBack ? 2 : 1,
                transition: 'opacity 0.35s ease',
              }}
            />
          )}
        </Link>

        {/* Badges */}
        <div className={styles.badgeContainer}>
          {isCustomMade && <span className={styles.bespokeTag}>Custom Made</span>}
          {isPreorder && <span className={styles.bespokeTag}>Pre-Order</span>}
          {!isBespokeOrPreorder && product.isNewDrop && (index === undefined || index <= 8) && (
            <span className={styles.newDropText}>New Drop</span>
          )}
          {isOutOfStock && <span className="badge badge-dark">Sold Out</span>}
        </div>

        {/* Wishlist heart icon (top-right) */}
        <button
          type="button"
          className={`${styles.wishlistBtn} ${isWishlisted ? styles.wishlistActive : ''}`}
          onClick={toggleWishlist}
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill={isWishlisted ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>

        {/* Flying tag micro-animation (plain bouncing text) */}
        {justAdded && (
          <div className={styles.flyingTag}>
            Added to Bag
          </div>
        )}

        {/* Alternate view flip button */}
        {hasAlternate && (
          <button
            type="button"
            className={`${styles.flipButton} ${isShowingBack ? styles.flipActive : ''}`}
            onClick={toggleFlip}
            aria-label={isShowingBack ? 'Show main view' : 'Show alt view'}
          >
            <span>{isShowingBack ? 'Main View' : 'Alt View'}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 21h5v-5" />
            </svg>
          </button>
        )}
      </div>

      <div className={styles.details}>
        {/* Numbered label row */}
        <div className={styles.topRow}>
          {indexLabel && <span className={styles.indexNum}>{indexLabel} /</span>}
          <span className={styles.category}>{product.category.replace('-', ' ')}</span>
        </div>

        <Link href={`/products/${product.slug}`} className={styles.title}>
          {product.name}
        </Link>

        <div className={styles.bottomRow}>
          <div className={styles.price}>{formatNaira(product.priceKobo)}</div>

          {isOutOfStock ? (
            <span className={`${styles.stockStatus} ${styles.outOfStock}`}>Sold Out</span>
          ) : inCartQty > 0 ? (
            <div className={styles.qtyStepper} onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
              <button
                type="button"
                className={styles.stepperMinus}
                onClick={handleDecrease}
                aria-label="Decrease quantity"
                title="Reduce quantity"
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
              <span className={styles.stepperCount}>{inCartQty}</span>
              <button
                type="button"
                className={styles.stepperPlus}
                onClick={handleIncrease}
                aria-label="Increase quantity"
                title={cartItem && inCartQty >= cartItem.maxStock ? 'Out of stock' : 'Increase quantity'}
                style={cartItem && inCartQty >= cartItem.maxStock ? { opacity: 0.45 } : undefined}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={styles.shopNowAction}
              onClick={handleQuickAdd}
              aria-label={`Add ${product.name} to bag`}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <path d="M16 10a4 4 0 01-8 0" />
              </svg>
              <span>ADD</span>
            </button>
          )}
        </div>
        {stockNotice && <div className={styles.stockLimitNotice}>{stockNotice}</div>}
      </div>

      {bespokeModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={styles.modalBackdrop}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setBespokeModalOpen(false);
            }}
          >
            <div
              className={styles.modalCard}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#d97706' }}>
                  {isCustomMade ? 'Custom-Made Piece' : 'Pre-Order Drop'} · {product.productionLeadTime || product.details?.productionLeadTime || '5–7 business days'}
                </span>
                <button
                  type="button"
                  onClick={() => setBespokeModalOpen(false)}
                  style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: 'inherit', padding: '0 4px', lineHeight: 1 }}
                  aria-label="Close modal"
                >
                  ×
                </button>
              </div>

              <strong style={{ fontSize: '1rem', lineHeight: 1.3 }}>{product.name}</strong>

              <p style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.55, opacity: 0.85, borderLeft: '3px solid #d97706', paddingLeft: '0.75rem' }}>
                {product.customOrderNote ||
                  product.details?.customOrderNote ||
                  (isCustomMade
                    ? 'This piece is tailored after your order is confirmed. Our studio will message you via email & WhatsApp once it is ready for delivery.'
                    : 'Reserved in our upcoming production batch. We will notify you via email & WhatsApp as soon as your piece is ready to ship.')}
              </p>

              {product.variants.length > 1 && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, marginBottom: 4, textTransform: 'uppercase' }}>
                    Select Size
                  </label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {product.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setModalVariantId(v.id)}
                        style={{
                          padding: '5px 10px',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          borderRadius: 6,
                          cursor: 'pointer',
                          border: modalVariantId === v.id ? '1.5px solid currentColor' : '1px solid rgba(128,128,128,0.35)',
                          background: modalVariantId === v.id ? 'rgba(128,128,128,0.14)' : 'transparent',
                          color: 'inherit',
                        }}
                      >
                        {v.size}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(isCustomMade || product.allowCustomNote || product.details?.allowCustomNote) && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, marginBottom: 4, textTransform: 'uppercase' }}>
                    Fit / Tailoring Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={modalNote}
                    onChange={(e) => setModalNote(e.target.value)}
                    placeholder="e.g. Height 5'10, relaxed length or sleeve preference"
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid rgba(128,128,128,0.35)',
                      background: 'transparent',
                      color: 'inherit',
                      fontSize: '0.82rem',
                    }}
                  />
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.45fr', gap: 8, marginTop: 4, width: '100%' }}>
                <button
                  type="button"
                  onClick={() => setBespokeModalOpen(false)}
                  className="btn btn-outline"
                  style={{ width: '100%', minWidth: 0, padding: '10px 10px', fontSize: '0.78rem', whiteSpace: 'normal', textAlign: 'center' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmBespokeAdd}
                  className="btn btn-primary"
                  style={{ width: '100%', minWidth: 0, padding: '10px 10px', fontSize: '0.78rem', whiteSpace: 'normal', textAlign: 'center' }}
                >
                  Confirm &amp; Add to Bag
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
