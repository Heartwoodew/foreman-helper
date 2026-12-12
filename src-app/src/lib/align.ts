import { localToWgs, mgaToWgs, wgsToMga, LOCAL_OFFSET_E, LOCAL_OFFSET_N } from './mga.ts';
import type { Bounds } from './survey.ts';

/** How the local setout (metres, +N north, +E east) sits on the ground. */
export type Alignment = {
  anchorE: number;
  anchorN: number;
  latitude: number;
  longitude: number;
  /** Bearing of the local +N axis, degrees clockwise from true north. */
  rotation: number;
  metresPerUnit: number;
};

const METRES_PER_DEGREE = 111_320;

/** DCDB centroid of lot 9006, the project pin. */
export const TEVIOT_SITE = {
  latitude: -27.7332992,
  longitude: 152.9862474,
};

/** Sheet origin shared with the Blender ground. The grid itself does not depend on it. */
export const GRID_ANCHOR_E = 8642.352593231662;
export const GRID_ANCHOR_N = 32336.87635620036;

export function defaultAlignment(_bounds: Bounds): Alignment {
  const wgs = localToWgs(GRID_ANCHOR_E, GRID_ANCHOR_N);
  return {
    anchorE: GRID_ANCHOR_E,
    anchorN: GRID_ANCHOR_N,
    latitude: wgs.latitude,
    longitude: wgs.longitude,
    rotation: 0,
    metresPerUnit: 1,
  };
}

/**
 * Local metres to WGS84 through MGA2020 zone 56.
 * A saved nudge still scales and rotates around the anchor, then shifts the
 * anchor's latitude and longitude. With the default alignment that nudge is zero.
 */
export function localToLatLng(e: number, n: number, align: Alignment): { latitude: number; longitude: number } {
  const dx = (e - align.anchorE) * align.metresPerUnit;
  const dy = (n - align.anchorN) * align.metresPerUnit;
  const rot = (align.rotation * Math.PI) / 180;
  const north = dy * Math.cos(rot) - dx * Math.sin(rot);
  const east = dy * Math.sin(rot) + dx * Math.cos(rot);
  const nudge = anchorNudgeMetres(align);
  return mgaToWgs(align.anchorE + LOCAL_OFFSET_E + east + nudge.east, align.anchorN + LOCAL_OFFSET_N + north + nudge.north);
}

export function latLngToLocal(latitude: number, longitude: number, align: Alignment): { e: number; n: number } {
  const mga = wgsToMga(latitude, longitude);
  const nudge = anchorNudgeMetres(align);
  const east = mga.e - (align.anchorE + LOCAL_OFFSET_E) - nudge.east;
  const north = mga.n - (align.anchorN + LOCAL_OFFSET_N) - nudge.north;
  const rot = (align.rotation * Math.PI) / 180;
  const dx = east * Math.cos(rot) - north * Math.sin(rot);
  const dy = north * Math.cos(rot) + east * Math.sin(rot);
  const scale = align.metresPerUnit || 1;
  return { e: align.anchorE + dx / scale, n: align.anchorN + dy / scale };
}

function anchorNudgeMetres(align: Alignment): { east: number; north: number } {
  const exact = localToWgs(align.anchorE, align.anchorN);
  const north = (align.latitude - exact.latitude) * METRES_PER_DEGREE;
  const east = (align.longitude - exact.longitude) * METRES_PER_DEGREE * Math.cos((exact.latitude * Math.PI) / 180);
  return { east, north };
}

export function shiftAlignment(align: Alignment, eastMetres: number, northMetres: number): Alignment {
  const latitude = align.latitude + northMetres / METRES_PER_DEGREE;
  const longitude = align.longitude + eastMetres / (METRES_PER_DEGREE * Math.cos((align.latitude * Math.PI) / 180));
  return { ...align, latitude, longitude };
}

/** Arrow steps, in metres. The last one is also the Shift key step. */
export const NUDGE_STEPS_M = [0.1, 1, 5, 25] as const;
export const LARGE_NUDGE_M = 25;

