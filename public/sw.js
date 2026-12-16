/**
 * Service worker de Hunter (PWA instalable/offline):
 * - Al instalarse precachea la app completa (HTML, JS/CSS con hash, fuentes,
 *   manifiesto e iconos): la lista PRECACHE_URLS y el nombre de caché los
 *   genera `scripts/gen-sw.mjs` tras `vite build` (marcadores __BUILD_HASH__
 *   y __PRECACHE_URLS__). Así, tras la PRIMERA visita online, el juego abre
 *   y se juega sin conexión.
 * - Navegación: red primero y fallback al index cacheado (offline).
 * - Resto de GET same-origin (modelo/WASM de MediaPipe, chunks diferidos):
 *   cache-first con relleno en runtime; la 1ª vez que se usa la cámara se
 *   descargan y quedan offline para las siguientes.
 * El modo versus 1vs1 necesita internet (Broker PeerJS); el resto del juego
 * es 100% local.
 */
const CACHE_NAME = 'hunter-__BUILD_HASH__';

const PRECACHE_URLS = __PRECACHE_URLS__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)));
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
