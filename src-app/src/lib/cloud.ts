import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { appCheckSiteKey } from './appcheck.config.ts';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  setDoc,
  terminate,
  waitForPendingWrites,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { dataUrlToBlob, blobToDataUrl } from './blob.ts';
import { joinChunks } from './chunks.ts';
import { googleSignInUsesRedirect, LOCAL_PHOTO_NOTE, photoFitsInCloud } from './merge.ts';
import { healStoredState } from './projects.ts';
import { emptyState, normaliseState, type AppState } from './state.ts';
import { stripUndefined } from './syncwrite.ts';
import { deleteUidPhoto, readUidPhoto, saveUidPhoto } from './storage.ts';
import type { SavedPlace } from './weather.ts';

const firebaseConfig = {
  apiKey: 'AIzaSyD64pwR65nBRtFmK9p8oKWAiVnPnfARe3g',
  authDomain: 'foreman-field-helper.firebaseapp.com',
  projectId: 'foreman-field-helper',
  storageBucket: 'foreman-field-helper.firebasestorage.app',
  messagingSenderId: '227856331739',
  appId: '1:227856331739:web:7944eba44f6fb98fa72dfe',
};

const DATA_URL_LIMIT = 950_000;

export type AccountUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
};

export function toAccountUser(user: User): AccountUser {
  return { uid: user.uid, email: user.email, displayName: user.displayName };
}

export function authErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code) : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'That email address is not valid.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email or password is wrong.';
    case 'auth/email-already-in-use':
      return 'That email already has an account. Sign in instead.';
    case 'auth/weak-password':
      return 'Use a password of at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/unauthorized-domain':
      return 'This site is not authorised for sign-in yet.';
    case 'auth/requires-recent-login':
      return 'Sign in again, then delete the account.';
    case 'auth/network-request-failed':
      return 'No signal. Sign-in needs a connection the first time.';
    default:
      return 'That did not finish. Check the signal and try again.';
  }
}

let firebaseApp: FirebaseApp | null = null;
let firestore: Firestore | null = null;
let persistenceReady: Promise<void> = Promise.resolve();

export function fieldHelperApp(): FirebaseApp {
  return ensureApp();
}

let appCheckState: 'pending' | 'on' | 'off' = 'pending';

/**
 * Attach App Check before Firebase AI Logic. No site key means App Check is skipped.
 * A debug token is applied only for the desktop build, where reCAPTCHA cannot run.
 */
export function ensureAppCheck(app: FirebaseApp): boolean {
  if (appCheckState !== 'pending') return appCheckState === 'on';
  const desktop = import.meta.env.VITE_DESKTOP_BUILD === '1';
  const debugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
  if (desktop && typeof debugToken === 'string' && debugToken.trim() && typeof self !== 'undefined') {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken.trim();
  }
  const fromBuild = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
  const siteKey = appCheckSiteKey(typeof fromBuild === 'string' ? fromBuild : undefined);
  if (!siteKey) {
    appCheckState = 'off';
    return false;
  }
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
  appCheckState = 'on';
  return true;
}

function ensureApp(): FirebaseApp {
  if (!firebaseApp) {
    firebaseApp = initializeApp(firebaseConfig, 'ffh');
    persistenceReady = setPersistence(getAuth(firebaseApp), browserLocalPersistence).catch(() => undefined);
  }
  return firebaseApp;
}

async function readyAuth() {
  const app = ensureApp();
  await persistenceReady;
  return getAuth(app);
}

function ensureFirestore(): Firestore {
  if (firestore) return firestore;
  const app = ensureApp();
  try {
    firestore = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
  } catch {
    try {
      firestore = getFirestore(app);
    } catch {
      firestore = initializeFirestore(app, { localCache: persistentLocalCache() });
    }
  }
  return firestore;
}

export async function saveImportChunks(uid: string, id: string, meta: Record<string, unknown>, chunks: string[]): Promise<void> {
  const database = ensureFirestore();
  await setDoc(doc(database, 'users', uid, 'imports', id), { ...meta, chunkCount: chunks.length, updatedAt: new Date().toISOString() });
  for (let index = 0; index < chunks.length; index += 1) {
    await setDoc(doc(database, 'users', uid, 'imports', id, 'parts', String(index)), { text: chunks[index] });
  }
}

