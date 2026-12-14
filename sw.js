const CACHE = "field-helper-r9-mxnrl4ca";
const FILES = ["./index.html","./assets/DRACOLoader-C-8PnyBJ.js","./assets/GLTFLoader-CcPtLsec.js","./assets/JobMap3D-CBrY-L0K.css","./assets/JobMap3D-D_1rhuJ4.js","./assets/NativeSiteMap-Dk0rXkth.js","./assets/OrbitControls-Py5Mu-ga.js","./assets/RoomEnvironment-D8SBflP1.js","./assets/SiteView3D-DyjWI_QU.js","./assets/index-46VYlbML.css","./assets/index-Dv0NGmRY.js","./assets/logpack-DcbSyMED.js","./assets/logpdf-CbqN4c_R.js","./assets/site3d-DKPXlaO_.js","./draco/draco_decoder.wasm","./draco/draco_wasm_wrapper.js","./favicon.svg","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./manifest.webmanifest","./maps/plans-rectified/catchment-major.webp","./maps/plans-rectified/catchment-minor.webp","./maps/plans-rectified/earthworks-bands.webp","./maps/plans-rectified/earthworks-plan.webp","./maps/plans-rectified/esc-plan.webp","./maps/plans-rectified/sewer-plan.webp","./maps/plans-rectified/stormwater-layout.webp","./maps/plans-rectified/water-plan.webp","./maps/site-cutfill.webp","./maps/site-map-4096-base.webp","./maps/site-topdown.webp","./models/.gitkeep","./models/pipe-pp.glb","./models/pipe-rcp.glb","./models/pit-grate.glb","./models/pit-headwall.glb","./models/pit-inlet.glb","./models/pit-manhole.glb","./models/site-ground.glb","./models/site_3d_manifest.json","./plans/catchment-major.jpg","./plans/catchment-minor.jpg","./plans/earthworks-bands.png","./plans/earthworks-plan.jpg","./plans/esc-plan.jpg","./plans/flow-spreader.jpg","./plans/sewer-plan.jpg","./plans/stormwater-layout.jpg","./plans/water-plan.jpg","./ui/empty/no-deliveries.png","./ui/empty/no-photos.png","./ui/empty/no-work-marked.png","./ui/home-header-1600x500.webp","./ui/icons/add-photo-192.png","./ui/icons/diary-96.png","./ui/icons/home-96.png","./ui/icons/map-96.png","./ui/icons/mark-work-192.png","./ui/icons/photos-96.png","./ui/icons/todays-log-192.png","./ui/icons/work-96.png","./visuals/teviot-hero.webp","./visuals/teviot-road.webp","./visuals/teviot-xray.webp"];
function abs(file) { return new URL(file, self.location).href; }
const ASSETS = FILES.map(abs);
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cacheStore = await caches.open(CACHE);
    await Promise.all(ASSETS.map(async (asset) => {
      const response = await fetch(asset, { cache: 'reload' });
      if (!response.ok) throw new Error('Cache install failed for ' + asset);
      await cacheStore.put(asset, response);
    }));
  })());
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
