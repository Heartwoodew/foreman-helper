import { mergeContractors, mergeJobs } from './contractors.ts';
import { mergeCrew } from './crew.ts';
import { mergeProjectLists, preferProjectId, projectsAreWork } from './projects.ts';
import { emptyState, normaliseState, LOG_IDS, type AppState, type HourEntry, type LogRecord, type PlanTransform, type QuizTally } from './state.ts';
import type { SavedPlace } from './weather.ts';

/** Firestore documents must stay under 1 MB. A 700 KB JPEG is about 930 KB once encoded. */
export const CLOUD_PHOTO_BYTES = 700 * 1024;

export const LOCAL_PHOTO_NOTE =
  'This photo is over 700 KB, so it stays on this phone while you are signed in. It is not saved to the account, and it is removed from this phone when you sign out.';

export function photoFitsInCloud(byteLength: number): boolean {
  return Number.isFinite(byteLength) && byteLength >= 0 && byteLength <= CLOUD_PHOTO_BYTES;
}

/** True when this phone has records worth offering to upload. Theme alone does not count. */
export function hasLocalWork(state: AppState): boolean {
  const value = normaliseState(state);
  const fresh = emptyState();
  if (value.settings.name.trim() && value.settings.name.trim() !== fresh.settings.name) return true;
  if (Object.values(value.firstWeek).some(Boolean)) return true;
  if (value.holdToday.date && Object.values(value.holdToday.ticks).some(Boolean)) return true;
  if (value.toolboxDate || value.toolboxId) return true;
  if (value.hours.length > 0) return true;
  if (projectsAreWork(value.projects)) return true;
  for (const id of LOG_IDS) {
    if (value.logs[id].length > 0) return true;
  }
  const tallies = [...Object.values(value.quiz.byCard), ...Object.values(value.quiz.byTopic)];
  if (tallies.some((tally) => tally.correct > 0 || tally.wrong > 0)) return true;
  return value.contractors.length > 0 || value.jobs.length > 0 || value.crew.length > 0;
}

function preferText(local: string, cloud: string): string {
  const left = local.trim();
  const right = cloud.trim();
  if (!left) return cloud;
  if (!right) return local;
  if (left === right) return cloud;
  if (left.includes(right)) return local;
  if (right.includes(left)) return cloud;
  return `${cloud}\n${local}`;
}

function orTicks(local: Record<string, boolean>, cloud: Record<string, boolean>): Record<string, boolean> {
  const ticks = { ...cloud };
  for (const [key, value] of Object.entries(local)) ticks[key] = Boolean(ticks[key]) || Boolean(value);
  return ticks;
}

function mergeLog(local: LogRecord, cloud: LogRecord): LogRecord {
  const fields = { ...cloud.fields };
  for (const [key, value] of Object.entries(local.fields)) fields[key] = preferText(value, fields[key] ?? '');
  return {
    id: cloud.id,
    date: local.date > cloud.date ? local.date : cloud.date,
    notes: preferText(local.notes, cloud.notes),
    photoIds: [...new Set([...cloud.photoIds, ...local.photoIds])],
    ticks: orTicks(local.ticks, cloud.ticks),
    fields,
    projectId: preferProjectId(local.projectId, cloud.projectId),
    prestartPhotoIds: [...new Set([...(cloud.prestartPhotoIds ?? []), ...(local.prestartPhotoIds ?? [])])],
    costingPhotoIds: [...new Set([...(cloud.costingPhotoIds ?? []), ...(local.costingPhotoIds ?? [])])],
    pins: mergePins(local.pins, cloud.pins),
    heights: mergeHeights(local.heights, cloud.heights),
    work: mergeWork(local.work, cloud.work),
    attendance: mergeAttendance(local.attendance, cloud.attendance),
    deliveryLines: mergeDeliveries(local.deliveryLines, cloud.deliveryLines),
    ...(local.carriedFrom || cloud.carriedFrom ? { carriedFrom: local.carriedFrom || cloud.carriedFrom } : {}),
  };
}

function mergeAttendance(local: LogRecord['attendance'], cloud: LogRecord['attendance']): LogRecord['attendance'] {
  if (!local && !cloud) return undefined;
  const byId = new Map<string, NonNullable<LogRecord['attendance']>[number]>();
  for (const row of cloud ?? []) byId.set(row.id, row);
  for (const row of local ?? []) byId.set(row.id, row);
  return [...byId.values()];
}

