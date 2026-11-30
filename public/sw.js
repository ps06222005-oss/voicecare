const CACHE_NAME = 'voicecare-shell-v3';
const PRECACHE_ASSETS = [
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

function safeCachePut(cacheName, key, response) {
  return caches
    .open(cacheName)
    .then((cache) => cache.put(key, response))
    .catch(() => {
      // Ignore quota / private browsing cache write errors silently
    });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(PRECACHE_ASSETS.map((url) => cache.add(url))))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .catch(() => {})
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (!request.url || !request.url.startsWith('http')) return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin requests; never intercept cross-origin requests, sw.js, or manifest
  if (
    url.origin !== self.location.origin ||
    url.pathname === '/sw.js' ||
    url.pathname === '/manifest.webmanifest'
  ) {
    return;
  }

  // Navigation requests: Network-First without mutating navigate mode; never cache redirects/auth pages
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const contentType = response.headers.get('content-type') || '';
          if (
            response.ok &&
            response.type === 'basic' &&
            !response.redirected &&
            contentType.includes('text/html')
          ) {
            void safeCachePut(CACHE_NAME, '/index.html', response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html').catch(() => undefined);
          return (
            cached ||
            new Response('Offline — please reconnect to load VoiceCare.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  // Hashed Vite static bundles (/assets/*): Cache-First with strict MIME & same-origin checks
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches
        .match(request)
        .catch(() => undefined)
        .then((cached) => {
          if (cached) return cached;
          return fetch(request)
            .then((response) => {
              const contentType = response.headers.get('content-type') || '';
              if (
                response.ok &&
                response.type === 'basic' &&
                !response.redirected &&
                !contentType.includes('text/html')
              ) {
                void safeCachePut(CACHE_NAME, request, response.clone());
              }
              return response;
            })
            .catch(() => Response.error());
        })
    );
    return;
  }

  // Other same-origin static assets (icons, images): Stale-While-Revalidate safely
  event.respondWith(
    caches
      .match(request)
      .catch(() => undefined)
      .then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok && response.type === 'basic' && !response.redirected) {
              void safeCachePut(CACHE_NAME, request, response.clone());
            }
            return response;
          })
          .catch(() => cached || Response.error());
        return cached || networkFetch;
      })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
      return undefined;
    })
  );
});
