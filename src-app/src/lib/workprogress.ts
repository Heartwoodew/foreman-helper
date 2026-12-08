import type { WorkStatus } from './survey.ts';

export type WorkPin = {
  id: string;
  kind: 'pit' | 'pipe';
  label: string;
  status: WorkStatus | '';
  finished: boolean;
};

export type WorkProgress = {
  activeId: string | null;
  items: WorkPin[];
};

const KEY = 'ffh-mark-work';

export function emptyProgress(): WorkProgress {
  return { activeId: null, items: [] };
}

export function openWork(progress: WorkProgress, pin: Omit<WorkPin, 'status' | 'finished'>): WorkProgress {
  const existing = progress.items.find((item) => item.kind === pin.kind && item.id === pin.id);
  if (existing) {
    if (existing.finished) return { ...progress, activeId: existing.id };
    return { ...progress, activeId: existing.id, items: progress.items.map((item) => (item.id === existing.id && item.kind === existing.kind ? { ...item, label: pin.label } : item)) };
  }
  const next: WorkPin = { ...pin, status: '', finished: false };
  return { activeId: next.id, items: [next, ...progress.items] };
}

export function setWorkStatus(progress: WorkProgress, id: string, status: WorkStatus | ''): WorkProgress {
  return {
    ...progress,
    items: progress.items.map((item) => (item.id === id && !item.finished ? { ...item, status } : item)),
  };
}

export function finishWork(progress: WorkProgress, id: string): WorkProgress {
  const items = progress.items.map((item) => (item.id === id ? { ...item, finished: true } : item));
  const activeId = progress.activeId === id ? items.find((item) => !item.finished)?.id ?? null : progress.activeId;
  return { activeId, items };
}

export function cancelWork(progress: WorkProgress, id: string): WorkProgress {
  const items = progress.items.filter((item) => item.id !== id);
  const activeId = progress.activeId === id ? items.find((item) => !item.finished)?.id ?? null : progress.activeId;
  return { activeId, items };
}

export function loadWorkProgress(projectId: string): WorkProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyProgress();
    const parsed = JSON.parse(raw) as Record<string, WorkProgress>;
    const saved = parsed[projectId];
    if (!saved || !Array.isArray(saved.items)) return emptyProgress();
    return {
      activeId: typeof saved.activeId === 'string' ? saved.activeId : null,
      items: saved.items.filter((item) => item && (item.kind === 'pit' || item.kind === 'pipe') && typeof item.id === 'string'),
    };
  } catch {
    return emptyProgress();
  }
}

export function saveWorkProgress(projectId: string, progress: WorkProgress): void {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, WorkProgress>) : {};
    parsed[projectId] = progress;
    localStorage.setItem(KEY, JSON.stringify(parsed));
  } catch {
    return;
  }
}