function mergeDeliveries(local: LogRecord['deliveryLines'], cloud: LogRecord['deliveryLines']): LogRecord['deliveryLines'] {
  if (!local && !cloud) return undefined;
  const byId = new Map<string, NonNullable<LogRecord['deliveryLines']>[number]>();
  for (const row of cloud ?? []) byId.set(row.id, row);
  for (const row of local ?? []) byId.set(row.id, row);
  return [...byId.values()];
}

function mergeHeights(local: LogRecord['heights'], cloud: LogRecord['heights']): LogRecord['heights'] {
  const byId = new Map<string, NonNullable<LogRecord['heights']>[number]>();
  for (const pin of cloud ?? []) byId.set(pin.id, pin);
  for (const pin of local ?? []) byId.set(pin.id, pin);
  const pins = [...byId.values()];
  return pins.length > 0 ? pins : undefined;
}

function mergePins(local: LogRecord['pins'], cloud: LogRecord['pins']): LogRecord['pins'] {
  const byId = new Map<string, NonNullable<LogRecord['pins']>[number]>();
  for (const pin of cloud ?? []) byId.set(pin.photoId, pin);
  for (const pin of local ?? []) byId.set(pin.photoId, pin);
  return [...byId.values()];
}

function mergeWork(local: LogRecord['work'], cloud: LogRecord['work']): LogRecord['work'] {
  if (!local && !cloud) return undefined;
  return {
    lineIds: [...new Set([...(cloud?.lineIds ?? []), ...(local?.lineIds ?? [])])],
    structureIds: [...new Set([...(cloud?.structureIds ?? []), ...(local?.structureIds ?? [])])],
    status: local?.status || cloud?.status || '',
    box: local?.box ?? cloud?.box ?? null,
  };
}

