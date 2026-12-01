import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { BackupFile } from './lib/backup.ts';
import type { AppState } from './lib/state.ts';
import { applyBackup, loadState, saveState, usingLocalFallback } from './lib/storage.ts';

type Api = {
  state: AppState;
  update: (recipe: (prev: AppState) => AppState) => void;
  replace: (next: AppState) => void;
  storageNote: string | null;
};

const Ctx = createContext<Api | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [storageNote, setStorageNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadState()
      .then((loaded) => {
        setState(loaded);
        document.documentElement.dataset.theme = loaded.settings.theme;
        if (usingLocalFallback()) {
          setStorageNote('This browser is keeping records in local storage. Export a backup often, especially if you add photos.');
        }
      })
      .catch(() => setError('Could not open on-device storage. Your notes cannot be saved in this browser.'));
  }, []);

  const update = useCallback((recipe: (prev: AppState) => AppState) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = recipe(prev);
      document.documentElement.dataset.theme = next.settings.theme;
      void saveState(next);
      return next;
    });
  }, []);

  const replace = useCallback((next: AppState) => {
    document.documentElement.dataset.theme = next.settings.theme;
    setState(next);
  }, []);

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
  return <Ctx.Provider value={{ state, update, replace, storageNote }}>{children}</Ctx.Provider>;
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
