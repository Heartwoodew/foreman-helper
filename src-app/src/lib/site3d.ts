/**
 * Teviot Road native 3D site map.
 * Coordinates come from public/models/site_3d_manifest.json.
 * North (+N) is -Z, east (+E) is +X, AHD RL is +Y. The round trip is exact.
 */

export const FLY_MS = 1050;
export const MARKER_FALLBACK_RL = 70;

export type Vec3 = { x: number; y: number; z: number };

export type SiteOrigin = { mgaE: number; mgaN: number; zBase: number };

export type PadRecord = {
  node: string;
  name: string;
  ffl_m: number;
  bel_m: number;
  area_m2: number;
  centre: { threejs_at_ffl: [number, number, number] };
  polygon_threejs_at_ffl?: [number, number, number][];
  cut_fill_to_BEL_vs_2023_lidar: { fill_m3: number; cut_m3: number; mean_diff_m: number };
};

export type CameraPreset = {
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  node?: string;
  hint?: string;
};

export type SiteManifest = {
  coordinate_transform: {
    origin_mga2020: [number, number];
    z_base_ahd: number;
  };
  camera_presets: Record<string, CameraPreset>;
  pads: PadRecord[];
};

export type SiteLayers = {
  pads: boolean;
  pipes: boolean;
  pits: boolean;
  strings: boolean;
  boundary: boolean;
  xray: boolean;
  labels: boolean;
};

export const DEFAULT_LAYERS: SiteLayers = {
  pads: true,
  pipes: true,
  pits: true,
  strings: true,
  boundary: true,
  xray: false,
  labels: true,
};

export const CAMERA_PRESET_ORDER = [
  'Overview',
  'Supermarket (Coles)',
  'T05–T15 Tenancies',
  'Fast Food',
  'Car Wash',
  'Stormwater Network',
  'Top-Down',
] as const;

export type PresetKey = (typeof CAMERA_PRESET_ORDER)[number];

export type PadPick = {
  kind: 'pad';
  node: string;
  name: string;
  ffl: number;
  bel: number;
  area: number;
  cut: number;
  fill: number;
};

export type PitPick = {
  kind: 'pit';
  id: string;
  line: string;
  type: string;
  size: string;
  mgaE: number;
  mgaN: number;
  flagged: boolean;
  flag: string;
};

export type SitePick = PadPick | PitPick;

export type SiteMarker = {
  mgaE: number;
  mgaN: number;
  rl: number | null;
  label: string;
};

const Y_UP: Vec3 = { x: 0, y: 1, z: 0 };
const NORTH_UP: Vec3 = { x: 0, y: 0, z: -1 };

export function siteAssetUrls(base: string): { manifest: string; model: string } {
  const root = base.endsWith('/') ? base : `${base}/`;
  return {
    manifest: `${root}models/site_3d_manifest.json`,
    model: `${root}models/teviot_site_3d.glb`,
  };
}

export function parseManifest(value: unknown): SiteManifest {
  if (!value || typeof value !== 'object') throw new Error('Site register is not a JSON object.');
  const row = value as Partial<SiteManifest>;
  const origin = row.coordinate_transform?.origin_mga2020;
  const zBase = row.coordinate_transform?.z_base_ahd;
  if (!origin || origin.length !== 2 || typeof zBase !== 'number' || !row.camera_presets || !Array.isArray(row.pads)) {
    throw new Error('Site register is missing the coordinate transform.');
  }
  return row as SiteManifest;
}

export function originFromManifest(manifest: SiteManifest): SiteOrigin {
  const [mgaE, mgaN] = manifest.coordinate_transform.origin_mga2020;
  return { mgaE, mgaN, zBase: manifest.coordinate_transform.z_base_ahd };
}

/** MGA2020 E, N and AHD RL to the glTF scene. Matches the manifest to 0.000 m. */
export function mgaToThree(easting: number, northing: number, rl: number, origin: SiteOrigin): Vec3 {
  return {
    x: easting - origin.mgaE,
    y: rl - origin.zBase,
    z: origin.mgaN - northing,
  };
}

export function threeToMga(point: Vec3, origin: SiteOrigin): { E: number; N: number; RL: number } {
  return {
    E: point.x + origin.mgaE,
    N: origin.mgaN - point.z,
    RL: point.y + origin.zBase,
  };
}

export function easeInOutQuint(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 16 * x * x * x * x * x : 1 - (-2 * x + 2) ** 5 / 2;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

export function vecFrom(tuple: [number, number, number]): Vec3 {
  return { x: tuple[0], y: tuple[1], z: tuple[2] };
}

export function presetUp(key: string): Vec3 {
  return key === 'Top-Down' ? NORTH_UP : Y_UP;
}

export function presetShortLabel(key: string): string {
  if (key === 'Supermarket (Coles)') return 'Supermarket';
  if (key === 'T05–T15 Tenancies') return 'T05–T15';
  if (key === 'Stormwater Network') return 'Stormwater';
  return key;
}

export function padShortName(name: string): string {
  if (name.startsWith('Supermarket')) return 'Supermarket';
  if (name.startsWith('T05')) return 'T05–T15';
  if (name.startsWith('Fast Food')) return 'Fast Food';
  if (name.startsWith('Car Wash')) return 'Car Wash';
  return name;
}

export function presetForNode(manifest: SiteManifest, node: string): { key: string; preset: CameraPreset } | null {
  for (const key of CAMERA_PRESET_ORDER) {
    const preset = manifest.camera_presets[key];
    if (preset?.node === node) return { key, preset };
  }
  return null;
}

/** A finger-up that did not drag. */
export function isTap(dx: number, dy: number, elapsedMs: number): boolean {
  return Math.hypot(dx, dy) <= 8 && elapsedMs >= 0 && elapsedMs < 500;
}

/** The coloured pad on the terrain is the footprint. A tap inside that outline selects the pad. */
export function padAtPoint(manifest: SiteManifest, x: number, z: number): PadRecord | null {
  for (const pad of manifest.pads) {
    const polygon = pad.polygon_threejs_at_ffl;
    if (polygon && pointInRing(x, z, polygon)) return pad;
  }
  return null;
}

function pointInRing(x: number, z: number, polygon: [number, number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i]?.[0] ?? 0;
    const zi = polygon[i]?.[2] ?? 0;
    const xj = polygon[j]?.[0] ?? 0;
    const zj = polygon[j]?.[2] ?? 0;
    const crosses = zi > z !== zj > z;
    if (crosses && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) inside = !inside;
  }
  return inside;
}

export function markerOnSite(point: Vec3): boolean {
  return Math.hypot(point.x, point.z) < 2500 && point.y > -80 && point.y < 400;
}

export function formatLevel(value: number): string {
  return `${value.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
}

export function formatArea(value: number): string {
  return `${Math.round(value).toLocaleString('en-AU')} m²`;
}

export function formatVolume(value: number): string {
  return `${Math.round(value).toLocaleString('en-AU')} m³`;
}

export function formatGrid(value: number): string {
  return value.toLocaleString('en-AU', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}
