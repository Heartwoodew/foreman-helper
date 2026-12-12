import {
  ZERO_OFFSET,
  alignmentFromOffset,
  clampOffset,
  defaultAlignment,
  offsetFromAlignment,
  offsetIsMoved,
  type Alignment,
  type OverlayOffset,
} from './align.ts';
import { GREENBANK_PROJECT_ID } from './projects.ts';
import type { Bounds } from './survey.ts';

export const OVERLAY_GROUPS = [
  { id: 'stormwater', label: 'Stormwater' },
  { id: 'sewer', label: 'Sewer' },
  { id: 'water', label: 'Water main' },
  { id: 'esc', label: 'ESC' },
  { id: 'catchments', label: 'Catchments' },
  { id: 'earthworks', label: 'Earthworks' },
  { id: 'site', label: 'Site' },
  { id: 'diary', label: 'Diary' },
  { id: 'levels', label: 'Height pins' },
  { id: 'imports', label: 'Imported' },
  { id: 'photos', label: 'Photo locations' },
] as const;

export type BackdropId = 'topdown' | 'cutfill' | 'satellite' | 'none';

export const PLAN_SHEETS = [
  { id: 'stormwater-layout', label: 'Stormwater plan', href: './plans/stormwater-layout.jpg', rectified: './maps/plans-rectified/stormwater-layout.webp', map: true, badge: '' },
  { id: 'esc-plan', label: 'ESC plan', href: './plans/esc-plan.jpg', rectified: './maps/plans-rectified/esc-plan.webp', map: true, badge: '' },
  { id: 'sewer-plan', label: 'Sewer plan', href: './plans/sewer-plan.jpg', rectified: './maps/plans-rectified/sewer-plan.webp', map: true, badge: '±3–5 m' },
  { id: 'water-plan', label: 'Water plan', href: './plans/water-plan.jpg', rectified: './maps/plans-rectified/water-plan.webp', map: true, badge: '±3–5 m' },
  { id: 'catchment-major', label: 'Catchment major', href: './plans/catchment-major.jpg', rectified: './maps/plans-rectified/catchment-major.webp', map: true, badge: '' },
  { id: 'catchment-minor', label: 'Catchment minor', href: './plans/catchment-minor.jpg', rectified: './maps/plans-rectified/catchment-minor.webp', map: true, badge: '' },
  { id: 'earthworks-plan', label: 'Earthworks plan', href: './plans/earthworks-plan.jpg', rectified: './maps/plans-rectified/earthworks-plan.webp', map: true, badge: '' },
  { id: 'flow-spreader', label: 'Flow spreader', href: './plans/flow-spreader.jpg', rectified: '', map: false, badge: 'Detail' },
] as const;

export const MAP_SHEETS = PLAN_SHEETS.filter((sheet) => sheet.map);

export const DRAWINGS = [
  { id: 'earthworks-plan', number: 'OPW-C-201', title: 'Earthworks plan', revision: 'C1', updated: '8 Dec 2026' },
  { id: 'stormwater-layout', number: '', title: 'Stormwater plan', revision: '', updated: '' },
  { id: 'esc-plan', number: '', title: 'ESC plan', revision: '', updated: '' },
  { id: 'sewer-plan', number: '', title: 'Sewer plan', revision: '', updated: '' },
  { id: 'water-plan', number: '', title: 'Water main plan', revision: '', updated: '' },
  { id: 'catchment-major', number: '', title: 'Catchment plan, major', revision: '', updated: '' },
  { id: 'catchment-minor', number: '', title: 'Catchment plan, minor', revision: '', updated: '' },
  { id: 'flow-spreader', number: '', title: 'Flow spreader', revision: '', updated: '' },
] as const;

export type MapPrefs = {
  groups: Record<string, boolean>;
  lines: Record<string, boolean>;
  sheets: Record<string, boolean>;
  opacity: number;
  satellite: boolean;
  /** North-up render under the pipes. The plan drawings are a separate toggle. */
  renderBase: boolean;
  /** Blender top-down, cut/fill, Esri imagery, or the plain ground. */
  backdrop: BackdropId;
  showPlan: boolean;
  /** Arcos design layers. Missing keys stay off. */
  arcos: Record<string, boolean>;
  /** Overlay shift for each project, in metres from the cadastral fit. */
  offsets: Record<string, OverlayOffset>;
};

