const CACHE = "field-helper-mx5ot9w8";
const FILES = ["./index.html","./assets/index-CqWxo-oM.css","./assets/index-eCX86P9V.js","./favicon.svg","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./manifest.webmanifest"];
function abs(file) { return new URL(file, self.location).href; }
const ASSETS = FILES.map(abs);
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cacheStore) => cacheStore.addAll(ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Open-Meteo and BigDataCloud are other origins. Do not cache them.
  // The page keeps the last forecast in localStorage and reads it offline.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;
  event.respondWith((async () => {
    const cacheStore = await caches.open(CACHE);
    const cached = await cacheStore.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) await cacheStore.put(request, response.clone());
      return response;
    } catch (error) {
      if (request.mode === 'navigate') {
        const fallback = await cacheStore.match(abs('./index.html'));
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