export async function loadImportChunks(uid: string): Promise<{ id: string; chunks: string[] }[]> {
  const database = ensureFirestore();
  const snaps = await getDocs(collection(database, 'users', uid, 'imports'));
  const datasets: { id: string; chunks: string[] }[] = [];
  for (const item of snaps.docs) {
    const count = Number((item.data() as { chunkCount?: unknown }).chunkCount ?? 0);
    const chunks: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const part = await getDoc(doc(database, 'users', uid, 'imports', item.id, 'parts', String(index)));
      const text = part.exists() ? (part.data() as { text?: unknown }).text : '';
      chunks.push(typeof text === 'string' ? text : '');
    }
    if (joinChunks(chunks)) datasets.push({ id: item.id, chunks });
  }
  return datasets;
}

export async function deleteImportChunks(uid: string, id: string): Promise<void> {
  const database = ensureFirestore();
  const parent = await getDoc(doc(database, 'users', uid, 'imports', id));
  const count = parent.exists() ? Number((parent.data() as { chunkCount?: unknown }).chunkCount ?? 0) : 0;
  for (let index = 0; index < count; index += 1) {
    await deleteDoc(doc(database, 'users', uid, 'imports', id, 'parts', String(index)));
  }
  if (parent.exists()) await deleteDoc(parent.ref);
}

export function watchAuth(onChange: (user: AccountUser | null) => void): () => void {
  return onAuthStateChanged(getAuth(ensureApp()), (user) => {
    onChange(user ? toAccountUser(user) : null);
  });
}

export async function completeRedirect(): Promise<AccountUser | null> {
  const result = await getRedirectResult(await readyAuth());
  return result?.user ? toAccountUser(result.user) : null;
}

export async function signUpWithEmail(email: string, password: string): Promise<void> {
  await createUserWithEmailAndPassword(await readyAuth(), email.trim(), password);
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(await readyAuth(), email.trim(), password);
}

export async function sendReset(email: string): Promise<void> {
  await sendPasswordResetEmail(await readyAuth(), email.trim());
}

export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  const auth = await readyAuth();
  const redirect = googleSignInUsesRedirect({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone:
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  });
  if (redirect) {
    await signInWithRedirect(auth, provider);
    return;
  }
  try {
    await signInWithPopup(auth, provider);
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code) : '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return;
    }
    throw error;
  }
}

export async function confirmGoogleAgain(): Promise<void> {
  const auth = await readyAuth();
  const user = auth.currentUser;
  if (!user) throw new Error('No one is signed in.');
  await reauthenticateWithPopup(user, new GoogleAuthProvider());
}

export async function confirmPassword(password: string): Promise<void> {
  const auth = await readyAuth();
  const user = auth.currentUser;
  if (!user?.email) throw new Error('This account has no email password. Confirm with Google instead.');
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
}

async function mirrorDocs(
  database: Firestore,
  uid: string,
  name: 'contractors' | 'jobs' | 'crew' | 'projects',
  items: { id: string }[],
  keepMissing = false,
): Promise<void> {
  const folder = collection(database, 'users', uid, name);
  let existing: string[] = [];
  try {
    const snap = await getDocs(folder);
    existing = snap.docs.map((item) => item.id);
  } catch {
    existing = [];
  }
  const next = new Set(items.map((item) => item.id));
  for (const item of items) {
    if (!item.id || item.id.includes('/')) continue;
    const plain = JSON.parse(JSON.stringify(item)) as { id: string };
    await setDoc(doc(database, 'users', uid, name, item.id), plain);
  }
  if (keepMissing) return;
  for (const id of existing) {
    if (!next.has(id)) await deleteDoc(doc(database, 'users', uid, name, id));
  }
}

async function readMirroredProjects(database: Firestore, uid: string): Promise<unknown[]> {
  try {
    const snap = await getDocs(collection(database, 'users', uid, 'projects'));
    return snap.docs.map((item) => item.data());
  } catch {
    return [];
  }
}

function placeFromDoc(value: unknown): SavedPlace | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.name !== 'string' || typeof row.latitude !== 'number' || typeof row.longitude !== 'number') return null;
  if (row.source !== 'gps' && row.source !== 'search') return null;
  return { name: row.name, latitude: row.latitude, longitude: row.longitude, source: row.source };
}

