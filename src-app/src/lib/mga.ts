/**
 * GDA2020 / MGA zone 56 (EPSG:7856) ↔ WGS84 geographic.
 * The Teviot local grid is the Trimble site calibration, not this zone with
 * 490000 m and 6900000 m removed. That offset misses the control by about a metre.
 */
import { activeCalibration, siteToWgs, wgsToSite } from './sitecal.ts';

const A = 6_378_137;
const F = 1 / 298.257222101;
const B = A * (1 - F);
const E2 = (A * A - B * B) / (A * A);
const EP2 = (A * A - B * B) / (B * B);
const K0 = 0.9996;
const LON0 = (153 * Math.PI) / 180;
const FALSE_E = 500_000;
const FALSE_N = 10_000_000;

/**
 * Old approximate shift. Kept so a comparison can show it is about a metre
 * off the site calibration. Live coordinates do not use it.
 */
export const LOCAL_OFFSET_E = 490_000;
export const LOCAL_OFFSET_N = 6_900_000;

export type LngLat = { latitude: number; longitude: number };
export type Grid = { e: number; n: number };

export function localToMga(e: number, n: number): Grid {
  const wgs = siteToWgs(e, n, activeCalibration());
  return wgsToMga(wgs.latitude, wgs.longitude);
}

export function mgaToLocal(e: number, n: number): Grid {
  const wgs = mgaToWgs(e, n);
  return wgsToSite(wgs.latitude, wgs.longitude, activeCalibration());
}

/** True when a coordinate pair is already on MGA2020 zone 56 rather than the Arcos local grid. */
export function looksLikeMga(e: number, n: number): boolean {
  return e > 100_000 && e < 900_000 && n > 6_000_000 && n < 8_000_000;
}

export function toLocal(e: number, n: number): Grid {
  return looksLikeMga(e, n) ? mgaToLocal(e, n) : { e, n };
}

export function toMga(e: number, n: number): Grid {
  return looksLikeMga(e, n) ? { e, n } : localToMga(e, n);
}

function meridianArc(lat: number): number {
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  return (
    A *
    ((1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * lat -
      ((3 * E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * lat) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * lat) -
      ((35 * e6) / 3072) * Math.sin(6 * lat))
  );
}

/** Forward transverse Mercator. Latitude and longitude in degrees. */
export function wgsToMga(latitude: number, longitude: number): Grid {
  const lat = (latitude * Math.PI) / 180;
  const lon = (longitude * Math.PI) / 180;
  const sin = Math.sin(lat);
  const cos = Math.cos(lat);
  const tan = Math.tan(lat);
  const n = A / Math.sqrt(1 - E2 * sin * sin);
  const t = tan * tan;
  const c = EP2 * cos * cos;
  const aa = (lon - LON0) * cos;
  const m = meridianArc(lat);
  const east =
    FALSE_E +
    K0 *
      n *
      (aa +
        ((1 - t + c) * aa ** 3) / 6 +
        ((5 - 18 * t + t * t + 72 * c - 58 * EP2) * aa ** 5) / 120);
  const north =
    FALSE_N +
    K0 *
      (m +
        n *
          tan *
          (aa ** 2 / 2 +
            ((5 - t + 9 * c + 4 * c * c) * aa ** 4) / 24 +
            ((61 - 58 * t + t * t + 600 * c - 330 * EP2) * aa ** 6) / 720));
  return { e: east, n: north };
}

/** Inverse transverse Mercator. Easting and northing in MGA2020 zone 56 metres. */
export function mgaToWgs(easting: number, northing: number): LngLat {
  const x = easting - FALSE_E;
  const y = northing - FALSE_N;
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  const m = y / K0;
  const mu = m / (A * (1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const c1 = EP2 * cos1 * cos1;
  const t1 = tan1 * tan1;
  const n1 = A / Math.sqrt(1 - E2 * sin1 * sin1);
  const r1 = (A * (1 - E2)) / (1 - E2 * sin1 * sin1) ** 1.5;
  const d = x / (n1 * K0);
  const lat =
    phi1 -
    ((n1 * tan1) / r1) *
      (d ** 2 / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6) / 720);
  const lon =
    LON0 +
    (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5) / 120) /
      cos1;
  return { latitude: (lat * 180) / Math.PI, longitude: (lon * 180) / Math.PI };
}

export function localToWgs(e: number, n: number): LngLat {
  return siteToWgs(e, n, activeCalibration());
}

export function wgsToLocal(latitude: number, longitude: number): Grid {
  return wgsToSite(latitude, longitude, activeCalibration());
}

/** Horizontal distance in metres between two WGS84 positions, via the MGA grid. */
export function horizontalMetres(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const a = wgsToMga(aLat, aLon);
  const b = wgsToMga(bLat, bLon);
  return Math.hypot(a.e - b.e, a.n - b.n);
}
