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

/**
 * Approximate fit. The long sections are a local grid, not MGA.
 * The south-west of the works is placed just inside the Teviot Road / Anderson Drive corner at Greenbank.
 */
export function defaultAlignment(bounds: Bounds): Alignment {
  const cornerLat = -27.73941;
  const cornerLng = 152.98461;
  const north = 58 / METRES_PER_DEGREE;
  const east = 55 / (METRES_PER_DEGREE * Math.cos((cornerLat * Math.PI) / 180));
  return {
    anchorE: bounds.minE,
    anchorN: bounds.minN,
    latitude: cornerLat + north,
    longitude: cornerLng + east,
    rotation: 0,
    metresPerUnit: 1,
  };
}

export function localToLatLng(e: number, n: number, align: Alignment): { latitude: number; longitude: number } {
  const dx = (e - align.anchorE) * align.metresPerUnit;
  const dy = (n - align.anchorN) * align.metresPerUnit;
  const rot = (align.rotation * Math.PI) / 180;
  const north = dy * Math.cos(rot) - dx * Math.sin(rot);
  const east = dy * Math.sin(rot) + dx * Math.cos(rot);
  const latitude = align.latitude + north / METRES_PER_DEGREE;
  const longitude = align.longitude + east / (METRES_PER_DEGREE * Math.cos((align.latitude * Math.PI) / 180));
  return { latitude, longitude };
}

export function latLngToLocal(latitude: number, longitude: number, align: Alignment): { e: number; n: number } {
  const north = (latitude - align.latitude) * METRES_PER_DEGREE;
  const east = (longitude - align.longitude) * METRES_PER_DEGREE * Math.cos((align.latitude * Math.PI) / 180);
  const rot = (align.rotation * Math.PI) / 180;
  const dy = north * Math.cos(rot) + east * Math.sin(rot);
  const dx = east * Math.cos(rot) - north * Math.sin(rot);
  const scale = align.metresPerUnit || 1;
  return { e: align.anchorE + dx / scale, n: align.anchorN + dy / scale };
}

export function shiftAlignment(align: Alignment, eastMetres: number, northMetres: number): Alignment {
  const latitude = align.latitude + northMetres / METRES_PER_DEGREE;
  const longitude = align.longitude + eastMetres / (METRES_PER_DEGREE * Math.cos((align.latitude * Math.PI) / 180));
  return { ...align, latitude, longitude };
}
