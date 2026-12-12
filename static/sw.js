const CACHE_NAME = 'daizzy-pwa-v65';
const PREFETCH_CACHE = 'daizzy-prefetch-v65';
const PRECACHE_URLS = [
  '/static/css/daizzy.css?v=67',
  '/static/js/core.js?v=61',
  '/static/js/order.js?v=59',
  '/static/js/event.js?v=60',
  '/static/images/daizzy-logo.svg',
  '/static/images/icon-192.png',
  'https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => null)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== PREFETCH_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cache Lucide CDN script with stale-while-revalidate for fast page switches
  if (url.origin === 'https://unpkg.com' && url.pathname.includes('lucide')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const net = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api')) return;

  if (url.pathname.startsWith('/static/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // Store idle/hover prefetched pages in PREFETCH_CACHE
  if (request.headers.get('X-Prefetch') === '1') {
    event.respondWith(
      fetch(request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(PREFETCH_CACHE).then((cache) => cache.put(url.pathname + url.search, copy));
        }
        return res;
      })
    );
    return;
  }

  // Serve freshly prefetched HTML immediately and refresh in background
  if (request.mode === 'navigate' || request.headers.get('X-Soft-Nav') === '1') {
    const cacheKey = url.pathname + url.search;
    event.respondWith(
      caches.open(PREFETCH_CACHE).then((pCache) =>
        pCache.match(cacheKey).then((prefetched) => {
          const networkPromise = fetch(request)
            .then((res) => {
              if (res && res.ok) {
                const copy = res.clone();
                caches.open(CACHE_NAME).then((c) => c.put(request, copy));
                pCache.put(cacheKey, res.clone());
              }
              return res;
            })
            .catch(() => prefetched || caches.match(request));
          if (prefetched) {
            return prefetched;
          }
          return networkPromise;
        })
      )
    );
    return;
  }

  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  );
});
