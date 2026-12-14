import {
  WALK_MIN_MOVE_M,
  gridBearing,
  offsetFromTrue,
  qualityFromAccuracy,
  type HeadingQuality,
} from './heading.ts';

export const WIZARD_STEPS = ['feed', 'point', 'walk', 'compass', 'summary'] as const;
export type WizardStepId = (typeof WIZARD_STEPS)[number];

export type CalPoint = {
  id: string;
  label: string;
  /** Design or chosen position. For a free stand this matches the GPS. */
  e: number;
  n: number;
  stoodE: number;
  stoodN: number;
  accuracy: number | null;
  at: number;
};

export type LocationCalibration = {
  version: 1;
  projectId: string;
  calibratedAt: number;
  pointA: CalPoint | null;
  pointB: CalPoint | null;
  straight: boolean;
  bearing: number | null;
  distance: number | null;
  compassAtSave: number | null;
  offset: number | null;
  offsetFrom: 'course' | 'twopoint' | null;
  offsetAt: number;
  quality: HeadingQuality;
  skipped: WizardStepId[];
};

export type WizardDraft = {
  step: number;
  skipped: WizardStepId[];
  pointA: CalPoint | null;
  pointB: CalPoint | null;
  straight: boolean;
  bearing: number | null;
  distance: number | null;
  compass: number | null;
  offset: number | null;
  quality: HeadingQuality;
};

export type KnownSpot = { id: string; label: string; e: number; n: number };

const KEY = 'ffh-location-cal-v1';

export function emptyDraft(): WizardDraft {
  return {
    step: 0,
    skipped: [],
    pointA: null,
    pointB: null,
    straight: false,
    bearing: null,
    distance: null,
    compass: null,
    offset: null,
    quality: 'poor',
  };
}

export function feedWarning(accuracy: number | null, kind: string): string | null {
  if (kind === 'off' || accuracy == null) {
    return 'No Trimble feed. Open Trimble Mobile Manager, connect the SPS985, and set Mobile Manager as the Android mock location app.';
  }
  if (accuracy > 0.3) {
    return `Accuracy is ±${accuracy < 10 ? accuracy.toFixed(2) : accuracy.toFixed(0)} m. A float worse than 0.3 m will not hold the pipes. Wait for a tighter fix, or continue and check it on the next step.`;
  }
  return null;
}

export function standOnKnown(spot: KnownSpot, gps: { e: number; n: number; accuracy: number | null } | null, at: number): { ok: true; point: CalPoint; gap: number } | { ok: false; error: string } {
  if (!gps || !Number.isFinite(gps.e) || !Number.isFinite(gps.n)) return { ok: false, error: 'No position yet. Stay on the point until the feed shows a fix.' };
  const gap = Math.hypot(gps.e - spot.e, gps.n - spot.n);
  return {
    ok: true,
    gap,
    point: {
      id: spot.id,
      label: spot.label,
      e: spot.e,
      n: spot.n,
      stoodE: gps.e,
      stoodN: gps.n,
      accuracy: gps.accuracy,
      at,
    },
  };
}

export function standHere(gps: { e: number; n: number; accuracy: number | null } | null, at: number): { ok: true; point: CalPoint } | { ok: false; error: string } {
  if (!gps || !Number.isFinite(gps.e) || !Number.isFinite(gps.n)) return { ok: false, error: 'No position yet. Wait for the Trimble feed.' };
  return {
    ok: true,
    point: {
      id: 'stood',
      label: 'Where I stood',
      e: gps.e,
      n: gps.n,
      stoodE: gps.e,
      stoodN: gps.n,
      accuracy: gps.accuracy,
      at,
    },
  };
}

export function headingFromWalk(
  start: CalPoint,
  end: CalPoint,
  straight: boolean,
): { ok: true; bearing: number; distance: number; quality: HeadingQuality } | { ok: false; error: string } {
  const stood = Math.hypot(end.stoodE - start.stoodE, end.stoodN - start.stoodN);
  const accuracy = Math.max(start.accuracy ?? 99, end.accuracy ?? 99);
  if (straight) {
    if (stood < WALK_MIN_MOVE_M) return { ok: false, error: 'Walk at least 5 m in a straight line, then confirm.' };
    return { ok: true, bearing: gridBearing(end.stoodE - start.stoodE, end.stoodN - start.stoodN), distance: stood, quality: qualityFromAccuracy(accuracy) };
  }
  const design = Math.hypot(end.e - start.e, end.n - start.n);
  if (design < 2) return { ok: false, error: 'Those two points are too close to set a direction.' };
  if (stood < 2) return { ok: false, error: 'Walk to that point before confirming.' };
  let quality = qualityFromAccuracy(accuracy);
  const gap = Math.hypot(end.stoodE - end.e, end.stoodN - end.n);
  if (gap > 8 && quality === 'good') quality = 'fair';
  if (gap > 15) quality = 'poor';
  return { ok: true, bearing: gridBearing(end.e - start.e, end.n - start.n), distance: design, quality };
}