/**
 * How far the overlay may sit from the cadastral fit.
 * The old arrows stepped 8 m and had no stored range. This cap is wide enough
 * for a 500 m correction, and it stops a held arrow running off the map.
 */
export const MAX_OVERLAY_OFFSET_M = 2000;

/** Gap before a held arrow repeats, then the first repeat gap. Each later gap shrinks. */
export const REPEAT_START_MS = 400;
export const REPEAT_FIRST_MS = 280;

/** Metres east and north of the cadastral fit, plus any extra turn and scale. */
export type OverlayOffset = {
  east: number;
  north: number;
  rotation: number;
  scale: number;
};

export const ZERO_OFFSET: OverlayOffset = { east: 0, north: 0, rotation: 0, scale: 1 };

export function repeatDelay(previous: number): number {
  if (!Number.isFinite(previous) || previous <= 0) return 45;
  return Math.max(45, Math.round(previous * 0.72));
}

/** Coarse arrow step turns further than the old fixed 5°. */
export function rotateStepFor(stepMetres: number): number {
  if (stepMetres >= 25) return 15;
  if (stepMetres >= 5) return 5;
  if (stepMetres >= 1) return 1;
  return 0.1;
}

export function formatSigned(value: number, digits = 1): string {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  const text = Object.is(rounded, -0) ? (0).toFixed(digits) : rounded.toFixed(digits);
  return rounded > 0 ? `+${text}` : text;
}

export function offsetSummary(offset: OverlayOffset): string {
  const parts = [`E ${formatSigned(offset.east)} m`, `N ${formatSigned(offset.north)} m`];
  if (Math.abs(offset.rotation) >= 0.05) parts.push(`turn ${formatSigned(offset.rotation)}°`);
  if (Math.abs(offset.scale - 1) >= 0.001) parts.push(`scale ${offset.scale.toFixed(2)}`);
  return parts.join(', ');
}

export function offsetIsMoved(offset: OverlayOffset): boolean {
  return offset.east !== 0 || offset.north !== 0 || Math.abs(offset.rotation) > 0.001 || Math.abs(offset.scale - 1) > 0.0001;
}

function clampMetres(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_OVERLAY_OFFSET_M, Math.max(-MAX_OVERLAY_OFFSET_M, value));
}

function wrapDegrees(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const wrapped = (((value + 180) % 360) + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

export function clampOffset(offset: OverlayOffset): OverlayOffset {
  const scale = Number.isFinite(offset.scale) && offset.scale > 0 ? offset.scale : 1;
  return {
    east: clampMetres(offset.east),
    north: clampMetres(offset.north),
    rotation: wrapDegrees(offset.rotation),
    scale,
  };
}

export function nudgeOffset(offset: OverlayOffset, eastMetres: number, northMetres: number): OverlayOffset {
  return clampOffset({ ...offset, east: offset.east + eastMetres, north: offset.north + northMetres });
}

export function rotateOffset(offset: OverlayOffset, degrees: number): OverlayOffset {
  return clampOffset({ ...offset, rotation: offset.rotation + degrees });
}

export function scaleOffset(offset: OverlayOffset, factor: number): OverlayOffset {
  if (!Number.isFinite(factor) || factor <= 0) return offset;
  return clampOffset({ ...offset, scale: offset.scale * factor });
}

export function alignmentFromOffset(base: Alignment, offset: OverlayOffset): Alignment {
  const moved = shiftAlignment(base, offset.east, offset.north);
  return {
    ...moved,
    rotation: base.rotation + offset.rotation,
    metresPerUnit: base.metresPerUnit * (offset.scale || 1),
  };
}

/** East and north, in metres, from the cadastral fit to a saved alignment. */
export function offsetFromAlignment(base: Alignment, saved: Alignment): OverlayOffset {
  const north = (saved.latitude - base.latitude) * METRES_PER_DEGREE;
  const east = (saved.longitude - base.longitude) * METRES_PER_DEGREE * Math.cos((base.latitude * Math.PI) / 180);
  const scale = base.metresPerUnit ? saved.metresPerUnit / base.metresPerUnit : 1;
  return clampOffset({
    east,
    north,
    rotation: saved.rotation - base.rotation,
    scale,
  });
}
