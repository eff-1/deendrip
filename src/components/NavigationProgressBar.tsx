'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

export default function NavigationProgressBar() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const prevPathRef = useRef(pathname);
  const trickleRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imgWaitRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimers = () => {
    if (trickleRef.current) {
      clearInterval(trickleRef.current);
      trickleRef.current = null;
    }
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (imgWaitRef.current) {
      clearInterval(imgWaitRef.current);
      imgWaitRef.current = null;
    }
  };

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.('a');
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      try {
        const dest = new URL(rawHref, window.location.origin);
        if (dest.origin !== window.location.origin) return;
        if (dest.pathname === window.location.pathname && dest.search === window.location.search) {
          return;
        }

        clearTimers();
        setVisible(true);
        setProgress(24);

        trickleRef.current = setInterval(() => {
          setProgress((prev) => (prev >= 84 ? prev : prev + (88 - prev) * 0.16));
        }, 180);

        // Safety cap in case of slow network or search-param-only changes
        finishTimerRef.current = setTimeout(() => {
          clearTimers();
          setProgress(100);
          setTimeout(() => {
            setVisible(false);
            setProgress(0);
          }, 220);
        }, 4800);
      } catch {
        // Ignore malformed hrefs
      }
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      clearTimers();
      document.removeEventListener('click', handleClick, true);
    };
  }, []);

  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;

      const completeNow = () => {
        clearTimers();
        setProgress(100);
        finishTimerRef.current = setTimeout(() => {
          setVisible(false);
          setProgress(0);
        }, 220);
      };

      const checkMainImagesLoaded = () => {
        const imgs = Array.from(document.querySelectorAll('main img')) as HTMLImageElement[];
        const priorityImgs = imgs.slice(0, 4);
        if (priorityImgs.length === 0) return true;
        return priorityImgs.every((img) => img.complete && img.naturalWidth > 0);
      };

      // Give React one frame to mount new route images, then wait until key preview images finish loading
      const startCheck = setTimeout(() => {
        setProgress((prev) => Math.max(prev, 72));
        if (checkMainImagesLoaded()) {
          completeNow();
          return;
        }
        imgWaitRef.current = setInterval(() => {
          if (checkMainImagesLoaded()) {
            completeNow();
          }
        }, 120);
      }, 60);

      const cap = setTimeout(completeNow, 3600);

      return () => {
        clearTimeout(startCheck);
        clearTimeout(cap);
        clearTimers();
      };
    }
  }, [pathname]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: '2.5px',
        zIndex: 2100,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          height: '100%',
          width: `${progress}%`,
          background: 'linear-gradient(90deg, #18181b 0%, #52525b 75%, #a1a1aa 100%)',
          transition: progress === 100 ? 'width 0.18s ease-out, opacity 0.22s ease' : 'width 0.24s ease-out',
          opacity: progress === 100 ? 0 : 1,
        }}
      />
    </div>
  );
}
