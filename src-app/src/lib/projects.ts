import {
  applySavedPlace,
  dropSavedPlace,
  parsePlaceSearch,
  searchUrl,
  WEATHER_PLACE_KEY,
  WEATHER_STORAGE_KEY,
  writeSavedPlace,
  type PlaceHit,
  type SavedPlace,
} from './weather.ts';

/**
 * A project is one site Alex is running. Logs stay attached to it.
 * The two seeds match the sites in use when projects were added:
 * Civcorp · Yatala (today's header) and Civcorp Greenbank Commercial Precinct.
 * Teviot Rd's coordinates are the centre of lot 9006 on SP351253, the vacant block
 * east of Teviot Road and north of Anderson Drive, so the forecast is not the other Greenbank in New South Wales.
 */
export type Project = {
  id: string;
  name: string;
  client: string;
  place: string;
  number: string;
  /** Optional address for log drafts. Blank means the mail app asks. The app never sends mail. */
  reportTo: string;
  archived: boolean;
  latitude: number | null;
  longitude: number | null;
  /** Names that pre-fill a new daily log. */
  roster?: RosterName[];
  /** Names removed from the roster so a previous day does not bring them back. */
  rosterExcluded?: string[];
};

export type RosterName = {
  id: string;
  name: string;
  kind: 'crew' | 'plant';
};

export const DEFAULT_PROJECT_ID = 'civcorp-yatala';
export const GREENBANK_PROJECT_ID = 'civcorp-greenbank';
export const CURRENT_PROJECT_KEY = 'ffh-current-project';
export const PROJECT_EVENT = 'ffh-project';
const MANUAL_PLACE_KEY = 'ffh-weather-manual';
const APPLIED_PLACE_KEY = 'ffh-weather-applied';

export type WeatherPin = {
  saved: string | null;
  manual: string | null;
  applied: string | null;
  forecast: string | null;
};

function parsePinPlace(raw: string | null): SavedPlace | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const row = parsed as Partial<SavedPlace>;
    if (typeof row.name !== 'string' || typeof row.latitude !== 'number' || typeof row.longitude !== 'number') return null;
    if (row.source !== 'gps' && row.source !== 'search') return null;
    return { name: row.name, latitude: row.latitude, longitude: row.longitude, source: row.source };
  } catch {
    return null;
  }
}

function samePlace(left: SavedPlace | null, right: SavedPlace | null): boolean {
  if (!left || !right) return false;
  return left.name === right.name && sameSpot(left, right);
}

/**
 * A project with a site takes the forecast. A project with no site gives it back.
 * The place a project applied is not treated as the phone's own chosen place.
 */
export function planWeatherPin(state: WeatherPin, site: SavedPlace | null): WeatherPin & { changed: boolean } {
  if (site) {
    const saved = parsePinPlace(state.saved);
    const applied = parsePinPlace(state.applied);
    const manual = state.manual === null && saved && !samePlace(saved, applied) && !sameSpot(saved, site) ? state.saved : state.manual;
    const nextApplied = JSON.stringify(site);
    const already = samePlace(saved, site);
    if (already && state.applied === nextApplied && manual === state.manual) {
      return { ...state, changed: false };
    }
    return {
      saved: nextApplied,
      manual,
      applied: nextApplied,
      forecast: already ? state.forecast : null,
      changed: true,
    };
  }
  if (state.manual !== null) {
    return { saved: state.manual, manual: null, applied: null, forecast: null, changed: true };
  }
  const saved = parsePinPlace(state.saved);
  const applied = parsePinPlace(state.applied);
  if (samePlace(saved, applied)) {
    return { saved: null, manual: null, applied: null, forecast: null, changed: state.saved !== null || state.applied !== null || state.forecast !== null };
  }
  return { ...state, changed: false };
}

export function seedProjects(): Project[] {
  return [
    {
      id: DEFAULT_PROJECT_ID,
      name: 'Yatala',
      client: 'Civcorp',
      place: '',
      number: '',
      reportTo: '',
      archived: false,
      latitude: null,
      longitude: null,
    },
    {
      id: GREENBANK_PROJECT_ID,
      name: 'Teviot Rd',
      client: 'Civcorp',
      place: '142 Teviot Rd, Greenbank',
      number: '',
      reportTo: '',
      archived: false,
      latitude: -27.733068,
      longitude: 152.986189,
    },
  ];
}