export function compassCheck(bearing: number | null, compass: number | null): { ok: true; offset: number } | { ok: false; error: string } {
  if (bearing == null) return { ok: false, error: 'Set a direction on the previous step before saving a compass correction.' };
  const offset = offsetFromTrue(bearing, compass);
  if (offset == null) return { ok: false, error: 'No compass yet. Hold the phone level, allow motion access, or skip this step.' };
  return { ok: true, offset };
}

export function nearestKnown(spots: KnownSpot[], here: { e: number; n: number } | null, query: string, limit = 12): KnownSpot[] {
  const needle = query.trim().toLowerCase();
  const matched = needle ? spots.filter((spot) => `${spot.id} ${spot.label}`.toLowerCase().includes(needle)) : spots;
  const ranked = matched.slice().sort((a, b) => {
    if (!here) return a.label.localeCompare(b.label);
    const da = Math.hypot(a.e - here.e, a.n - here.n);
    const db = Math.hypot(b.e - here.e, b.n - here.n);
    return da - db || a.label.localeCompare(b.label);
  });
  return needle ? ranked.slice(0, 40) : ranked.slice(0, limit);
}

export function skipDraft(draft: WizardDraft): WizardDraft {
  const id = WIZARD_STEPS[draft.step] ?? 'summary';
  const skipped = draft.skipped.includes(id) ? draft.skipped : [...draft.skipped, id];
  return { ...draft, skipped, step: Math.min(WIZARD_STEPS.length - 1, draft.step + 1) };
}

export function redoDraft(draft: WizardDraft): WizardDraft {
  const id = WIZARD_STEPS[draft.step] ?? 'summary';
  const skipped = draft.skipped.filter((item) => item !== id);
  if (draft.step <= 0) return { ...emptyDraft(), skipped };
  if (draft.step === 1) return { ...draft, skipped, pointA: null };
  if (draft.step === 2) return { ...draft, skipped, pointB: null, straight: false, bearing: null, distance: null };
  if (draft.step === 3) return { ...draft, skipped, compass: null, offset: null };
  return { ...emptyDraft() };
}

export function withWalk(draft: WizardDraft, end: CalPoint, straight: boolean): { draft: WizardDraft; error: string | null } {
  if (!draft.pointA) return { draft, error: 'Stand on the first point before setting the direction.' };
  const result = headingFromWalk(draft.pointA, end, straight);
  if (!result.ok) return { draft, error: result.error };
  return {
    error: null,
    draft: {
      ...draft,
      pointB: end,
      straight,
      bearing: result.bearing,
      distance: result.distance,
      quality: result.quality,
      step: 3,
    },
  };
}

export function withCompass(draft: WizardDraft, compass: number | null): { draft: WizardDraft; error: string | null } {
  const result = compassCheck(draft.bearing, compass);
  if (!result.ok) return { draft, error: result.error };
  return { error: null, draft: { ...draft, compass, offset: result.offset, step: 4 } };
}

function capQuality(quality: HeadingQuality, cap: HeadingQuality): HeadingQuality {
  const rank = { good: 3, fair: 2, poor: 1, none: 0 };
  return rank[quality] <= rank[cap] ? quality : cap;
}

export function calibrationFromDraft(draft: WizardDraft, projectId: string, now: number, feedAccuracy: number | null): LocationCalibration {
  let quality = draft.bearing == null ? 'poor' : draft.quality;
  if (draft.skipped.includes('compass') || draft.offset == null) quality = capQuality(quality, 'fair');
  if (feedAccuracy == null || feedAccuracy > 0.5) quality = 'poor';
  return {
    version: 1,
    projectId,
    calibratedAt: now,
    pointA: draft.pointA,
    pointB: draft.pointB,
    straight: draft.straight,
    bearing: draft.bearing,
    distance: draft.distance,
    compassAtSave: draft.compass,
    offset: draft.offset,
    offsetFrom: draft.offset != null && draft.bearing != null ? 'twopoint' : null,
    offsetAt: draft.offset != null ? now : 0,
    quality,
    skipped: draft.skipped,
  };
}