async function recompress(blob: Blob): Promise<Blob> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return blob;
  try {
    const bitmap = await createImageBitmap(blob);
    try {
      const maxEdge = 1024;
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return blob;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const next = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.6));
      return next ?? blob;
    } finally {
      bitmap.close();
    }
  } catch {
    return blob;
  }
}

export type CloudSession = {
  writeState: (state: AppState) => Promise<void>;
  writePlace: (place: SavedPlace | null) => Promise<void>;
  readPlace: () => Promise<SavedPlace | null>;
  savePhoto: (id: string, blob: Blob) => Promise<string | null>;
  getPhoto: (id: string) => Promise<Blob | undefined>;
  removePhoto: (id: string) => Promise<void>;
  deleteAll: () => Promise<void>;
  close: () => Promise<string | null>;
};

export function openUserCloud(
  uid: string,
  onState: (state: AppState, trustworthy: boolean) => void,
  onError: (message: string) => void,
): CloudSession {
  const database = ensureFirestore();
  const stateRef = doc(database, 'users', uid, 'data', 'state');
  const placeRef = doc(database, 'users', uid, 'data', 'weather');
  let canWrite = false;
  let lastStateJson = '';
  let snapshotTicket = 0;

  const unsubscribe = onSnapshot(
    stateRef,
    (snap) => {
      const mine = ++snapshotTicket;
      void (async () => {
        const waiting = !snap.exists() && snap.metadata.fromCache && navigator.onLine;
        if (waiting) return;
        const trustworthy = snap.exists() || !snap.metadata.fromCache;
        if (trustworthy) canWrite = true;
        const raw = snap.exists() ? (snap.data() as { state?: unknown }).state : null;
        const hadProjects = !!raw && typeof raw === 'object' && Array.isArray((raw as { projects?: unknown }).projects);
        const mirrored = snap.exists() ? await readMirroredProjects(database, uid) : [];
        if (mine !== snapshotTicket) return;
        const healed = raw ? healStoredState(raw, mirrored) : null;
        const state = healed ? normaliseState(healed) : emptyState();
        const json = JSON.stringify(state);
        if (trustworthy && json === lastStateJson) return;
        onState(state, trustworthy);
        if (!trustworthy || !snap.exists() || hadProjects) return;
        const clean = stripUndefined(state);
        lastStateJson = JSON.stringify(clean);
        try {
          await setDoc(stateRef, { state: clean, updatedAt: new Date().toISOString() });
          await mirrorDocs(database, uid, 'projects', clean.projects, true);
        } catch (error) {
          // The migrated copy is still what this device shows. The next edit writes it again.
          console.error('Field Helper could not store the migrated account copy', error);
        }
      })().catch(() => onError('Account records could not be read. This phone is still using its own copy.'));
    },
    () => onError('Account records could not be read. This phone is still using its own copy.'),
  );

  return {
    async writeState(state) {
      if (!canWrite) {
        const error = new Error('Sync has not started.');
        (error as { code?: string }).code = 'unavailable';
        throw error;
      }
      // normaliseState puts undefined back on optional diary fields. Firestore
      // rejects the whole document for that, online or not. Strip them after.
      const plain = stripUndefined(normaliseState(JSON.parse(JSON.stringify(state)) as unknown));
      lastStateJson = JSON.stringify(plain);
      await setDoc(stateRef, { state: plain, updatedAt: new Date().toISOString() });
      await mirrorDocs(database, uid, 'contractors', plain.contractors);
      await mirrorDocs(database, uid, 'jobs', plain.jobs);
      await mirrorDocs(database, uid, 'crew', plain.crew);
      await mirrorDocs(database, uid, 'projects', plain.projects, true);
    },
    async writePlace(place) {
      if (!canWrite) return;
      await setDoc(placeRef, { place: place ?? null, updatedAt: new Date().toISOString() });
    },
    async readPlace() {
      const snap = await getDoc(placeRef);
      if (!snap.exists()) return null;
      return placeFromDoc((snap.data() as { place?: unknown }).place);
    },
    async savePhoto(id, blob) {
      let prepared = blob;
      if (!photoFitsInCloud(prepared.size)) prepared = await recompress(prepared);
      const dataUrl = photoFitsInCloud(prepared.size) ? await blobToDataUrl(prepared) : '';
      if (!photoFitsInCloud(prepared.size) || dataUrl.length > DATA_URL_LIMIT) {
        await saveUidPhoto(uid, id, prepared);
        return LOCAL_PHOTO_NOTE;
      }
      await setDoc(doc(database, 'users', uid, 'photos', id), {
        dataUrl,
        type: prepared.type || 'image/jpeg',
        bytes: prepared.size,
        updatedAt: new Date().toISOString(),
      });
      return null;
    },
    async getPhoto(id) {
      try {
        const snap = await getDoc(doc(database, 'users', uid, 'photos', id));
        const dataUrl = snap.exists() ? (snap.data() as { dataUrl?: unknown }).dataUrl : null;
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) return dataUrlToBlob(dataUrl);
      } catch {
        // The local copy is checked next.
      }
      return readUidPhoto(uid, id);
    },
    async removePhoto(id) {
      await deleteDoc(doc(database, 'users', uid, 'photos', id)).catch(() => undefined);
      await deleteUidPhoto(uid, id);
    },
    async deleteAll() {
      const imports = await getDocs(collection(database, 'users', uid, 'imports'));
      for (const item of imports.docs) {
        const count = Number((item.data() as { chunkCount?: unknown }).chunkCount ?? 0);
        for (let index = 0; index < count; index += 1) {
          await deleteDoc(doc(database, 'users', uid, 'imports', item.id, 'parts', String(index))).catch(() => undefined);
        }
      }
      const photos = await getDocs(collection(database, 'users', uid, 'photos'));
      const contractors = await getDocs(collection(database, 'users', uid, 'contractors'));
      const jobs = await getDocs(collection(database, 'users', uid, 'jobs'));
      const crew = await getDocs(collection(database, 'users', uid, 'crew'));
      const projects = await getDocs(collection(database, 'users', uid, 'projects'));
      const refs = [
        stateRef,
        placeRef,
        ...imports.docs.map((item) => item.ref),
        ...photos.docs.map((item) => item.ref),
        ...contractors.docs.map((item) => item.ref),
        ...jobs.docs.map((item) => item.ref),
        ...crew.docs.map((item) => item.ref),
        ...projects.docs.map((item) => item.ref),
      ];
      for (let index = 0; index < refs.length; index += 400) {
        const batch = writeBatch(database);
        for (const ref of refs.slice(index, index + 400)) batch.delete(ref);
        await batch.commit();
      }
    },
    async close() {
      unsubscribe();
      let note: string | null = null;
      if (navigator.onLine) {
        await Promise.race([waitForPendingWrites(database), new Promise((resolve) => setTimeout(resolve, 4000))]);
      } else {
        note = 'Signed out offline. Changes that had not reached the account were removed from this phone.';
      }
      try {
        await terminate(database);
      } catch {
        note = note ?? 'Signed out. This phone may still have a copy until it is fully closed.';
      }
      try {
        await clearIndexedDbPersistence(database);
      } catch {
        note = 'Signed out. Close any other Field Helper tab so this account’s saved copy is cleared.';
      }
      firestore = null;
      const app = firebaseApp;
      firebaseApp = null;
      if (app) {
        try {
          await signOut(getAuth(app));
        } catch {
          // The app is going away either way.
        }
        try {
          await deleteApp(app);
        } catch {
          note = note ?? 'Signed out. Reload the page if the next person can still see this account.';
        }
      }
      return note;
    },
  };
}

export async function deleteSignedInUser(): Promise<void> {
  const auth = await readyAuth();
  const user = auth.currentUser;
  if (!user) throw new Error('No one is signed in.');
  try {
    await deleteUser(user);
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code) : '';
    if (code === 'auth/requires-recent-login') {
      throw new Error('Enter your password, or confirm with Google, then delete the account.');
    }
    throw error;
  }
}

export function signedInWithGoogle(): boolean {
  const app = firebaseApp;
  const user = app ? getAuth(app).currentUser : null;
  return Boolean(user?.providerData.some((provider) => provider.providerId === 'google.com'));
}
