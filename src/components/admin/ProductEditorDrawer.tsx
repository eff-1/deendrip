'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Upload,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  Copy,
  Star,
} from 'lucide-react';
import { compressAndSanitizeImage } from '@/lib/imageOptimizer';
import { DEFAULT_STORE_CATEGORIES } from '@/lib/categoryDefaults';
import type { Category, ProductOrderType, StoreCategory } from '@/lib/types';
import type { EnterpriseProduct } from './AdminSharedTypes';
import styles from './admin-enterprise.module.css';

const FALLBACK_CATEGORIES = DEFAULT_STORE_CATEGORIES;

interface ProductEditorDrawerProps {
  isOpen: boolean;
  product: EnterpriseProduct | null;
  categories: StoreCategory[];
  canManageProducts: boolean;
  canSeeCost: boolean;
  canDeleteProducts: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onCategoriesChanged?: (cats: StoreCategory[]) => void;
  onToast: (msg: string, isError?: boolean) => void;
}

interface EditableImage {
  id: string;
  imageUrl: string;
  altText: string;
  isPrimary: boolean;
  isAlternate: boolean;
}

interface EditableVariant {
  id: string;
  size: string;
  color: string;
  sku: string;
  stockQuantity: number;
  priceOverrideNaira: string;
  isAvailable: boolean;
  imageUrl: string;
}

