'use strict';

const CACHE_NAME = 'pitchcast-phone-shell-v1';
const PHONE_PATH = '/phone.html';
const SHELL_PATHS = ['/phone.html', '/shared.js', '/shared.css', '/manifest.webmanifest', '/logo.png'];
const SHELL_SET = new Set(SHELL_PATHS);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Tolerant precache: optional assets (e.g. /logo.png) must not block install.
    await Promise.allSettled(SHELL_PATHS.map((p) => cache.add(new Request(p, { method: 'GET' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Live match state and WebSocket traffic are strictly network-only.
  if (url.pathname.startsWith('/api/') || url.pathname === '/healthz' || req.headers.get('upgrade')) return;

  // Phone page navigations: network-first, cached phone shell when offline.
  const isPhoneNav = req.mode === 'navigate'
    && (url.pathname === PHONE_PATH || (url.pathname === '/' && url.searchParams.get('mode') === 'phone'));
  if (isPhoneNav) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(PHONE_PATH, fresh.clone());
        }
        return fresh;
      } catch (_) {
        return (await caches.match(PHONE_PATH))
          || new Response('Offline — phone app shell is not cached yet', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  // Static app shell assets: cache-first with quiet background refresh.
  if (SHELL_SET.has(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(url.pathname);
      const network = fetch(req).then((fresh) => {
        if (fresh.ok) cache.put(url.pathname, fresh.clone());
        return fresh;
      }).catch(() => null);
      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      return (await network) || Response.error();
    })());
  }
});
