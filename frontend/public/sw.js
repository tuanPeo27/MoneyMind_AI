// MoneyMind AI service worker: makes the app installable and keeps the shell (HTML, JS, CSS, fonts, icons)
// available on a slow or briefly lost connection.
//
// Financial data is never cached here: every /api and /hubs request goes straight to the network, so a stale
// balance or another user's data can never be served from this cache.
const VERSION = 'v1';
const SHELL_CACHE = `mm-shell-${VERSION}`;
const ASSET_CACHE = `mm-assets-${VERSION}`;
const SHELL_URL = '/index.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.add(SHELL_URL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, ASSET_CACHE]);
    for (const key of await caches.keys()) if (key.startsWith('mm-') && !keep.has(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;           // Google sign-in, exchange rates, ...
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/hubs/')) return;

  // Page loads: always try the network so a new deploy shows up at once; offline, fall back to the cached shell.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) (await caches.open(SHELL_CACHE)).put(SHELL_URL, response.clone());
        return response;
      } catch {
        return (await caches.match(SHELL_URL)) ?? Response.error();
      }
    })());
    return;
  }

  // Vite assets carry a content hash in their name, so a cached copy is never out of date.
  if (url.pathname.startsWith('/assets/') || /\.(?:woff2|png|svg|webmanifest)$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(ASSET_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    })());
  }
});
