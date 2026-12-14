import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

function fieldHelperServiceWorker(): Plugin {
  return {
    name: 'field-helper-sw',
    apply: 'build',
    async closeBundle() {
      const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist');
      const files = await walk(root);
      const relative = files
        .map((file) => `./${path.relative(root, file).split(path.sep).join('/')}`)
        // The site model is about 2 MB. Leave it out of the install cache so a phone
        // only downloads it when the 3D map is opened. The fetch handler still stores it after that.
        .filter((file) => file !== './sw.js' && !file.endsWith('/teviot_site_3d.glb'));
      const assets = Array.from(new Set(['./index.html', ...relative]));
      // Revision 7 is photo notes and the GPS plan fit, on top of revision 6
      // (daily log PDF export). Revision 5 was photo locations, crew read off a
      // prestart, and the removal of merge-into-project. The published name is
      // field-helper-r7-* with a new suffix on every build.
      // Phones drop field-helper-r4-*, r5-*, r6-*, and any earlier r7 cache.
      // Install bypasses the HTTP cache so the old layout cannot be stored again.
      const cacheRevision = 7;
      const cache = `field-helper-r${cacheRevision}-${Date.now().toString(36)}`;
      const source = `const CACHE = ${JSON.stringify(cache)};
const FILES = ${JSON.stringify(assets)};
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
`;
      await writeFile(path.join(root, 'sw.js'), source, 'utf8');
    },
  };
}

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

export default defineConfig({
  base: './',
  plugins: [react(), fieldHelperServiceWorker()],
});