/** Bumped so nudges made against the old similarity fit are dropped. */
const KEY = 'ffh-map-overlays-6';

export function defaultPrefs(): MapPrefs {
  return {
    groups: Object.fromEntries(OVERLAY_GROUPS.map((item) => [item.id, item.id !== 'earthworks'])),
    lines: {},
    sheets: {},
    opacity: 0.5,
    satellite: false,
    renderBase: true,
    backdrop: 'topdown',
    showPlan: false,
    arcos: {},
    offsets: {},
  };
}

type StoredPrefs = Partial<MapPrefs> & { alignment?: Alignment | null };

function asBackdrop(value: unknown, satellite: boolean, renderBase: boolean): BackdropId {
  if (value === 'topdown' || value === 'cutfill' || value === 'satellite' || value === 'none') return value;
  if (satellite) return 'satellite';
  if (renderBase) return 'topdown';
  return 'none';
}

function asOffset(value: unknown): OverlayOffset | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<OverlayOffset>;
  const offset = clampOffset({
    east: typeof row.east === 'number' ? row.east : 0,
    north: typeof row.north === 'number' ? row.north : 0,
    rotation: typeof row.rotation === 'number' ? row.rotation : 0,
    scale: typeof row.scale === 'number' ? row.scale : 1,
  });
  return offsetIsMoved(offset) ? offset : null;
}

function offsetsFromStored(parsed: StoredPrefs): Record<string, OverlayOffset> {
  const offsets: Record<string, OverlayOffset> = {};
  if (parsed.offsets && typeof parsed.offsets === 'object') {
    for (const [id, value] of Object.entries(parsed.offsets)) {
      const offset = asOffset(value);
      if (offset) offsets[id] = offset;
    }
  }
  if (!offsets[GREENBANK_PROJECT_ID] && parsed.alignment && typeof parsed.alignment.latitude === 'number') {
    const base = defaultAlignment({ minE: 0, minN: 0, maxE: 1, maxN: 1 });
    const migrated = offsetFromAlignment(base, parsed.alignment);
    if (offsetIsMoved(migrated)) offsets[GREENBANK_PROJECT_ID] = migrated;
  }
  return offsets;
}

export function parsePrefs(raw: string | null): MapPrefs {
  const base = defaultPrefs();
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as StoredPrefs;
    return {
      groups: { ...base.groups, ...(parsed.groups ?? {}) },
      lines: { ...base.lines, ...(parsed.lines ?? {}) },
      sheets: { ...base.sheets, ...(parsed.sheets ?? {}) },
      opacity: typeof parsed.opacity === 'number' ? Math.min(1, Math.max(0, parsed.opacity)) : base.opacity,
      satellite: parsed.satellite === true,
      renderBase: parsed.renderBase !== false,
      backdrop: asBackdrop(parsed.backdrop, parsed.satellite === true, parsed.renderBase !== false),
      showPlan: parsed.showPlan === true,
      arcos: { ...base.arcos, ...(parsed.arcos ?? {}) },
      offsets: offsetsFromStored(parsed),
    };
  } catch {
    return base;
  }
}

export function loadPrefs(): MapPrefs {
  try {
    return parsePrefs(localStorage.getItem(KEY));
  } catch {
    return defaultPrefs();
  }
}

export function savePrefs(prefs: MapPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    return;
  }
}

export function projectOffset(prefs: MapPrefs, projectId: string): OverlayOffset {
  return prefs.offsets[projectId] ?? ZERO_OFFSET;
}

export function withProjectOffset(prefs: MapPrefs, projectId: string, offset: OverlayOffset): MapPrefs {
  const next = { ...prefs.offsets };
  const clean = clampOffset(offset);
  if (offsetIsMoved(clean)) next[projectId] = clean;
  else delete next[projectId];
  return { ...prefs, offsets: next };
}

export function resolvedAlignment(prefs: MapPrefs, projectId: string, bounds: Bounds): Alignment {
  return alignmentFromOffset(defaultAlignment(bounds), projectOffset(prefs, projectId));
}
