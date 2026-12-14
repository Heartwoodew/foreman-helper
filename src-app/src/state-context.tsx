import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { BackupFile } from './lib/backup.ts';
import {
  authErrorMessage,
  completeRedirect,
  confirmPassword,
  deleteSignedInUser,
  openUserCloud,
  watchAuth,
  type AccountUser,
  type CloudSession,
} from './lib/cloud.ts';
import { directoryPhotoIds } from './lib/contractors.ts';
import { crewPhotoIds } from './lib/crew.ts';
import { hasLocalWork, mergeAppState, mergeWeatherPlace, syncStart } from './lib/merge.ts';
import { emptyState, normaliseState, type AppState } from './lib/state.ts';
import { finishSync, syncFailureNote, wakeSync, type SyncQueue } from './lib/syncwrite.ts';
import { applyBackup, deletePhotosForUser, loadState, readDevicePhoto, saveState, setPhotoHooks, usingLocalFallback } from './lib/storage.ts';
import {
  applySavedPlace,
  DEVICE_WEATHER_KEY,
  readSavedPlace,
  restoreDeviceWeather,
  setWeatherPlaceSync,
  stashDeviceWeather,
  type SavedPlace,
} from './lib/weather.ts';

type SyncMode = 'device' | 'account';

type Api = {
  state: AppState;
  update: (recipe: (prev: AppState) => AppState) => void;
  replace: (next: AppState) => void;
  storageNote: string | null;
  user: AccountUser | null;
  authReady: boolean;
  syncMode: SyncMode;
  uploadOffer: boolean;
  accountNote: string | null;
  acceptUpload: () => Promise<void>;
  declineUpload: () => void;
  signOutUser: () => Promise<void>;
  deleteAccount: (password: string | null) => Promise<void>;
};

const Ctx = createContext<Api | null>(null);

function mergedKey(uid: string): string {
  return `ffh-merged:${uid}`;
}

function browserWeatherStore() {
  return {
    getItem: (key: string) => localStorage.getItem(key),
    setItem: (key: string, value: string) => localStorage.setItem(key, value),
    removeItem: (key: string) => localStorage.removeItem(key),
  };
}

