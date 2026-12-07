/* QURVANTA Offline-First Service Worker */
const SHELL_CACHE = 'qurvanta-shell-v1';
const DATA_CACHE = 'qurvanta-api-v1';
const SHELL_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/brand/qurvanta-emblem.png',
  '/brand/qurvanta-logo-sm.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== DATA_CACHE)
          .map((k) => caches.delete(k)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept byte-range audio streaming or private recordings
  if (request.headers.get('range') || url.pathname.startsWith('/api/recordings/')) return;

  // Stale-while-revalidate for safe public curriculum & Quran GET calls
  if (
    url.pathname.startsWith('/api/curriculum/') ||
    url.pathname.startsWith('/api/quran/surahs') ||
    url.pathname === '/api/quizzes'
  ) {
    event.respondWith(
      caches.open(DATA_CACHE).then(async (cache) => {
        try {
          const networkRes = await fetch(request);
          if (networkRes.ok) {
            cache.put(request, networkRes.clone());
          }
          return networkRes;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          return new Response(
            JSON.stringify({ error: { code: 'OFFLINE', message: 'Offline and not yet cached.' } }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          );
        }
      }),
    );
    return;
  }

  // Skip other dynamic API requests
  if (url.pathname.startsWith('/api/')) return;

  // Navigation requests: network-first with cached SPA shell fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put('/', clone));
          }
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  // Static JS/CSS/Image assets: cache-first with background refresh
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(request, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    }),
  );
});