export function projectLabel(project: Pick<Project, 'client' | 'name'>): string {
  const client = project.client.trim();
  const name = project.name.trim() || 'Project';
  if (client && name) return `${client} · ${name}`;
  return client || name;
}

export function projectSite(project: Project): SavedPlace | null {
  if (project.latitude == null || project.longitude == null) return null;
  const name = project.place.trim() || projectLabel(project);
  return { name, latitude: project.latitude, longitude: project.longitude, source: 'search' };
}

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? trimmed.slice(0, max).trim() : trimmed;
}

function asCoord(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return null;
  return value;
}

function asProject(value: unknown): Project | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string') return null;
  const id = row.id.trim();
  if (!id || id.length > 80 || id.includes('/')) return null;
  const latitude = asCoord(row.latitude, -90, 90);
  const longitude = asCoord(row.longitude, -180, 180);
  const paired = latitude != null && longitude != null;
  let name = clip(typeof row.name === 'string' && row.name.trim() ? row.name : 'Project', 80);
  if (id === GREENBANK_PROJECT_ID && name === 'Greenbank Commercial Precinct') name = 'Teviot Rd';
  return {
    id,
    name,
    client: clip(typeof row.client === 'string' ? row.client : '', 80),
    place: clip(typeof row.place === 'string' ? row.place : '', 180),
    number: clip(typeof row.number === 'string' ? row.number : '', 40),
    reportTo: clip(typeof row.reportTo === 'string' ? row.reportTo : '', 120),
    archived: row.archived === true,
    latitude: paired ? latitude : null,
    longitude: paired ? longitude : null,
    ...rosterFields(asRoster(row.roster), asExcluded(row.rosterExcluded)),
  };
}

function rosterFields(roster: RosterName[], rosterExcluded: string[]): Pick<Project, 'roster' | 'rosterExcluded'> {
  return {
    ...(roster.length > 0 ? { roster } : {}),
    ...(rosterExcluded.length > 0 ? { rosterExcluded } : {}),
  };
}

function asRoster(value: unknown): RosterName[] {
  if (!Array.isArray(value)) return [];
  const rows: RosterName[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Partial<RosterName>;
    if (typeof row.id !== 'string' || !row.id || typeof row.name !== 'string' || !row.name.trim()) continue;
    if (row.kind !== 'crew' && row.kind !== 'plant') continue;
    rows.push({ id: row.id, name: row.name.trim(), kind: row.kind });
  }
  return rows;
}

function asExcluded(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.includes(':'));
}

/** Missing list means a phone from before projects. An explicit list is kept. */
export function normaliseProjectList(value: unknown): Project[] {
  if (!Array.isArray(value)) return seedProjects();
  const projects: Project[] = [];
  const seen = new Set<string>();
  for (const row of value) {
    const project = asProject(row);
    if (!project || seen.has(project.id)) continue;
    seen.add(project.id);
    projects.push(project);
  }
  if (projects.length === 0) return [seedProjects()[0]];
  return projects;
}

export function withProjectsForLogs(projects: Project[], projectIds: Iterable<string>): Project[] {
  const seen = new Set(projects.map((project) => project.id));
  const extra: Project[] = [];
  for (const raw of projectIds) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const seed = seedProjects().find((project) => project.id === id);
    extra.push(
      seed ?? {
        id,
        name: 'Recovered project',
        client: '',
        place: '',
        number: '',
        reportTo: '',
        archived: false,
        latitude: null,
        longitude: null,
      },
    );
  }
  return extra.length > 0 ? [...projects, ...extra] : projects;
}

export function currentProjectId(value: unknown, projects: Project[]): string {
  if (typeof value === 'string' && projects.some((project) => project.id === value)) return value;
  return (
    projects.find((project) => project.id === GREENBANK_PROJECT_ID)?.id ??
    projects.find((project) => project.id === DEFAULT_PROJECT_ID)?.id ??
    projects.find((project) => !project.archived)?.id ??
    projects[0].id
  );
}

export function resolveCurrentProject(projects: Project[], deviceId: string | null, stateId: string): Project {
  for (const id of [deviceId, stateId, GREENBANK_PROJECT_ID, DEFAULT_PROJECT_ID]) {
    if (!id) continue;
    const found = projects.find((project) => project.id === id);
    if (found) return found;
  }
  return projects.find((project) => !project.archived) ?? projects[0] ?? seedProjects()[0];
}