function mergeLogs(local: LogRecord[], cloud: LogRecord[]): LogRecord[] {
  const byId = new Map<string, LogRecord>();
  for (const row of cloud) byId.set(row.id, row);
  for (const row of local) {
    const existing = byId.get(row.id);
    byId.set(row.id, existing ? mergeLog(row, existing) : row);
  }
  return [...byId.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function mergeHours(local: HourEntry[], cloud: HourEntry[]): HourEntry[] {
  const byId = new Map<string, HourEntry>();
  for (const row of cloud) byId.set(row.id, row);
  for (const row of local) {
    const existing = byId.get(row.id);
    if (!existing) {
      byId.set(row.id, row);
      continue;
    }
    const notes = preferText(row.notes, existing.notes);
    byId.set(row.id, {
      ...existing,
      name: preferText(row.name, existing.name).split('\n')[0] || existing.name,
      date: row.date > existing.date ? row.date : existing.date,
      hours: Math.max(existing.hours, row.hours),
      notes,
    });
  }
  return [...byId.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function sumTallies(local: Record<string, QuizTally>, cloud: Record<string, QuizTally>): Record<string, QuizTally> {
  const keys = new Set([...Object.keys(local), ...Object.keys(cloud)]);
  const tallies: Record<string, QuizTally> = {};
  for (const key of keys) {
    tallies[key] = {
      correct: (local[key]?.correct ?? 0) + (cloud[key]?.correct ?? 0),
      wrong: (local[key]?.wrong ?? 0) + (cloud[key]?.wrong ?? 0),
    };
  }
  return tallies;
}

function mergeName(local: string, cloud: string): string {
  const fresh = emptyState().settings.name;
  const left = local.trim();
  const right = cloud.trim();
  const leftDefault = !left || left === fresh;
  const rightDefault = !right || right === fresh;
  if (leftDefault && rightDefault) return fresh;
  if (leftDefault) return right;
  if (rightDefault) return left;
  if (left === right) return left;
  return left.length >= right.length ? left : right;
}

function mergeHold(local: AppState['holdToday'], cloud: AppState['holdToday']): AppState['holdToday'] {
  if (!local.date) return cloud;
  if (!cloud.date) return local;
  if (local.date === cloud.date) return { date: local.date, ticks: orTicks(local.ticks, cloud.ticks) };
  return local.date > cloud.date ? local : cloud;
}

function mergeToolbox(local: AppState, cloud: AppState): { toolboxDate: string; toolboxId: string } {
  if (local.toolboxDate === cloud.toolboxDate) {
    return { toolboxDate: local.toolboxDate, toolboxId: local.toolboxId || cloud.toolboxId };
  }
  if (local.toolboxDate > cloud.toolboxDate) return { toolboxDate: local.toolboxDate, toolboxId: local.toolboxId };
  return { toolboxDate: cloud.toolboxDate, toolboxId: cloud.toolboxId };
}

/** One-time combine of this phone and the account. Records are unioned. A repeated call would double quiz counts. */
export function mergeAppState(local: AppState, cloud: AppState): AppState {
  const left = normaliseState(local);
  const right = normaliseState(cloud);
  const toolbox = mergeToolbox(left, right);
  return normaliseState({
    settings: {
      theme:
        left.settings.theme === 'dark' || right.settings.theme === 'dark'
          ? 'dark'
          : left.settings.theme === 'site' || right.settings.theme === 'site'
            ? 'site'
            : 'earth',
      name: mergeName(left.settings.name, right.settings.name),
    },
    firstWeek: orTicks(left.firstWeek, right.firstWeek),
    holdToday: mergeHold(left.holdToday, right.holdToday),
    toolboxDate: toolbox.toolboxDate,
    toolboxId: toolbox.toolboxId,
    logs: {
      prestart: mergeLogs(left.logs.prestart, right.logs.prestart),
      dewatering: mergeLogs(left.logs.dewatering, right.logs.dewatering),
      ass: mergeLogs(left.logs.ass, right.logs.ass),
      pipe: mergeLogs(left.logs.pipe, right.logs.pipe),
      compaction: mergeLogs(left.logs.compaction, right.logs.compaction),
      traffic: mergeLogs(left.logs.traffic, right.logs.traffic),
      diary: mergeLogs(left.logs.diary, right.logs.diary),
    },
    hours: mergeHours(left.hours, right.hours),
    quiz: {
      byCard: sumTallies(left.quiz.byCard, right.quiz.byCard),
      byTopic: sumTallies(left.quiz.byTopic, right.quiz.byTopic),
    },
    contractors: mergeContractors(left.contractors, right.contractors),
    jobs: mergeJobs(left.jobs, right.jobs),
    crew: mergeCrew(left.crew, right.crew),
    projects: mergeProjectLists(left.projects, right.projects),
    currentProjectId: left.currentProjectId || right.currentProjectId,
    surveyEdits: {
      structures: { ...right.surveyEdits.structures, ...left.surveyEdits.structures },
      pipes: { ...right.surveyEdits.pipes, ...left.surveyEdits.pipes },
    },
    photoMeta: { ...right.photoMeta, ...left.photoMeta },
    planFits: mergePlanFits(left.planFits, right.planFits),
    removedProjects: [...right.removedProjects, ...left.removedProjects],
  });
}

function mergePlanFits(
  local: Record<string, Record<string, PlanTransform>>,
  cloud: Record<string, Record<string, PlanTransform>>,
): Record<string, Record<string, PlanTransform>> {
  const out: Record<string, Record<string, PlanTransform>> = {};
  for (const projectId of new Set([...Object.keys(cloud), ...Object.keys(local)])) {
    out[projectId] = { ...cloud[projectId], ...local[projectId] };
  }
  return out;
}

/** This phone's chosen place wins when both sides have one. */
export function mergeWeatherPlace(local: SavedPlace | null, cloud: SavedPlace | null): SavedPlace | null {
  if (local) return local;
  return cloud;
}

export type SyncStart =
  | { mode: 'account'; offer: boolean }
  | { mode: 'device'; offer: boolean };

/**
 * What to show after sign-in.
 * Offer once. If the account already has records, show those while asking.
 * If it does not, keep showing this phone until the person uploads.
 */
export function syncStart(local: AppState, cloud: AppState, remembered: 'yes' | 'no' | null): SyncStart {
  const localWork = hasLocalWork(local);
  const cloudWork = hasLocalWork(cloud);
  if (localWork && remembered === null) {
    return cloudWork ? { mode: 'account', offer: true } : { mode: 'device', offer: true };
  }
  if (!localWork || remembered === 'yes') return { mode: 'account', offer: false };
  return cloudWork ? { mode: 'account', offer: false } : { mode: 'device', offer: false };
}

/** iOS home-screen apps cannot use a Google popup. Everyone else tries the popup first. */
export function googleSignInUsesRedirect(input: {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone: boolean;
}): boolean {
  const iosDevice = /iPad|iPhone|iPod/.test(input.userAgent) || (input.platform === 'MacIntel' && (input.maxTouchPoints ?? 0) > 1);
  return iosDevice && input.standalone;
}
