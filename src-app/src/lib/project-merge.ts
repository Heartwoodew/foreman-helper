import { normaliseState, type AppState } from './state.ts';

/**
 * Move every record on the source project onto the target, then remove the source.
 * A same-day log is folded together so neither side's notes, photos, ticks or quantities are dropped.
 * The source id is kept as a tombstone so a later account sync cannot bring that project back.
 */
export function mergeIntoProject(state: AppState, sourceId: string, targetId: string): AppState {
  if (!sourceId || !targetId || sourceId === targetId) return state;
  const source = state.projects.find((project) => project.id === sourceId);
  const target = state.projects.find((project) => project.id === targetId);
  if (!source || !target) return state;
  if (state.removedProjects.some((row) => row.id === targetId || row.id === sourceId)) return state;
  return normaliseState({
    ...state,
    projects: state.projects.filter((project) => project.id !== sourceId),
    currentProjectId: targetId,
    removedProjects: [...state.removedProjects, { id: sourceId, into: targetId }],
  });
}