/** Seed text only. A geocoded coordinate is not a new project. */
export function projectsAreWork(projects: Project[]): boolean {
  const seeds = seedProjects();
  if (projects.length !== seeds.length) return true;
  return projects.some((project) => {
    const seed = seeds.find((item) => item.id === project.id);
    if (!seed) return true;
    return (
      project.name !== seed.name ||
      project.client !== seed.client ||
      project.place !== seed.place ||
      project.number !== seed.number ||
      project.reportTo !== seed.reportTo ||
      project.archived !== seed.archived
    );
  });
}

function mergeRoster(cloud: RosterName[], local: RosterName[]): RosterName[] {
  const byId = new Map<string, RosterName>();
  for (const row of cloud) byId.set(row.id, row);
  for (const row of local) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

function preferLine(local: string, cloud: string): string {
  const left = local.trim();
  return left || cloud.trim();
}

export function mergeProjectLists(local: Project[], cloud: Project[]): Project[] {
  const byId = new Map<string, Project>();
  for (const project of cloud) byId.set(project.id, { ...project });
  for (const project of local) {
    const existing = byId.get(project.id);
    if (!existing) {
      byId.set(project.id, { ...project });
      continue;
    }
    byId.set(project.id, {
      id: project.id,
      name: preferLine(project.name, existing.name),
      client: preferLine(project.client, existing.client),
      place: preferLine(project.place, existing.place),
      number: preferLine(project.number, existing.number),
      reportTo: preferLine(project.reportTo, existing.reportTo),
      archived: project.archived || existing.archived,
      latitude: project.latitude ?? existing.latitude,
      longitude: project.longitude ?? existing.longitude,
      ...rosterFields(
        mergeRoster(existing.roster ?? [], project.roster ?? []),
        [...new Set([...(existing.rosterExcluded ?? []), ...(project.rosterExcluded ?? [])])],
      ),
    });
  }
  const merged = [...byId.values()];
  return merged.length > 0 ? merged : seedProjects();
}

/** A real project wins over the migrated default. Otherwise this phone's id wins. */
export function preferProjectId(local: string, cloud: string): string {
  const left = local.trim();
  const right = cloud.trim();
  if (!left) return right || DEFAULT_PROJECT_ID;
  if (!right) return left;
  if (left === DEFAULT_PROJECT_ID && right !== DEFAULT_PROJECT_ID) return right;
  if (right === DEFAULT_PROJECT_ID && left !== DEFAULT_PROJECT_ID) return left;
  return left;
}

/**
 * Older copies of the app drop an unknown project list when they save.
 * The mirror keeps the list. Union it back. Never remove a project that is already there.
 * A blank log-email address is filled from the mirror. An address already on the phone stays.
 */
export function healStoredState(raw: unknown, mirroredProjects: unknown[]): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const incoming = raw as Record<string, unknown>;
  const mirrored = mirroredProjects.filter((item) => item && typeof item === 'object');
  if (!Array.isArray(incoming.projects)) {
    return mirrored.length > 0 ? { ...incoming, projects: mirrored } : raw;
  }
  const current = incoming.projects;
  const ids = new Set(
    current
      .map((item) => (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string' ? (item as { id: string }).id : ''))
      .filter(Boolean),
  );
  const mirrorById = new Map<string, unknown>();
  for (const item of mirrored) {
    const id = projectIdOf(item);
    if (id) mirrorById.set(id, item);
  }
  let filledReport = false;
  const patched = current.map((item) => {
    const id = projectIdOf(item);
    const mirror = id ? mirrorById.get(id) : undefined;
    if (!mirror || reportToOf(item) || !reportToOf(mirror)) return item;
    filledReport = true;
    return { ...(item as Record<string, unknown>), reportTo: reportToOf(mirror) };
  });
  const removed = removedProjectIds(incoming);
  const extra = mirrored.filter((item) => {
    const id = projectIdOf(item);
    return id.length > 0 && !ids.has(id) && !removed.has(id);
  });
  const withoutRemoved = (extra.length > 0 ? [...patched, ...extra] : patched).filter((item) => !removed.has(projectIdOf(item)));
  if (extra.length === 0 && !filledReport && withoutRemoved.length === current.length) return raw;
  return { ...incoming, projects: withoutRemoved };
}

function removedProjectIds(raw: Record<string, unknown>): Set<string> {
  const value = raw.removedProjects;
  const ids = new Set<string>();
  if (!Array.isArray(value)) return ids;
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const id = (item as { id?: unknown }).id;
    if (typeof id === 'string' && id.trim()) ids.add(id.trim());
  }
  return ids;
}

function projectIdOf(item: unknown): string {
  if (!item || typeof item !== 'object') return '';
  const id = (item as { id?: unknown }).id;
  return typeof id === 'string' ? id : '';
}

function reportToOf(item: unknown): string {
  if (!item || typeof item !== 'object') return '';
  const value = (item as { reportTo?: unknown }).reportTo;
  return typeof value === 'string' ? value.trim() : '';
}

const STATE_NAMES = [
  'new south wales',
  'victoria',
  'queensland',
  'south australia',
  'western australia',
  'tasmania',
  'northern territory',
  'australian capital territory',
];

/** Queensland wins when the words do not name another state. Greenbank also exists in New South Wales. */
export function pickPlace(hits: PlaceHit[], query: string): PlaceHit | null {
  if (hits.length === 0) return null;
  const words = query.toLowerCase();
  const named = STATE_NAMES.find((state) => words.includes(state));
  if (named) return hits.find((hit) => hit.label.toLowerCase().includes(named)) ?? hits[0];
  return hits.find((hit) => hit.label.toLowerCase().includes('queensland')) ?? hits[0];
}

export function searchPhrases(query: string): string[] {
  const cleaned = query.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2) return [];
  const parts = cleaned
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);
  const phrases = [cleaned];
  if (parts.length > 1) {
    phrases.push(parts[parts.length - 1] ?? '');
    const street = (parts[0] ?? '').replace(/^\d+[a-zA-Z]?\s+/, '').trim();
    if (street.length >= 2) phrases.push(`${street} ${parts[parts.length - 1] ?? ''}`.trim());
  }
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const phrase of phrases) {
    const key = phrase.toLowerCase();
    if (!phrase || seen.has(key)) continue;
    seen.add(key);
    unique.push(phrase);
  }
  return unique;
}

