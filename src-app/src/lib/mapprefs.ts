import { defaultAlignment, type Alignment } from './align.ts';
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
  { id: 'photos', label: 'Photo locations' },
] as const;

export const PLAN_SHEETS = [
  { id: 'stormwater-layout', label: 'Stormwater plan', href: './plans/stormwater-layout.jpg' },
  { id: 'esc-plan', label: 'ESC plan', href: './plans/esc-plan.jpg' },
  { id: 'sewer-plan', label: 'Sewer plan', href: './plans/sewer-plan.jpg' },
  { id: 'water-plan', label: 'Water plan', href: './plans/water-plan.jpg' },
  { id: 'catchment-major', label: 'Catchment major', href: './plans/catchment-major.jpg' },
  { id: 'catchment-minor', label: 'Catchment minor', href: './plans/catchment-minor.jpg' },
  { id: 'flow-spreader', label: 'Flow spreader', href: './plans/flow-spreader.jpg' },
  { id: 'earthworks-plan', label: 'Earthworks plan', href: './plans/earthworks-plan.jpg' },
] as const;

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
  showPlan: boolean;
  /** Arcos design layers. Missing keys stay off. */
  arcos: Record<string, boolean>;
  alignment: Alignment | null;
};

/** Bumped so a saved corner nudge is left behind and the cadastral similarity is used. */
const KEY = 'ffh-map-overlays-5';

export function defaultPrefs(): MapPrefs {
  return {
    groups: Object.fromEntries(OVERLAY_GROUPS.map((item) => [item.id, item.id !== 'earthworks'])),
    lines: {},
    sheets: {},
    opacity: 0.45,
    satellite: false,
    renderBase: true,
    showPlan: false,
    arcos: {},
    alignment: null,
  };
}

export function loadPrefs(): MapPrefs {
  const base = defaultPrefs();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<MapPrefs>;
    return {
      groups: { ...base.groups, ...(parsed.groups ?? {}) },
      lines: { ...base.lines, ...(parsed.lines ?? {}) },
      sheets: { ...base.sheets, ...(parsed.sheets ?? {}) },
      opacity: typeof parsed.opacity === 'number' ? Math.min(1, Math.max(0, parsed.opacity)) : base.opacity,
      satellite: parsed.satellite === true,
      renderBase: parsed.renderBase !== false,
      showPlan: parsed.showPlan === true,
      arcos: { ...base.arcos, ...(parsed.arcos ?? {}) },
      alignment: parsed.alignment && typeof parsed.alignment.latitude === 'number' ? parsed.alignment : null,
    };
  } catch {
    return base;
  }
}

export function savePrefs(prefs: MapPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    return;
  }
}

export function resolvedAlignment(prefs: MapPrefs, bounds: Bounds): Alignment {
  return prefs.alignment ?? defaultAlignment(bounds);
}
