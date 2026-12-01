import { blobToDataUrl, dataUrlToBlob } from './blob.ts';
import { BACKUP_APP, BACKUP_VERSION, type BackupFile } from './backup.ts';
import { normaliseState, type AppState } from './state.ts';

const DB_NAME = 'foreman-field-helper';
const DB_VERSION = 1;
const LS_STATE = 'ffh-state-v1';
const LS_PHOTO = 'ffh-photo:';

let preferLocal = false;

export function usingLocalFallback(): boolean {
  return preferLocal;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open storage.'));
  });
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function database(): Promise<IDBDatabase | null> {
  if (preferLocal) return Promise.resolve(null);
  dbPromise ??= openDb()
    .then((db) => db)
    .catch(() => {
      preferLocal = true;
      return null;
    });
  return dbPromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Storage request failed.'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Storage transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('Storage transaction was aborted.'));
  });
}

export async function loadState(): Promise<AppState> {
  const db = await database();
  if (!db) {
    try {
      const raw = localStorage.getItem(LS_STATE);
      return normaliseState(raw ? JSON.parse(raw) : null);
    } catch {
      return normaliseState(null);
    }
  }
  try {
    const tx = db.transaction('kv', 'readonly');
    const stored = await requestResult(tx.objectStore('kv').get('state'));
    return normaliseState(stored ?? null);
  } catch {
    preferLocal = true;
    return normaliseState(null);
  }
}

export async function saveState(state: AppState): Promise<void> {
  const db = await database();
  if (!db) {
    localStorage.setItem(LS_STATE, JSON.stringify(state));
    return;
  }
  const tx = db.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(state, 'state');
  await transactionDone(tx);
}

export async function savePhoto(id: string, blob: Blob): Promise<void> {
  const db = await database();
  if (!db) {
    localStorage.setItem(LS_PHOTO + id, await blobToDataUrl(blob));
    return;
  }
  const tx = db.transaction('photos', 'readwrite');
  tx.objectStore('photos').put(blob, id);
  await transactionDone(tx);
}

export async function getPhoto(id: string): Promise<Blob | undefined> {
  const db = await database();
  if (!db) {
    const dataUrl = localStorage.getItem(LS_PHOTO + id);
    return dataUrl ? dataUrlToBlob(dataUrl) : undefined;
  }
  const tx = db.transaction('photos', 'readonly');
  const stored = await requestResult(tx.objectStore('photos').get(id));
  return stored instanceof Blob ? stored : undefined;
}

export async function deletePhoto(id: string): Promise<void> {
  const db = await database();
  if (!db) {
    localStorage.removeItem(LS_PHOTO + id);
    return;
  }
  const tx = db.transaction('photos', 'readwrite');
  tx.objectStore('photos').delete(id);
  await transactionDone(tx);
}

function photoIds(state: AppState): string[] {
  const ids = new Set<string>();
  for (const records of Object.values(state.logs)) {
    for (const record of records) {
      for (const id of record.photoIds) ids.add(id);
    }
  }
  return [...ids];
}

export async function buildBackup(state: AppState): Promise<BackupFile> {
  const photos: BackupFile['photos'] = [];
  for (const id of photoIds(state)) {
    const blob = await getPhoto(id);
    if (!blob) continue;
    photos.push({
      id,
      name: `${id}.jpg`,
      type: blob.type || 'image/jpeg',
      dataUrl: await blobToDataUrl(blob),
    });
  }
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    state,
    photos,
  };
}

export async function applyBackup(file: BackupFile): Promise<AppState> {
  const state = normaliseState(file.state);
  const photos = file.photos.map((photo) => ({ id: photo.id, blob: dataUrlToBlob(photo.dataUrl) }));
  const db = await database();
  if (!db) {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(LS_PHOTO)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
    for (const photo of photos) localStorage.setItem(LS_PHOTO + photo.id, await blobToDataUrl(photo.blob));
    localStorage.setItem(LS_STATE, JSON.stringify(state));
    return state;
  }
  const tx = db.transaction(['kv', 'photos'], 'readwrite');
  tx.objectStore('photos').clear();
  for (const photo of photos) tx.objectStore('photos').put(photo.blob, photo.id);
  tx.objectStore('kv').put(state, 'state');
  await transactionDone(tx);
  return state;
}
