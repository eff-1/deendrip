'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import type { CartItem } from '@/lib/types';

interface CartContextType {
  items: CartItem[];
  addItem: (item: CartItem, openDrawer?: boolean) => void;
  removeItem: (variantId: string) => void;
  updateQuantity: (variantId: string, quantity: number) => void;
  clearCart: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  subtotalKobo: number;
  itemCount: number;
  isHydrated: boolean;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const STORAGE_KEY = 'deendrip_cart_v1';
const FALLBACK_CART_IMAGE = '/assets/brand/deen-drip-logo-black.png';

function normalizeCartImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return FALLBACK_CART_IMAGE;
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return FALLBACK_CART_IMAGE;
}

function sanitizeStoredCartItems(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) return [];
  const valid: CartItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<CartItem>;
    if (!item.variantId || !item.productId || !item.name) continue;
    const priceKobo = Number(item.priceKobo);
    const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const maxStock = Math.max(1, Math.floor(Number(item.maxStock) || 99));
    if (!Number.isFinite(priceKobo) || priceKobo < 0) continue;

    valid.push({
      productId: String(item.productId),
      variantId: String(item.variantId),
      slug: item.slug ? String(item.slug) : undefined,
      name: String(item.name),
      size: String(item.size || 'One Size'),
      color: item.color ? String(item.color) : undefined,
      priceKobo,
      quantity: Math.min(quantity, maxStock),
      imageUrl: normalizeCartImageUrl(item.imageUrl),
      maxStock,
      orderType:
        item.orderType === 'custom_made' || item.orderType === 'preorder'
          ? item.orderType
          : 'ready_stock',
      productionLeadTime: item.productionLeadTime ? String(item.productionLeadTime) : undefined,
      customNote: item.customNote ? String(item.customNote) : undefined,
    });
  }
  return valid;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          setItems(sanitizeStoredCartItems(JSON.parse(stored)));
        }
      } catch {
        // Local storage unavailable or malformed
      } finally {
        setIsMounted(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isMounted) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Local storage full
    }
  }, [items, isMounted]);

  const addItem = useCallback((newItem: CartItem, openDrawer: boolean = false) => {
    const safeItem: CartItem = {
      ...newItem,
      imageUrl: normalizeCartImageUrl(newItem.imageUrl),
      maxStock: Math.max(1, Number(newItem.maxStock) || 99),
    };
    setItems(currentItems => {
      const existingIndex = currentItems.findIndex(i => i.variantId === safeItem.variantId);
      if (existingIndex > -1) {
        const updated = [...currentItems];
        const currentQty = updated[existingIndex].quantity;
        const newQty = Math.min(currentQty + safeItem.quantity, safeItem.maxStock);
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: newQty,
          imageUrl: safeItem.imageUrl,
          slug: safeItem.slug || updated[existingIndex].slug,
        };
        return updated;
      } else {
        return [...currentItems, safeItem];
      }
    });
    if (openDrawer) {
      setIsCartOpen(true);
    }
  }, []);

  const removeItem = useCallback((variantId: string) => {
    setItems(currentItems => currentItems.filter(i => i.variantId !== variantId));
  }, []);

  const updateQuantity = useCallback((variantId: string, quantity: number) => {
    if (quantity <= 0) {
      setItems(currentItems => currentItems.filter(i => i.variantId !== variantId));
      return;
    }
    setItems(currentItems =>
      currentItems.map(i => {
        if (i.variantId === variantId) {
          return { ...i, quantity: Math.min(quantity, i.maxStock) };
        }
        return i;
      })
    );
  }, []);

  const clearCart = useCallback(() => {
    setItems(prev => (prev.length === 0 ? prev : []));
  }, []);

  const subtotalKobo = items.reduce((sum, item) => sum + item.priceKobo * item.quantity, 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        isCartOpen,
        setIsCartOpen,
        subtotalKobo,
        itemCount,
        isHydrated: isMounted,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