export function summaryLines(cal: LocationCalibration): string[] {
  const lines: string[] = [];
  if (cal.pointA) lines.push(`First point: ${cal.pointA.label}`);
  if (cal.straight) lines.push('Direction: straight walk');
  else if (cal.pointB) lines.push(`Second point: ${cal.pointB.label}`);
  if (cal.bearing != null) lines.push(`True heading ${cal.bearing.toFixed(0)}°`);
  else lines.push('No direction saved.');
  if (cal.distance != null) lines.push(`Length ${cal.distance.toFixed(1)} m`);
  if (cal.offset != null) lines.push(`Compass correction ${cal.offset >= 0 ? '+' : ''}${cal.offset.toFixed(0)}°`);
  else if (cal.bearing != null) lines.push('Compass correction was not saved. The heading holds the walk until the compass is set.');
  if (cal.skipped.length) lines.push(`Skipped: ${cal.skipped.join(', ')}`);
  lines.push(`Quality: ${cal.quality}`);
  return lines;
}

export function applyCourseOffset(cal: LocationCalibration | null, projectId: string, offset: number, at: number): LocationCalibration {
  const base = cal ?? {
    version: 1 as const,
    projectId,
    calibratedAt: 0,
    pointA: null,
    pointB: null,
    straight: false,
    bearing: null,
    distance: null,
    compassAtSave: null,
    offset: null,
    offsetFrom: null,
    offsetAt: 0,
    quality: 'fair' as const,
    skipped: [],
  };
  return { ...base, projectId: base.projectId || projectId, offset, offsetFrom: 'course', offsetAt: at, quality: base.quality === 'poor' ? 'fair' : base.quality };
}

type Store = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void };

function browserStore(): Store | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function readCalibration(store: Store | null = browserStore()): LocationCalibration | null {
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocationCalibration>;
    if (parsed.version !== 1 || typeof parsed.projectId !== 'string') return null;
    return {
      version: 1,
      projectId: parsed.projectId,
      calibratedAt: finite(parsed.calibratedAt),
      pointA: asPoint(parsed.pointA),
      pointB: asPoint(parsed.pointB),
      straight: parsed.straight === true,
      bearing: finiteOrNull(parsed.bearing),
      distance: finiteOrNull(parsed.distance),
      compassAtSave: finiteOrNull(parsed.compassAtSave),
      offset: finiteOrNull(parsed.offset),
      offsetFrom: parsed.offsetFrom === 'course' || parsed.offsetFrom === 'twopoint' ? parsed.offsetFrom : null,
      offsetAt: finite(parsed.offsetAt),
      quality: parsed.quality === 'good' || parsed.quality === 'fair' || parsed.quality === 'poor' ? parsed.quality : 'poor',
      skipped: Array.isArray(parsed.skipped) ? parsed.skipped.filter((item): item is WizardStepId => WIZARD_STEPS.includes(item as WizardStepId)) : [],
    };
  } catch {
    return null;
  }
}

export function writeCalibration(cal: LocationCalibration, store: Store | null = browserStore()): void {
  if (!store) return;
  try {
    store.setItem(KEY, JSON.stringify(cal));
  } catch {
    return;
  }
}

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asPoint(value: unknown): CalPoint | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<CalPoint>;
  if (typeof row.id !== 'string' || typeof row.e !== 'number' || typeof row.n !== 'number') return null;
  if (!Number.isFinite(row.e) || !Number.isFinite(row.n)) return null;
  return {
    id: row.id,
    label: typeof row.label === 'string' ? row.label : row.id,
    e: row.e,
    n: row.n,
    stoodE: typeof row.stoodE === 'number' && Number.isFinite(row.stoodE) ? row.stoodE : row.e,
    stoodN: typeof row.stoodN === 'number' && Number.isFinite(row.stoodN) ? row.stoodN : row.n,
    accuracy: finiteOrNull(row.accuracy),
    at: finite(row.at),
  };
}
