import { controlStrings } from './arcos.ts';
import { localToMga, wgsToMga } from './mga.ts';
import { activeCalibration, siteRl, wgsToSite, type SiteCalibration } from './sitecal.ts';

export const SPS_WIFI_SSID = 'Trimble GNSS';
export const SPS_WIFI_KEY = 'abcdeabcde';
export const SPS_PAGE = 'http://192.168.142.1';
export const SPS_USER = 'admin';
export const SPS_PASSWORD = 'password';
export const LEFEBURE_PLAY = 'https://play.google.com/store/apps/details?id=com.lefebure.ntripclient';
export const DEFAULT_POLE_M = 2;
const POLE_KEY = 'ffh-pole-height';

export type FixKind = 'fixed' | 'float' | 'gps' | 'off';

export function classifyFix(accuracyM: number | null): FixKind {
  if (accuracyM == null || !Number.isFinite(accuracyM) || accuracyM < 0) return 'off';
  if (accuracyM <= 0.05) return 'fixed';
  if (accuracyM <= 0.5) return 'float';
  return 'gps';
}

export function fixLabel(kind: FixKind): string {
  if (kind === 'fixed') return 'RTK Fixed';
  if (kind === 'float') return 'RTK Float';
  if (kind === 'gps') return 'Standard GPS';
  return 'Off';
}

/** GNSS ellipsoidal height minus the pole. This is not an AHD reduced level. */
export function reducedHeight(altitude: number | null, pole: number): number | null {
  if (altitude == null || !Number.isFinite(altitude)) return null;
  const poleM = Number.isFinite(pole) && pole >= 0 ? pole : DEFAULT_POLE_M;
  return altitude - poleM;
}

export function readPoleHeight(): number {
  try {
    const raw = localStorage.getItem(POLE_KEY);
    const value = raw == null ? DEFAULT_POLE_M : Number(raw);
    return Number.isFinite(value) && value >= 0 && value < 20 ? value : DEFAULT_POLE_M;
  } catch {
    return DEFAULT_POLE_M;
  }
}

export function writePoleHeight(metres: number): void {
  try {
    localStorage.setItem(POLE_KEY, String(metres));
  } catch {
    return;
  }
}

/** Grid bearing, degrees clockwise from grid north. */
export function gridBearing(east: number, north: number): number {
  const deg = (Math.atan2(east, north) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function formatBearing(degrees: number): string {
  const deg = Math.floor(degrees);
  const minutes = Math.round((degrees - deg) * 60);
  const carry = minutes === 60 ? 1 : 0;
  const shownMin = minutes === 60 ? 0 : minutes;
  return `${String((deg + carry) % 360).padStart(3, '0')}°${String(shownMin).padStart(2, '0')}'`;
}

export type NearTarget = {
  kind: 'pit' | 'string';
  id: string;
  distance: number;
  bearing: number;
};

export function nearestWork(
  e: number,
  n: number,
  pits: { id: string; e: number | null; n: number | null }[],
): NearTarget | null {
  let best: NearTarget | null = null;
  for (const pit of pits) {
    if (pit.e == null || pit.n == null) continue;
    const de = pit.e - e;
    const dn = pit.n - n;
    const distance = Math.hypot(de, dn);
    if (!best || distance < best.distance) best = { kind: 'pit', id: pit.id, distance, bearing: gridBearing(de, dn) };
  }
  for (const line of controlStrings()) {
    for (let index = 0; index < line.points.length - 1; index += 1) {
      const a = line.points[index];
      const b = line.points[index + 1];
      const hit = closestOnSegment(e, n, a.e, a.n, b.e, b.n);
      if (!best || hit.distance < best.distance) {
        best = { kind: 'string', id: line.id, distance: hit.distance, bearing: gridBearing(hit.e - e, hit.n - n) };
      }
    }
  }
  return best;
}

function closestOnSegment(e: number, n: number, ax: number, ay: number, bx: number, by: number): { e: number; n: number; distance: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, ((e - ax) * dx + (n - ay) * dy) / len));
  const px = ax + t * dx;
  const py = ay + t * dy;
  return { e: px, n: py, distance: Math.hypot(e - px, n - py) };
}

export type TrimbleRow = { point: string; n: number; e: number; rl: number | null; code: string };

/** Point,N,E,RL,Code in MGA2020 zone 56, the order Siteworks and SCS900 read. */
export function trimbleCsv(rows: TrimbleRow[]): string {
  const lines = ['Point,N,E,RL,Code'];
  for (const row of rows) {
    const cells = [csvCell(row.point), metres(row.n), metres(row.e), row.rl == null ? '' : metres(row.rl), csvCell(row.code)];
    lines.push(cells.join(','));
  }
  return `${lines.join('\n')}\n`;
}

function metres(value: number): string {
  return value.toFixed(3);
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function shotFromWgs(
  latitude: number,
  longitude: number,
  altitude: number | null,
  pole: number,
  cal: SiteCalibration = activeCalibration(),
): { mgaE: number; mgaN: number; localE: number; localN: number; rl: number | null } {
  const mga = wgsToMga(latitude, longitude);
  const local = wgsToSite(latitude, longitude, cal);
  const ground = reducedHeight(altitude, pole);
  return { mgaE: mga.e, mgaN: mga.n, localE: local.e, localN: local.n, rl: ground == null ? null : siteRl(ground, local.e, local.n, cal) };
}

/** Depth from the rover RL down to a pit invert, when one is close enough to matter. */
export function depthToInvert(
  e: number,
  n: number,
  rl: number,
  rows: { id: string; e: number | null; n: number | null; invert: number | null }[],
  limit = 15,
): { id: string; depth: number } | null {
  let best: { id: string; depth: number; distance: number } | null = null;
  for (const row of rows) {
    if (row.e == null || row.n == null || row.invert == null) continue;
    const distance = Math.hypot(row.e - e, row.n - n);
    if (distance > limit) continue;
    if (!best || distance < best.distance) best = { id: row.id, depth: rl - row.invert, distance };
  }
  return best ? { id: best.id, depth: best.depth } : null;
}

export function mgaOfLocal(e: number, n: number): { e: number; n: number } {
  return localToMga(e, n);
}