function readStashedPlace(): SavedPlace | null {
  try {
    const raw = localStorage.getItem(DEVICE_WEATHER_KEY);
    if (raw === null) return readSavedPlace((key) => localStorage.getItem(key));
    const parsed = JSON.parse(raw) as { place?: string | null };
    if (!parsed.place) return null;
    return readSavedPlace(() => parsed.place ?? null);
  } catch {
    return null;
  }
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
  for (const meta of Object.values(state.photoMeta)) {
    if (meta.stampedId) ids.add(meta.stampedId);
  }
  for (const id of directoryPhotoIds(state.contractors, state.jobs)) ids.add(id);
  for (const id of crewPhotoIds(state.crew)) ids.add(id);
  return [...ids];
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [storageNote, setStorageNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncMode, setSyncMode] = useState<SyncMode>('device');
  const [uploadOffer, setUploadOffer] = useState(false);
  const [accountNote, setAccountNote] = useState<string | null>(null);

  const stateRef = useRef<AppState | null>(null);
  const userRef = useRef<AccountUser | null>(null);
  const modeRef = useRef<SyncMode>('device');
  const sessionRef = useRef<CloudSession | null>(null);
  const adoptedRef = useRef(false);
  const leavingRef = useRef(false);
  const cloudHold = useRef<AppState>(emptyState());
  const writeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncQueue = useRef<SyncQueue>({ pending: null, inflight: false });
  const authUnsub = useRef<(() => void) | null>(null);
  const deliverRef = useRef<(sent: AppState) => void>(() => undefined);

  const PENDING_SYNC = 'ffh-sync-pending';

  function rememberPending(state: AppState | null) {
    try {
      if (!state) sessionStorage.removeItem(PENDING_SYNC);
      else sessionStorage.setItem(PENDING_SYNC, JSON.stringify(state));
    } catch {
      // A full session store must not drop the in-memory queue.
    }
  }

  function readPending(): AppState | null {
    try {
      const raw = sessionStorage.getItem(PENDING_SYNC);
      if (!raw) return null;
      return normaliseState(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  const applyState = useCallback((next: AppState) => {
    stateRef.current = next;
    document.documentElement.dataset.theme = next.settings.theme;
    setState(next);
  }, []);

  const deliverSync = useCallback((sent: AppState) => {
    const session = sessionRef.current;
    if (!session || modeRef.current !== 'account') {
      const parked = finishSync(syncQueue.current, false, sent);
      syncQueue.current = parked.queue;
      rememberPending(parked.queue.pending);
      return;
    }
    void session.writeState(sent).then(() => {
      if (modeRef.current !== 'account') return;
      setAccountNote(null);
      const done = finishSync(syncQueue.current, true, sent);
      syncQueue.current = done.queue;
      rememberPending(done.send ?? done.queue.pending);
      if (done.send) deliverRef.current(done.send);
    }).catch((error: unknown) => {
      console.error('Field Helper could not sync', error);
      if (modeRef.current !== 'account') return;
      setAccountNote(syncFailureNote(error, navigator.onLine));
      const done = finishSync(syncQueue.current, false, sent);
      syncQueue.current = done.queue;
      rememberPending(done.send ?? done.queue.pending);
      if (done.send) deliverRef.current(done.send);
    });
  }, []);

  useEffect(() => {
    deliverRef.current = deliverSync;
  }, [deliverSync]);

  const wakeCloudWrite = useCallback(() => {
    const step = wakeSync(syncQueue.current);
    syncQueue.current = step.queue;
    if (step.send) deliverSync(step.send);
  }, [deliverSync]);

  const queueCloudWrite = useCallback((next: AppState) => {
    syncQueue.current = { ...syncQueue.current, pending: next };
    rememberPending(next);
    if (writeTimer.current) clearTimeout(writeTimer.current);
    writeTimer.current = setTimeout(() => {
      writeTimer.current = null;
      wakeCloudWrite();
    }, 400);
  }, [wakeCloudWrite]);

  const bindPhotos = useCallback((session: CloudSession) => {
    setPhotoHooks({
      save: (id, blob) => session.savePhoto(id, blob),
      get: (id) => session.getPhoto(id),
      remove: (id) => session.removePhoto(id),
    });
    setWeatherPlaceSync((place) => {
      if (modeRef.current !== 'account') return;
      void session.writePlace(place).catch(() => undefined);
    });
  }, []);

  const enterAccountMode = useCallback(
    async (next: AppState) => {
      const session = sessionRef.current;
      modeRef.current = 'account';
      setSyncMode('account');
      if (session) bindPhotos(session);
      applyState(next);
      setAccountNote(null);
      const place = await session?.readPlace();
      if (place && modeRef.current === 'account') applySavedPlace((key, value) => localStorage.setItem(key, value), place);
    },
    [applyState, bindPhotos],
  );

  const adopt = useCallback(
    async (account: AccountUser, cloud: AppState) => {
      const local = await loadState();
      const rememberedRaw = localStorage.getItem(mergedKey(account.uid));
      const remembered = rememberedRaw === 'yes' || rememberedRaw === 'no' ? rememberedRaw : null;
      cloudHold.current = cloud;
      const start = syncStart(local, cloud, remembered);
      setUploadOffer(start.offer);
      if (start.mode === 'account') {
        await enterAccountMode(cloud);
        return;
      }
      modeRef.current = 'device';
      setSyncMode('device');
      setAccountNote(start.offer ? null : 'Signed in. These records are still only on this phone.');
    },
    [enterAccountMode],
  );

  const leave = useCallback(async () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    const uid = userRef.current?.uid ?? null;
    modeRef.current = 'device';
    setSyncMode('device');
    setPhotoHooks({});
    setWeatherPlaceSync(null);
    if (writeTimer.current) {
      clearTimeout(writeTimer.current);
      writeTimer.current = null;
    }
    const session = sessionRef.current;
    sessionRef.current = null;
    adoptedRef.current = false;
    userRef.current = null;
    setUser(null);
    setUploadOffer(false);
    authUnsub.current?.();
    authUnsub.current = null;
    let note: string | null = null;
    if (session) note = await session.close();
    if (uid) await deletePhotosForUser(uid);
    restoreDeviceWeather(browserWeatherStore());
    const local = await loadState();
    applyState(local);
    setAccountNote(note);
    authUnsub.current = watchAuth((next) => {
      void onUserRef.current(next);
    });
    leavingRef.current = false;
  }, [applyState]);

  const onUserRef = useRef<(next: AccountUser | null) => Promise<void>>(async () => undefined);

  const acceptUpload = useCallback(async () => {
    const account = userRef.current;
    const session = sessionRef.current;
    if (!account || !session) return;
    const local = await loadState();
    const cloud = modeRef.current === 'account' ? (stateRef.current ?? emptyState()) : cloudHold.current;
    const merged = mergeAppState(local, cloud);
    const place = mergeWeatherPlace(readStashedPlace(), await session.readPlace());
    await session.writeState(merged);
    if (place) {
      await session.writePlace(place);
      applySavedPlace((key, value) => localStorage.setItem(key, value), place);
    }
    for (const id of photoIds(merged)) {
      const blob = await readDevicePhoto(id);
      if (blob) await session.savePhoto(id, blob);
    }
    localStorage.setItem(mergedKey(account.uid), 'yes');
    setUploadOffer(false);
    await enterAccountMode(merged);
  }, [enterAccountMode]);

  const declineUpload = useCallback(() => {
    const account = userRef.current;
    if (account) localStorage.setItem(mergedKey(account.uid), 'no');
    setUploadOffer(false);
    if (hasLocalWork(cloudHold.current)) {
      void enterAccountMode(cloudHold.current);
      return;
    }
    modeRef.current = 'device';
    setSyncMode('device');
    setAccountNote('Signed in. These records are still only on this phone.');
  }, [enterAccountMode]);

  const signOutUser = useCallback(async () => {
    await leave();
  }, [leave]);

  const deleteAccount = useCallback(
    async (password: string | null) => {
      const session = sessionRef.current;
      try {
        if (password) await confirmPassword(password);
        if (session) await session.deleteAll();
        await deleteSignedInUser();
      } catch (error) {
        throw new Error(authErrorMessage(error) || 'The account was not deleted.');
      }
      await leave();
    },
    [leave],
  );

  useEffect(() => {
    loadState()
      .then((loaded) => {
        if (stateRef.current) return;
        applyState(loaded);
        if (usingLocalFallback()) {
          setStorageNote('This browser is keeping records in local storage. Export a backup often, especially if you add photos.');
        }
      })
      .catch(() => setError('Could not open on-device storage. Your notes cannot be saved in this browser.'));
  }, [applyState]);

  useEffect(() => {
    onUserRef.current = async (next) => {
      if (leavingRef.current) return;
      setAuthReady(true);
      if (!next) {
        if (sessionRef.current) await leave();
        else setUser(null);
        return;
      }
      if (userRef.current?.uid === next.uid) {
        setUser(next);
        return;
      }
      userRef.current = next;
      setUser(next);
      adoptedRef.current = false;
      stashDeviceWeather(browserWeatherStore());
      sessionRef.current?.close().catch(() => undefined);
      sessionRef.current = openUserCloud(
        next.uid,
        (cloud, trustworthy) => {
          if (!trustworthy) {
            setAccountNote('Signed in. Sync starts when this device has a connection.');
            return;
          }
          if (!adoptedRef.current) {
            adoptedRef.current = true;
            const pending = readPending();
            void adopt(next, pending ?? cloud).then(() => {
              if (pending && modeRef.current === 'account') queueCloudWrite(pending);
            });
            return;
          }
          if (modeRef.current === 'account') applyState(cloud);
          wakeCloudWrite();
        },
        (message) => setAccountNote(message),
      );
    };
  }, [adopt, applyState, leave, queueCloudWrite, wakeCloudWrite]);

  useEffect(() => {
    const onOnline = () => wakeCloudWrite();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [wakeCloudWrite]);

  useEffect(() => {
    let alive = true;
    void completeRedirect()
      .catch(() => undefined)
      .finally(() => {
        if (!alive) return;
        authUnsub.current = watchAuth((next) => {
          void onUserRef.current(next);
        });
      });
    return () => {
      alive = false;
      authUnsub.current?.();
    };
  }, []);

  const update = useCallback(
    (recipe: (prev: AppState) => AppState) => {
      setState((prev) => {
        if (!prev) return prev;
        const next = recipe(prev);
        stateRef.current = next;
        document.documentElement.dataset.theme = next.settings.theme;
        if (modeRef.current === 'account') queueCloudWrite(next);
        else void saveState(next);
        return next;
      });
    },
    [queueCloudWrite],
  );

  const replace = useCallback((next: AppState) => {
    stateRef.current = next;
    document.documentElement.dataset.theme = next.settings.theme;
    setState(next);
    if (modeRef.current === 'account') queueCloudWrite(next);
    else void saveState(next);
  }, [queueCloudWrite]);

  if (error) {
    return (
      <div className="app">
        <h1>Field Helper</h1>
        <p className="callout warn">{error}</p>
      </div>
    );
  }
  if (!state) {
    return (
      <div className="app">
        <h1>Field Helper</h1>
        <p>Opening your site records…</p>
      </div>
    );
  }
  return (
    <Ctx.Provider
      value={{
        state,
        update,
        replace,
        storageNote,
        user,
        authReady,
        syncMode,
        uploadOffer,
        accountNote,
        acceptUpload,
        declineUpload,
        signOutUser,
        deleteAccount,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAppState(): Api {
  const value = useContext(Ctx);
  if (!value) throw new Error('Storage is not ready.');
  return value;
}

export async function restoreIntoApp(file: BackupFile, replace: (next: AppState) => void): Promise<void> {
  const next = await applyBackup(file);
  replace(next);
}