export default function ProductEditorDrawer({
  isOpen,
  product,
  categories,
  canManageProducts,
  canSeeCost,
  canDeleteProducts,
  onClose,
  onSaved,
  onCategoriesChanged,
  onToast,
}: ProductEditorDrawerProps) {
  const [section, setSection] = useState<'general' | 'media' | 'variants' | 'seo'>('general');

  // Product fields
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Category>('tees');
  const [collection, setCollection] = useState('AW-26 Core');
  const [baseSku, setBaseSku] = useState('');
  const [priceNaira, setPriceNaira] = useState('');
  const [salePriceNaira, setSalePriceNaira] = useState('');
  const [compareAtNaira, setCompareAtNaira] = useState('');
  const [costNaira, setCostNaira] = useState('');
  const [status, setStatus] = useState<'active' | 'draft' | 'archived' | 'scheduled'>('active');
  const [scheduledPublishAt, setScheduledPublishAt] = useState('');
  const [orderType, setOrderType] = useState<ProductOrderType>('ready_stock');
  const [productionLeadTime, setProductionLeadTime] = useState('5–7 business days');
  const [customOrderNote, setCustomOrderNote] = useState('');
  const [allowCustomNote, setAllowCustomNote] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [isNewDrop, setIsNewDrop] = useState(true);
  const [lowStockThreshold, setLowStockThreshold] = useState(5);
  const [tagsText, setTagsText] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');

  // Media & Variants
  const [images, setImages] = useState<EditableImage[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [variants, setVariants] = useState<EditableVariant[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSection('general');
    setConfirmDelete(false);
    setUrlInput('');

    if (product) {
      setName(product.name);
      setSlug(product.slug);
      setShortDescription(product.shortDescription || '');
      setDescription(product.description || '');
      setCategory(product.category);
      setCollection(product.collection || 'AW-26 Core');
      setBaseSku(product.sku || '');
      setPriceNaira(String(Math.round(product.priceKobo / 100)));
      setSalePriceNaira(product.salePriceKobo ? String(Math.round(product.salePriceKobo / 100)) : '');
      setCompareAtNaira(product.compareAtKobo ? String(Math.round(product.compareAtKobo / 100)) : '');
      setCostNaira(product.costKobo !== null && product.costKobo !== undefined ? String(Math.round(product.costKobo / 100)) : '');
      setStatus((product.status as 'active' | 'draft' | 'archived' | 'scheduled') || (product.isPublished ? 'active' : 'draft'));
      setScheduledPublishAt(product.scheduledPublishAt || '');
      setOrderType(
        product.orderType === 'custom_made' || product.orderType === 'preorder'
          ? product.orderType
          : 'ready_stock'
      );
      setProductionLeadTime(product.productionLeadTime || product.details?.productionLeadTime || '5–7 business days');
      setCustomOrderNote(product.customOrderNote || product.details?.customOrderNote || '');
      setAllowCustomNote(Boolean(product.allowCustomNote ?? product.details?.allowCustomNote));
      setAddingCategory(false);
      setNewCategoryName('');
      setIsFeatured(Boolean(product.isFeatured));
      setIsNewDrop(Boolean(product.isNewDrop));
      setLowStockThreshold(product.lowStockThreshold || 5);
      setTagsText((product.tags || []).join(', '));
      setSeoTitle(product.seoTitle || '');
      setSeoDescription(product.seoDescription || '');

      setImages(
        product.images.map((im) => ({
          id: im.id,
          imageUrl: im.imageUrl,
          altText: im.altText || product.name,
          isPrimary: im.isPrimary,
          isAlternate: im.isAlternate,
        }))
      );
      setVariants(
        product.variants.map((v) => ({
          id: v.id,
          size: v.size,
          color: v.color || '',
          sku: v.sku,
          stockQuantity: v.stockQuantity,
          priceOverrideNaira: v.priceOverrideKobo ? String(Math.round(v.priceOverrideKobo / 100)) : '',
          isAvailable: true,
          imageUrl: '',
        }))
      );
    } else {
      setName('');
      setSlug('');
      setShortDescription('');
      setDescription('');
      setCategory('tees');
      setCollection('AW-26 Core');
      setBaseSku('');
      setPriceNaira('35000');
      setSalePriceNaira('');
      setCompareAtNaira('');
      setCostNaira('');
      setStatus('active');
      setScheduledPublishAt('');
      setOrderType('ready_stock');
      setProductionLeadTime('5–7 business days');
      setCustomOrderNote('');
      setAllowCustomNote(false);
      setAddingCategory(false);
      setNewCategoryName('');
      setIsFeatured(false);
      setIsNewDrop(true);
      setLowStockThreshold(5);
      setTagsText('streetwear, heavyweight');
      setSeoTitle('');
      setSeoDescription('');
      setImages([]);
      setVariants([
        { id: 'temp-m', size: 'M', color: 'Black', sku: '', stockQuantity: 10, priceOverrideNaira: '', isAvailable: true, imageUrl: '' },
        { id: 'temp-l', size: 'L', color: 'Black', sku: '', stockQuantity: 12, priceOverrideNaira: '', isAvailable: true, imageUrl: '' },
        { id: 'temp-xl', size: 'XL', color: 'Black', sku: '', stockQuantity: 8, priceOverrideNaira: '', isAvailable: true, imageUrl: '' },
      ]);
    }
  }, [isOpen, product]);

  if (!isOpen) return null;

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingMedia(true);
    try {
      for (const file of Array.from(files)) {
        const optimized = await compressAndSanitizeImage(file, { maxDimension: 1200, quality: 0.82 });
        const uploadRes = await fetch('/api/admin/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dataUrl: optimized.dataUrl,
            filename: file.name,
            altText: `${name || 'Deen Drip Product'} view`,
          }),
        });
        const json = await uploadRes.json();
        if (!uploadRes.ok || !json?.asset?.url) {
          onToast(json?.error || `Failed to upload ${file.name}`, true);
          continue;
        }
        setImages((prev) => [
          ...prev,
          {
            id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            imageUrl: json.asset.url,
            altText: `${name || 'Deen Drip'} view ${prev.length + 1}`,
            isPrimary: prev.length === 0,
            isAlternate: prev.length === 1,
          },
        ]);
      }
      onToast('Images compressed & uploaded to Deen Drip media CDN.');
    } catch {
      onToast('Could not process selected image file.', true);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAddImageUrl = () => {
    const clean = urlInput.trim();
    if (!clean) return;
    setImages((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}`,
        imageUrl: clean,
        altText: `${name || 'Deen Drip'} view ${prev.length + 1}`,
        isPrimary: prev.length === 0,
        isAlternate: prev.length === 1,
      },
    ]);
    setUrlInput('');
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    setImages((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const addVariantRow = (presetSize = 'L') => {
    const cleanSlug = (slug || name || 'DD').toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 8);
    setVariants((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}-${prev.length}`,
        size: presetSize,
        color: prev[0]?.color || 'Black',
        sku: `${baseSku || cleanSlug || 'DD'}-${presetSize}-${prev.length + 1}`,
        stockQuantity: 10,
        priceOverrideNaira: '',
        isAvailable: true,
        imageUrl: '',
      },
    ]);
  };

  const handleSave = async (overrideStatus?: 'active' | 'draft' | 'archived') => {
    const finalPrice = Number(priceNaira);
    if (!name.trim() || !Number.isFinite(finalPrice) || finalPrice < 100) {
      onToast('Product name and a base price of at least ₦100 are required.', true);
      setSection('general');
      return;
    }

    const nextStatus = overrideStatus || status;
    const payload = {
      name: name.trim(),
      slug: slug.trim() || undefined,
      shortDescription: shortDescription.trim(),
      description: description.trim() || shortDescription.trim() || name.trim(),
      category,
      collection: collection.trim() || 'AW-26 Core',
      sku: baseSku.trim() || undefined,
      priceKobo: Math.round(finalPrice * 100),
      salePriceKobo: salePriceNaira ? Math.round(Number(salePriceNaira) * 100) : null,
      compareAtKobo: compareAtNaira ? Math.round(Number(compareAtNaira) * 100) : null,
      ...(canSeeCost ? { costKobo: costNaira ? Math.round(Number(costNaira) * 100) : null } : {}),
      status: nextStatus,
      isPublished: nextStatus === 'active',
      scheduledPublishAt: nextStatus === 'scheduled' ? scheduledPublishAt || null : null,
      orderType,
      productionLeadTime: orderType === 'ready_stock' ? '' : productionLeadTime.trim() || '5–7 business days',
      customOrderNote: orderType === 'ready_stock' ? '' : customOrderNote.trim(),
      allowCustomNote: orderType !== 'ready_stock' && allowCustomNote,
      isFeatured,
      isNewDrop,
      lowStockThreshold,
      seoTitle: seoTitle.trim(),
      seoDescription: seoDescription.trim(),
      tags: tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      images: images.map((im, idx) => ({
        id: im.id,
        imageUrl: im.imageUrl,
        altText: im.altText,
        isPrimary: im.isPrimary,
        isAlternate: im.isAlternate,
        sortOrder: idx,
      })),
      variants: variants.map((v) => ({
        id: v.id,
        size: v.size.trim() || 'ONE SIZE',
        color: v.color.trim() || undefined,
        sku: v.sku.trim(),
        stockQuantity: Math.max(0, Math.round(Number(v.stockQuantity || 0))),
        priceOverrideKobo: v.priceOverrideNaira ? Math.round(Number(v.priceOverrideNaira) * 100) : null,
        isAvailable: v.isAvailable,
        imageUrl: v.imageUrl || null,
      })),
    };

    setSaving(true);
    try {
      const url = product ? `/api/admin/products/${encodeURIComponent(product.id)}` : '/api/admin/products';
      const method = product ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          res.status === 401 || res.status === 403
            ? 'Your admin session expired or lacks permission. Please sign in again.'
            : res.status === 413
            ? 'Images or payload are too large. Remove or compress an image and try again.'
            : json?.error || `Could not save product (Error ${res.status}).`;
        onToast(msg, true);
        return;
      }
      onToast(
        product
          ? `"${name}" updated across catalog, variants & media.`
          : `"${name}" created (${nextStatus}).`
      );
      await onSaved();
      onClose();
    } catch (err) {
      const msg =
        err instanceof TypeError
          ? 'Network error — check your internet connection and try again.'
          : err instanceof Error
          ? err.message
          : 'Unexpected error while saving product.';
      onToast(msg, true);
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (!product) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `${name} (Copy)`,
          shortDescription,
          description: description || shortDescription || name,
          category,
          collection,
          priceKobo: Math.round(Number(priceNaira) * 100),
          salePriceKobo: salePriceNaira ? Math.round(Number(salePriceNaira) * 100) : null,
          compareAtKobo: compareAtNaira ? Math.round(Number(compareAtNaira) * 100) : null,
          status: 'draft',
          isPublished: false,
          isFeatured: false,
          isNewDrop: false,
          tags: tagsText.split(',').map((t) => t.trim()).filter(Boolean),
          images: images.map((im, idx) => ({ ...im, sortOrder: idx })),
          variants: variants.map((v, i) => ({
            size: v.size,
            color: v.color,
            sku: `${v.sku || 'DD'}-COPY-${i + 1}`,
            stockQuantity: v.stockQuantity,
          })),
        }),
      });
      if (!res.ok) {
        onToast('Failed to duplicate product.', true);
        return;
      }
      onToast('Product duplicated as draft.');
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!product) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) {
        onToast(json?.error || 'Failed to delete product.', true);
        return;
      }
      onToast(`Deleted "${product.name}".`);
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={styles.drawerOverlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.drawerPanel} style={{ width: 'min(720px, 100vw)' }}>
        <div className={styles.drawerHeader}>
          <div>
            <strong style={{ fontSize: '1.05rem', fontWeight: 900 }}>
              {product ? `Edit: ${product.name}` : 'Create New Product'}
            </strong>
            <div style={{ fontSize: '0.76rem', color: 'var(--ad-text-muted)' }}>
              {product ? `ID: ${product.id} · ${variants.length} variants` : 'Configure pricing, photography & size/color matrix'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {product?.isPublished && (
              <a
                href={`/products/${product.slug}`}
                target="_blank"
                rel="noreferrer"
                className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                style={{ textDecoration: 'none' }}
              >
                <Eye size={13} />
                <span>Storefront</span>
              </a>
            )}
            <button type="button" onClick={onClose} className={styles.iconBtn} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div style={{ display: 'flex', gap: 6, padding: '10px 18px', borderBottom: '1px solid var(--ad-border)', overflowX: 'auto' }}>
          {(
            [
              ['general', 'Details & Pricing'],
              ['media', `Media (${images.length})`],
              ['variants', `Sizes & Variants (${variants.length})`],
              ['seo', 'Tags & SEO'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`${styles.pillBtn} ${section === id ? styles.pillBtnActive : ''}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={styles.drawerBody}>
          {section === 'general' && (
            <>
              <div>
                <label className={styles.fieldLabel}>Product Name *</label>
                <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Deen Drip Heavyweight Hoodie - Onyx" />
              </div>

              <div className={styles.splitGrid2}>
                <div>
                  <label className={styles.fieldLabel}>URL Slug</label>
                  <input className={styles.input} value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="auto-generated-from-name" />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Base SKU</label>
                  <input className={styles.input} value={baseSku} onChange={(e) => setBaseSku(e.target.value.toUpperCase())} placeholder="DD-TEE-001" />
                </div>
              </div>

              <div className={styles.splitGrid2}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <label className={styles.fieldLabel} style={{ marginBottom: 0 }}>Category *</label>
                    {canManageProducts && (
                      <button
                        type="button"
                        onClick={() => setAddingCategory((v) => !v)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          color: 'var(--ad-sky)',
                          cursor: 'pointer',
                        }}
                      >
                        {addingCategory ? 'Cancel' : '+ New Category'}
                      </button>
                    )}
                  </div>
                  <select className={styles.select} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                    {(categories.length > 0 ? categories : FALLBACK_CATEGORIES).map((cat) => (
                      <option key={cat.slug} value={cat.slug}>
                        {cat.name}
                      </option>
                    ))}
                    {!(categories.length > 0 ? categories : FALLBACK_CATEGORIES).some((c) => c.slug === category) && (
                      <option value={category}>{category}</option>
                    )}
                  </select>
                  {addingCategory && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <input
                        className={styles.input}
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        placeholder="e.g. Bespoke Jalabs"
                      />
                      <button
                        type="button"
                        disabled={creatingCategory || !newCategoryName.trim()}
                        className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                        onClick={async () => {
                          if (!newCategoryName.trim()) return;
                          setCreatingCategory(true);
                          try {
                            const res = await fetch('/api/admin/categories', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ name: newCategoryName.trim(), showOnHome: true, isActive: true }),
                            });
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.error || 'Failed to add category');
                            if (Array.isArray(data.categories)) onCategoriesChanged?.(data.categories);
                            if (data.category?.slug) setCategory(data.category.slug as Category);
                            setNewCategoryName('');
                            setAddingCategory(false);
                            onToast(`Category "${data.category?.name || newCategoryName}" created.`);
                          } catch (err) {
                            onToast(err instanceof Error ? err.message : 'Failed to create category', true);
                          } finally {
                            setCreatingCategory(false);
                          }
                        }}
                      >
                        {creatingCategory ? '...' : 'Add'}
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className={styles.fieldLabel}>Collection</label>
                  <input className={styles.input} value={collection} onChange={(e) => setCollection(e.target.value)} placeholder="AW-26 Core" />
                </div>
              </div>

              <div
                style={{
                  border: '1px solid var(--ad-border)',
                  borderRadius: 10,
                  padding: 12,
                  background: 'var(--ad-surface-2, rgba(255,255,255,0.02))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div className={styles.splitGrid2}>
                  <div>
                    <label className={styles.fieldLabel}>Fulfillment Mode</label>
                    <select
                      className={styles.select}
                      value={orderType}
                      onChange={(e) => setOrderType(e.target.value as ProductOrderType)}
                    >
                      <option value="ready_stock">Ready to Ship (Standard Inventory)</option>
                      <option value="custom_made">Custom-Made / Atelier (Made to Order)</option>
                      <option value="preorder">Pre-Order Drop (Produced After Purchase)</option>
                    </select>
                  </div>
                  {orderType !== 'ready_stock' && (
                    <div>
                      <label className={styles.fieldLabel}>Production Lead Time</label>
                      <input
                        className={styles.input}
                        value={productionLeadTime}
                        onChange={(e) => setProductionLeadTime(e.target.value)}
                        placeholder="e.g. 5–7 business days"
                      />
                    </div>
                  )}
                </div>

                {orderType !== 'ready_stock' && (
                  <>
                    <div>
                      <label className={styles.fieldLabel}>Customer Studio Communication Note</label>
                      <textarea
                        className={styles.textarea}
                        rows={2}
                        value={customOrderNote}
                        onChange={(e) => setCustomOrderNote(e.target.value)}
                        placeholder="Shown on product page & order receipt: e.g. Tailored after your order is confirmed. Our atelier team will message you on WhatsApp / Email once ready for dispatch."
                      />
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={allowCustomNote}
                        onChange={(e) => setAllowCustomNote(e.target.checked)}
                      />
                      <span>Allow customer to add height / fit / tailoring note before adding to bag</span>
                    </label>
                  </>
                )}
              </div>

              <div className={styles.splitGrid2}>
                <div>
                  <label className={styles.fieldLabel}>Regular Price (₦) *</label>
                  <input className={styles.input} type="number" min="100" value={priceNaira} onChange={(e) => setPriceNaira(e.target.value)} />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Discounted Sale Price (₦)</label>
                  <input className={styles.input} type="number" min="0" value={salePriceNaira} onChange={(e) => setSalePriceNaira(e.target.value)} placeholder="Optional lower sale price" />
                </div>
              </div>

              <div className={styles.splitGrid2}>
                <div>
                  <label className={styles.fieldLabel}>Compare-at Price (₦)</label>
                  <input className={styles.input} type="number" min="0" value={compareAtNaira} onChange={(e) => setCompareAtNaira(e.target.value)} placeholder="Optional crossed-out price" />
                </div>
                {canSeeCost && (
                  <div>
                    <label className={styles.fieldLabel}>Unit Cost Price (₦ · Confidential)</label>
                    <input className={styles.input} type="number" min="0" value={costNaira} onChange={(e) => setCostNaira(e.target.value)} placeholder="Internal margin tracking" />
                  </div>
                )}
              </div>

              <div className={styles.splitGrid2}>
                <div>
                  <label className={styles.fieldLabel}>Publication Status</label>
                  <select className={styles.select} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                    <option value="active">Active (Live on Storefront)</option>
                    <option value="draft">Draft (Hidden)</option>
                    <option value="scheduled">Scheduled Drop</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className={styles.fieldLabel}>Low Stock Alert Threshold</label>
                  <input className={styles.input} type="number" min="1" max="200" value={lowStockThreshold} onChange={(e) => setLowStockThreshold(Number(e.target.value || 5))} />
                </div>
              </div>

              {status === 'scheduled' && (
                <div>
                  <label className={styles.fieldLabel}>Scheduled Publish Date/Time</label>
                  <input className={styles.input} type="datetime-local" value={scheduledPublishAt} onChange={(e) => setScheduledPublishAt(e.target.value)} />
                </div>
              )}

              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.84rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
                  <span>Featured Product</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.84rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={isNewDrop} onChange={(e) => setIsNewDrop(e.target.checked)} />
                  <span>Show in Homepage Drop Stage</span>
                </label>
              </div>

              <div>
                <label className={styles.fieldLabel}>Short Summary</label>
                <input className={styles.input} value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} placeholder="400 GSM combed cotton · boxy drop-shoulder silhouette" />
              </div>

              <div>
                <label className={styles.fieldLabel}>Full Product Description</label>
                <textarea className={styles.textarea} value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
              </div>
            </>
          )}

          {section === 'media' && (
            <>
              <div style={{ border: '1.5px dashed var(--ad-border-strong)', borderRadius: 12, padding: 18, textAlign: 'center', background: 'var(--ad-surface-alt)' }}>
                <label style={{ cursor: 'pointer', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <Upload size={22} />
                  <strong style={{ fontSize: '0.88rem' }}>
                    {uploadingMedia ? 'Optimizing & uploading to media CDN...' : 'Upload Front & Back Product Photography'}
                  </strong>
                  <span style={{ fontSize: '0.75rem', color: 'var(--ad-text-muted)' }}>
                    Auto-resized to 1200px WebP, stripped of EXIF, saved to `/api/media/...`
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    disabled={!canManageProducts || uploadingMedia}
                    onChange={(e) => handleFileUpload(e.target.files)}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className={styles.input}
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Or paste /assets/products/... or https://... URL"
                />
                <button type="button" onClick={handleAddImageUrl} className={`${styles.btn} ${styles.btnSecondary}`}>
                  Add URL
                </button>
              </div>

              {images.length === 0 ? (
                <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.84rem' }}>No product images added yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {images.map((im, idx) => (
                    <div
                      key={im.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: 10,
                        border: '1px solid var(--ad-border)',
                        borderRadius: 12,
                      }}
                    >
                      <img
                        src={im.imageUrl}
                        alt={im.altText}
                        style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, background: '#f1f5f9', flexShrink: 0 }}
                      />
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <input
                          className={styles.input}
                          style={{ minHeight: 32, fontSize: '0.78rem' }}
                          value={im.altText}
                          onChange={(e) =>
                            setImages((prev) => prev.map((x, i) => (i === idx ? { ...x, altText: e.target.value } : x)))
                          }
                          placeholder="Alt text description"
                        />
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() =>
                              setImages((prev) => prev.map((x, i) => ({ ...x, isPrimary: i === idx })))
                            }
                            className={`${styles.btn} ${im.isPrimary ? styles.btnSky : styles.btnSecondary} ${styles.btnSm}`}
                          >
                            <Star size={12} />
                            <span>{im.isPrimary ? 'Main Image' : 'Set Main'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setImages((prev) => prev.map((x, i) => ({ ...x, isAlternate: i === idx ? !x.isAlternate : false })))
                            }
                            className={`${styles.btn} ${im.isAlternate ? styles.btnPrimary : styles.btnSecondary} ${styles.btnSm}`}
                          >
                            <span>{im.isAlternate ? 'Back View ✓' : 'Set Back View'}</span>
                          </button>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <button type="button" onClick={() => moveImage(idx, -1)} className={styles.iconBtn} style={{ width: 30, height: 30 }} title="Move up">
                          <ArrowUp size={13} />
                        </button>
                        <button type="button" onClick={() => moveImage(idx, 1)} className={styles.iconBtn} style={{ width: 30, height: 30 }} title="Move down">
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                          className={styles.iconBtn}
                          style={{ width: 30, height: 30, color: 'var(--ad-danger)' }}
                          title="Remove"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {section === 'variants' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>
                  Manage sizes, colors, SKUs, price overrides &amp; stock levels
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {['S', 'M', 'L', 'XL', 'XXL', 'ONE SIZE'].map((sz) => (
                    <button key={sz} type="button" onClick={() => addVariantRow(sz)} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                      <Plus size={12} /> {sz}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {variants.map((v, idx) => (
                  <div key={v.id} className={styles.card} style={{ padding: 12 }}>
                    <div className={styles.splitGrid2} style={{ gap: 8 }}>
                      <div>
                        <label className={styles.fieldLabel}>Size</label>
                        <input
                          className={styles.input}
                          value={v.size}
                          onChange={(e) =>
                            setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, size: e.target.value } : x)))
                          }
                        />
                      </div>
                      <div>
                        <label className={styles.fieldLabel}>Color</label>
                        <input
                          className={styles.input}
                          value={v.color}
                          onChange={(e) =>
                            setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x)))
                          }
                          placeholder="Black, Onyx, Sage..."
                        />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr 0.9fr auto', gap: 8, marginTop: 8, alignItems: 'end' }}>
                      <div>
                        <label className={styles.fieldLabel}>SKU</label>
                        <input
                          className={styles.input}
                          value={v.sku}
                          onChange={(e) =>
                            setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, sku: e.target.value.toUpperCase() } : x)))
                          }
                        />
                      </div>
                      <div>
                        <label className={styles.fieldLabel}>Stock</label>
                        <input
                          className={styles.input}
                          type="number"
                          min="0"
                          placeholder="0"
                          value={v.stockQuantity === 0 ? '' : String(v.stockQuantity)}
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, stockQuantity: Math.max(0, Number(e.target.value || 0)) } : x))
                            )
                          }
                        />
                      </div>
                      <div>
                        <label className={styles.fieldLabel}>Override ₦</label>
                        <input
                          className={styles.input}
                          type="number"
                          min="0"
                          value={v.priceOverrideNaira}
                          placeholder="Base"
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, priceOverrideNaira: e.target.value } : x))
                            )
                          }
                        />
                      </div>
                      <button
                        type="button"
                        disabled={variants.length <= 1}
                        onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                        className={styles.iconBtn}
                        style={{ color: 'var(--ad-danger)' }}
                        title="Remove variant"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {section === 'seo' && (
            <>
              <div>
                <label className={styles.fieldLabel}>Product Tags (comma-separated)</label>
                <input className={styles.input} value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="aw26, modestwear, heavyweight, drop" />
              </div>
              <div>
                <label className={styles.fieldLabel}>SEO Meta Title</label>
                <input className={styles.input} value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} placeholder={`${name || 'Product'} | Deen Drip Streetwear`} />
              </div>
              <div>
                <label className={styles.fieldLabel}>SEO Meta Description</label>
                <textarea className={styles.textarea} value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} rows={3} />
              </div>

              {product && (
                <div className={styles.card} style={{ borderColor: 'var(--ad-danger)' }}>
                  <h4 className={styles.cardTitle}>Product Lifecycle Actions</h4>
                  <p className={styles.cardSub} style={{ marginBottom: 12 }}>
                    Duplicate to spin up a new colorway quickly, or archive/delete safely.
                  </p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {canManageProducts && (
                      <button type="button" onClick={handleDuplicate} disabled={saving} className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}>
                        <Copy size={13} /> Duplicate Product
                      </button>
                    )}
                    {canDeleteProducts && (
                      !confirmDelete ? (
                        <button type="button" onClick={() => setConfirmDelete(true)} className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}>
                          <Trash2 size={13} /> Delete Permanently
                        </button>
                      ) : (
                        <button type="button" onClick={handleDelete} disabled={saving} className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}>
                          Confirm Delete Product?
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {canManageProducts && (
          <div className={styles.drawerFooter}>
            <button type="button" onClick={() => handleSave('draft')} disabled={saving} className={`${styles.btn} ${styles.btnSecondary}`}>
              {saving ? 'Please wait...' : 'Save as Draft'}
            </button>
            <button
              type="button"
              onClick={() => handleSave()}
              disabled={saving}
              className={`${styles.btn} ${styles.btnPrimary} ${saving ? 'dd-btn-loading' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
            >
              {saving && <span className="dd-spinner dd-spinner-light" aria-hidden="true" />}
              <span>{saving ? 'Saving...' : product ? 'Save Changes' : 'Publish Product'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