export async function geocodeSite(query: string): Promise<PlaceHit | null> {
  if (typeof fetch !== 'function') return null;
  for (const phrase of searchPhrases(query)) {
    try {
      const response = await fetch(searchUrl(phrase), { cache: 'no-store' });
      if (!response.ok) continue;
      const hit = pickPlace(parsePlaceSearch(await response.json()), phrase);
      if (hit) return hit;
    } catch {
      return null;
    }
  }
  return null;
}

function sameSpot(place: SavedPlace, site: SavedPlace): boolean {
  return Math.abs(place.latitude - site.latitude) < 0.0001 && Math.abs(place.longitude - site.longitude) < 0.0001;
}

function writePinKey(key: string, value: string | null): void {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
}

/** True when this saved place was put there by a project site, not by a search or GPS. */
export function savedPlaceIsProjectSite(place: SavedPlace | null): boolean {
  if (!place || typeof localStorage === 'undefined') return false;
  return samePlace(place, parsePinPlace(localStorage.getItem(APPLIED_PLACE_KEY)));
}

/**
 * Point the forecast at the project's site. A project with no site puts back
 * the place this phone was using before a project site took over.
 */
export function pinProjectWeather(site: SavedPlace | null): void {
  if (typeof localStorage === 'undefined') return;
  const before: WeatherPin = {
    saved: localStorage.getItem(WEATHER_PLACE_KEY),
    manual: localStorage.getItem(MANUAL_PLACE_KEY),
    applied: localStorage.getItem(APPLIED_PLACE_KEY),
    forecast: localStorage.getItem(WEATHER_STORAGE_KEY),
  };
  const next = planWeatherPin(before, site);
  if (!next.changed) return;
  writePinKey(MANUAL_PLACE_KEY, next.manual);
  writePinKey(APPLIED_PLACE_KEY, next.applied);
  writePinKey(WEATHER_STORAGE_KEY, next.forecast);
  if (next.saved === before.saved) return;
  const write = (key: string, value: string) => localStorage.setItem(key, value);
  const place = parsePinPlace(next.saved);
  if (!place) {
    dropSavedPlace((key) => localStorage.removeItem(key));
    return;
  }
  if (site) writeSavedPlace(write, place);
  else applySavedPlace(write, place);
}

export function readDeviceProjectId(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const value = localStorage.getItem(CURRENT_PROJECT_KEY);
    return value && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

export function writeDeviceProjectId(id: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (localStorage.getItem(CURRENT_PROJECT_KEY) === id) return;
    localStorage.setItem(CURRENT_PROJECT_KEY, id);
  } catch {
    return;
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROJECT_EVENT));
}

export function projectFileSlug(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
}
