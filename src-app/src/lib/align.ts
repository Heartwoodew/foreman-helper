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
 * The south-west corner of the site boundary, where Teviot Road meets Anderson Drive.
 * Read from Alex's Google Maps mark (8 Dec 2026): the vacant block east of Teviot Road,
 * north of Leanne Court and the start of Anderson Drive, west of Ginger Park.
 * Map centre was -27.7351183, 152.9818444 at zoom 16.75. The red box, scaled with the
 * 100 m bar on that screenshot, has its south-west corner here.
 * Local +N is turned 3.4° west of true north so the plan's west boundary follows Teviot Road
 * (about 2.6° east of north) and the south boundary stays near Anderson Drive.
 */
export const TEVIOT_CORNER = {
  e: 8545.396,
  n: 32262.349,
  latitude: -27.734169,
  longitude: 152.985668,
  rotation: -3.43,
};

/** Centre of the site ring, for the project pin. */
export const TEVIOT_SITE = {
  latitude: -27.733431,
  longitude: 152.98645,
};

export function defaultAlignment(_bounds: Bounds): Alignment {
  return {
    anchorE: TEVIOT_CORNER.e,
    anchorN: TEVIOT_CORNER.n,
    latitude: TEVIOT_CORNER.latitude,
    longitude: TEVIOT_CORNER.longitude,
    rotation: TEVIOT_CORNER.rotation,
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
