import { blobToDataUrl, dataUrlToBlob } from './blob.ts';
import { BACKUP_APP, BACKUP_VERSION, type BackupFile } from './backup.ts';
import { directoryPhotoIds } from './contractors.ts';
import { crewPhotoIds } from './crew.ts';
import { normaliseState, type AppState } from './state.ts';

const DB_NAME = 'foreman-field-helper';
const DB_VERSION = 1;
const LS_STATE = 'ffh-state-v1';
const LS_PHOTO = 'ffh-photo:';

type PhotoHooks = {
  save?: (id: string, blob: Blob) => Promise<string | null>;
  get?: (id: string) => Promise<Blob | undefined>;
  remove?: (id: string) => Promise<void>;
};

let photoHooks: PhotoHooks = {};

/** While an account is signed in, photos go through these hooks instead of the shared phone store. */
export function setPhotoHooks(next: PhotoHooks): void {
  photoHooks = next;
}

function userPhotoKey(uid: string, id: string): string {
  return `${uid}:${id}`;
}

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

async function putPhoto(key: string, blob: Blob): Promise<void> {
  const db = await database();
  if (!db) {
    localStorage.setItem(LS_PHOTO + key, await blobToDataUrl(blob));
    return;
  }
  const tx = db.transaction('photos', 'readwrite');
  tx.objectStore('photos').put(blob, key);
  await transactionDone(tx);
}

async function readPhoto(key: string): Promise<Blob | undefined> {
  const db = await database();
  if (!db) {
    const dataUrl = localStorage.getItem(LS_PHOTO + key);
    return dataUrl ? dataUrlToBlob(dataUrl) : undefined;
  }
  const tx = db.transaction('photos', 'readonly');
  const stored = await requestResult(tx.objectStore('photos').get(key));
  return stored instanceof Blob ? stored : undefined;
}

async function removePhoto(key: string): Promise<void> {
  const db = await database();
  if (!db) {
    localStorage.removeItem(LS_PHOTO + key);
    return;
  }
  const tx = db.transaction('photos', 'readwrite');
  tx.objectStore('photos').delete(key);
  await transactionDone(tx);
}

/** Phone-only photo, ignoring any signed-in account hook. */
export async function readDevicePhoto(id: string): Promise<Blob | undefined> {
  return readPhoto(id);
}

export async function saveUidPhoto(uid: string, id: string, blob: Blob): Promise<void> {
  await putPhoto(userPhotoKey(uid, id), blob);
}

export async function readUidPhoto(uid: string, id: string): Promise<Blob | undefined> {
  return readPhoto(userPhotoKey(uid, id));
}

export async function deleteUidPhoto(uid: string, id: string): Promise<void> {
  await removePhoto(userPhotoKey(uid, id));
}

/** Drop photos that belonged to a signed-in account, including ones too big to sync. */
export async function deletePhotosForUser(uid: string): Promise<void> {
  const prefix = `${uid}:`;
  const db = await database();
  if (!db) {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(LS_PHOTO + prefix)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
    return;
  }
  const tx = db.transaction('photos', 'readwrite');
  const store = tx.objectStore('photos');
  const keys = await requestResult(store.getAllKeys());
  for (const key of keys) {
    if (String(key).startsWith(prefix)) store.delete(key);
  }
  await transactionDone(tx);
}

/** Returns a note when the photo could not be stored in the account. */
export async function savePhoto(id: string, blob: Blob): Promise<string | null> {
  if (photoHooks.save) return photoHooks.save(id, blob);
  await putPhoto(id, blob);
  return null;
}

export async function getPhoto(id: string): Promise<Blob | undefined> {
  if (photoHooks.get) {
    const cloud = await photoHooks.get(id);
    if (cloud) return cloud;
  }
  return readPhoto(id);
}

export async function deletePhoto(id: string): Promise<void> {
  if (photoHooks.remove) await photoHooks.remove(id);
  await removePhoto(id);
}

function photoIds(state: AppState): string[] {
  const ids = new Set<string>();
  for (const records of Object.values(state.logs)) {
    for (const record of records) {
      for (const id of record.photoIds) ids.add(id);
      for (const id of record.prestartPhotoIds ?? []) ids.add(id);
      for (const id of record.costingPhotoIds ?? []) ids.add(id);
    }
  }
  for (const meta of Object.values(state.photoMeta ?? {})) {
    if (meta.stampedId) ids.add(meta.stampedId);
  }
  for (const id of directoryPhotoIds(state.contractors ?? [], state.jobs ?? [])) ids.add(id);
  for (const id of crewPhotoIds(state.crew ?? [])) ids.add(id);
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
