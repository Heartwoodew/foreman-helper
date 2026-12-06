import { useCallback, useEffect, useState } from 'react';
import {
  PROJECT_EVENT,
  readDeviceProjectId,
  resolveCurrentProject,
  writeDeviceProjectId,
  type Project,
} from './lib/projects.ts';
import { useAppState } from './state-context.tsx';

export function useCurrentProject(): { project: Project; select: (id: string) => void } {
  const { state, update } = useAppState();
  const [deviceId, setDeviceId] = useState<string | null>(() => readDeviceProjectId());

  useEffect(() => {
    const sync = () => setDeviceId(readDeviceProjectId());
    window.addEventListener(PROJECT_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PROJECT_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const project = resolveCurrentProject(state.projects, deviceId, state.currentProjectId);

  useEffect(() => {
    const stored = readDeviceProjectId();
    if (stored && state.projects.some((item) => item.id === stored)) return;
    writeDeviceProjectId(project.id);
  }, [project.id, state.projects]);

  const select = useCallback(
    (id: string) => {
      if (!state.projects.some((item) => item.id === id)) return;
      writeDeviceProjectId(id);
      setDeviceId(id);
      update((prev) => ({ ...prev, currentProjectId: id }));
    },
    [state.projects, update],
  );

  return { project, select };
}
