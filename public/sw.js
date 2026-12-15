/**
 * Service worker de Hunter (PWA instalable/offline):
 * - App shell (HTML, manifiesto, iconos): cache-first tras la instalación.
 * - Navegación: red primero y fallback al index cacheado (offline).
 * - Assets con hash, modelo/WASM de MediaPipe y demás estáticos same-origin:
 *   cache-first con relleno en runtime (la 1ª visita online deja todo offline).
 * Sube CACHE_NAME para invalidar versiones antiguas.
 */
const CACHE_NAME = 'hunter-v1';

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const claves = await caches.keys();
      await Promise.all(
        claves.filter((clave) => clave !== CACHE_NAME).map((clave) => caches.delete(clave)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const red = await fetch(request);
          const cache = await caches.open(CACHE_NAME);
          cache.put('/index.html', red.clone());
          return red;
        } catch {
          const cacheada = await caches.match('/index.html');
          return cacheada ?? Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const enCache = await caches.match(request);
      if (enCache) {
        return enCache;
      }
      const red = await fetch(request);
      if (red.ok) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, red.clone());
      }
      return red;
    })(),
  );
});
