// Copy the production Field Helper into the Tauri window.
// The Windows program does not need a network to open. Records stay in the WebView2 profile.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(desktop, '../src-app/dist');
const frontend = resolve(desktop, 'frontend');

if (!existsSync(resolve(dist, 'index.html'))) {
  console.error('Build the web app first: cd src-app && npm run build');
  process.exit(1);
}

rmSync(frontend, { recursive: true, force: true });
cpSync(dist, frontend, { recursive: true });
console.log(`Bundled ${dist} into ${frontend}`);
