import { zipSync } from 'fflate';
import { downloadBlob } from './download.ts';

/**
 * Packs a zip and hands files to the phone share sheet.
 * Nothing here sends mail or a message. The person picks the app and the recipient.
 */

export type ZipEntry = { zipPath: string; bytes: Uint8Array };

export type ShareFile = { name: string; bytes: Uint8Array; type: string };

export type ShareOutcome = 'shared' | 'cancelled' | 'downloaded';

export type ShareHost = {
  canShare?: (files: File[]) => boolean;
  share?: (files: File[], title: string) => Promise<void>;
  download: (name: string, bytes: Uint8Array, type: string) => void;
};

export function buildExportZip(pdfName: string, pdf: Uint8Array, files: ZipEntry[]): Uint8Array {
  const entries: Record<string, Uint8Array> = { [safeName(pdfName)]: copyBytes(pdf) };
  for (const file of files) {
    if (file.bytes.byteLength === 0) continue;
    const path = safeName(file.zipPath);
    if (!path || path === safeName(pdfName)) continue;
    entries[path] = copyBytes(file.bytes);
  }
  return zipSync(entries, { level: 6 });
}

export async function deliverExport(files: ShareFile[], title: string, host?: ShareHost): Promise<ShareOutcome> {
  const ready = files.filter((file) => file.bytes.byteLength > 0);
  const used = host ?? browserHost();
  const shared = await tryShare(ready, title, used);
  if (shared === 'shared' || shared === 'cancelled') return shared;
  const primary = ready.find((file) => file.name.endsWith('.zip')) ?? ready[0];
  if (primary) used.download(primary.name, primary.bytes, primary.type);
  return 'downloaded';
}

async function tryShare(files: ShareFile[], title: string, host: ShareHost): Promise<ShareOutcome | 'failed'> {
  if (!host.share || files.length === 0) return 'failed';
  const sets = shareSets(files.map(toFile));
  for (const set of sets) {
    if (set.length === 0) continue;
    if (host.canShare) {
      try {
        if (!host.canShare(set)) continue;
      } catch {
        continue;
      }
    }
    try {
      await host.share(set, title);
      return 'shared';
    } catch (error) {
      if (aborted(error)) return 'cancelled';
    }
  }
  return 'failed';
}

function shareSets(files: File[]): File[][] {
  const sets: File[][] = [files];
  if (files.length < 2) return sets;
  const zip = files.find((file) => file.name.endsWith('.zip'));
  const pdf = files.find((file) => file.type === 'application/pdf' || file.name.endsWith('.pdf'));
  if (zip) sets.push([zip]);
  if (pdf && pdf !== zip) sets.push([pdf]);
  return sets;
}

function browserHost(): ShareHost {
  return {
    canShare(files) {
      if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
      return navigator.canShare({ files });
    },
    share(files, title) {
      if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return Promise.reject(new Error('Share is not available.'));
      return navigator.share({ files, title });
    },
    download(name, bytes, type) {
      downloadBlob(name, new Blob([copyBytes(bytes)], { type }));
    },
  };
}

function toFile(file: ShareFile): File {
  return new File([copyBytes(file.bytes)], safeName(file.name), { type: file.type || 'application/octet-stream' });
}

function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  const copy = new Uint8Array(buffer);
  copy.set(bytes);
  return copy;
}

function safeName(name: string): string {
  return name.replace(/\\/g, '/').replace(/\.\./g, '').replace(/^\//, '');
}

function aborted(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && (error as { name?: string }).name === 'AbortError';
}
