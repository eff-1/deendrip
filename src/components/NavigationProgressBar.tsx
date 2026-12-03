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

  const clearTimers = () => {
    if (trickleRef.current) {
      clearInterval(trickleRef.current);
      trickleRef.current = null;
    }
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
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
        setProgress(28);

        trickleRef.current = setInterval(() => {
          setProgress(prev => (prev >= 86 ? prev : prev + (90 - prev) * 0.22));
        }, 160);

        // Safety auto-complete if a route only changed search params or finished cached
        finishTimerRef.current = setTimeout(() => {
          setProgress(100);
          setTimeout(() => {
            setVisible(false);
            setProgress(0);
          }, 220);
        }, 2800);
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
      clearTimers();
      const t1 = setTimeout(() => {
        setProgress(100);
      }, 0);
      const t2 = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 240);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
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
        height: '3px',
        zIndex: 2100,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          height: '100%',
          width: `${progress}%`,
          background: 'linear-gradient(90deg, #0284c7 0%, #38bdf8 65%, #7dd3fc 100%)',
          boxShadow: '0 0 12px rgba(56, 189, 248, 0.8)',
          transition: progress === 100 ? 'width 0.18s ease-out, opacity 0.22s ease' : 'width 0.22s ease-out',
          opacity: progress === 100 ? 0 : 1,
        }}
      />
    </div>
  );
}
