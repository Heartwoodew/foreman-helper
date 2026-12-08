const CACHE = "field-helper-mxepfpcc";
const FILES = ["./index.html","./assets/DRACOLoader-D5QUzmue.js","./assets/GLTFLoader-D-AS92uL.js","./assets/RoomEnvironment-DCcIykQm.js","./assets/index-Be5HzIWk.js","./assets/index-CCr6IInc.css","./draco/draco_decoder.wasm","./draco/draco_wasm_wrapper.js","./favicon.svg","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./manifest.webmanifest","./maps/site-map-4096-base.webp","./models/.gitkeep","./models/pipe-pp.glb","./models/pipe-rcp.glb","./models/pit-grate.glb","./models/pit-headwall.glb","./models/pit-inlet.glb","./models/pit-manhole.glb","./models/site-ground.glb","./plans/catchment-major.jpg","./plans/catchment-minor.jpg","./plans/earthworks-bands.png","./plans/earthworks-plan.jpg","./plans/esc-plan.jpg","./plans/flow-spreader.jpg","./plans/sewer-plan.jpg","./plans/stormwater-layout.jpg","./plans/water-plan.jpg","./ui/empty/no-deliveries.png","./ui/empty/no-photos.png","./ui/empty/no-work-marked.png","./ui/home-header-1600x500.webp","./ui/icons/add-photo-192.png","./ui/icons/diary-96.png","./ui/icons/home-96.png","./ui/icons/map-96.png","./ui/icons/mark-work-192.png","./ui/icons/photos-96.png","./ui/icons/todays-log-192.png","./ui/icons/work-96.png"];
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
  // Forecast, place lookup, map tiles and rain radar are other origins.
  // Leave Open-Meteo, BigDataCloud, OpenStreetMap and RainViewer on the network.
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
