'use client';

import { useEffect } from 'react';

/** Registers the app-shell service worker in production (research R-10). It never caches /api/*. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Installation is optional: the app works without it.
    });
  }, []);
  return null;
}
