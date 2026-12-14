/**
 * Trimble site calibration for Coles Everleigh / Teviot Road.
 * Lat/lon on the GRS-like ellipsoid in the task log goes through a local
 * Transverse Mercator, then the horizontal adjustment, to the site grid.
 * Ellipsoid height goes through the inclined plane to site RL.
 * The pipe book is already on that grid. It is not MGA2020 zone 56 minus 490000/6900000.
 */

export type SiteCalibration = {
  name: string;
  ellipsoidA: number;
  invF: number;
  originLatDeg: number;
  originLonDeg: number;
  falseN: number;
  falseE: number;
  k0: number;
  hOriginN: number;
  hOriginE: number;
  translateN: number;
  translateE: number;
  /** Signed rotation from the task log, radians. Negative is the file's sign. */
  rotationRad: number;
  hScale: number;
  vOriginN: number;
  vOriginE: number;
  vConst: number;
  slopeNppm: number;
  slopeEppm: number;
};

export type SiteControl = {
  id: string;
  latitude: number;
  longitude: number;
  ellipsoid: number;
  e: number;
  n: number;
  rl: number;
  hResidual: number;
  vResidual: number;
};

export type SiteBase = {
  name: string;
  latitude: number;
  longitude: number;
  height: number;
  radioChannel: string;
  radioMode: string;
  antennaHeight: number;
  antennaNote: string;
};

export type SiteJob = {
  projectId: string;
  calibration: SiteCalibration;
  base: SiteBase;
  horizontalResidual: number;
  verticalResidual: number;
  sourceFile: string;
  gnss: string;
  when: string;
  control: SiteControl[];
};

const DEG = Math.PI / 180;

function dms(deg: number, min: number, sec: number, south = false): number {
  const value = deg + min / 60 + sec / 3600;
  return south ? -value : value;
}

/** Surveyor's calibration, 25/11/2026, RTK Fixed. Numbers are the task log, not a refit. */
export const TEVIOT_CALIBRATION: SiteCalibration = {
  name: 'Coles Everleigh',
  ellipsoidA: 6_378_137,
  invF: 298.2572229329,
  originLatDeg: dms(27, 44, 2.34902, true),
  originLonDeg: dms(152, 59, 13.40506),
  falseN: 32264.03,
  falseE: 8723.575,
  k0: 1.000017706,
  hOriginN: 32340.655,
  hOriginE: 8700.238,
  translateN: -0.008,
  translateE: -0.023,
  rotationRad: -dms(0, 0, 47.5001452815) * DEG,
  hScale: 0.999958127,
  vOriginN: 32264.03,
  vOriginE: 8723.569,
  vConst: -41.581,
  slopeNppm: 0,
  slopeEppm: 0,
};

export const TEVIOT_CONTROL: SiteControl[] = [
  {
    id: 'C305',
    latitude: dms(27, 44, 2.34902, true),
    longitude: dms(152, 59, 13.40506),
    ellipsoid: 113.014,
    e: 8723.575,
    n: 32264.03,
    rl: 71.436,
    hResidual: 0.006,
    vResidual: 0.002,
  },
  {
    id: 'C304',
    latitude: dms(27, 43, 59.53756, true),
    longitude: dms(152, 59, 13.90301),
    ellipsoid: 111.028,
    e: 8737.179,
    n: 32350.57,
    rl: 69.448,
    hResidual: 0.009,
    vResidual: 0.001,
  },
  {
    id: 'C302',
    latitude: dms(27, 43, 57.69278, true),
    longitude: dms(152, 59, 10.35113),
    ellipsoid: 110.365,
    e: 8639.893,
    n: 32407.34,
    rl: 68.781,
    hResidual: 0.005,
    vResidual: -0.004,
  },
];

export const TEVIOT_BASE: SiteBase = {
  name: 'COLESEVERLEIGH',
  latitude: dms(27, 44, 0.83156, true),
  longitude: dms(152, 59, 12.92315),
  height: 115.096,
  radioChannel: '2:467.0750',
  radioMode: 'TRIMTALK v1 at 4800 bps',
  antennaHeight: 2,
  antennaNote: 'bottom of quick release',
};

let active: SiteCalibration = TEVIOT_CALIBRATION;

export function activeCalibration(): SiteCalibration {
  return active;
}

export function useCalibration(cal: SiteCalibration): void {
  active = cal;
}

function ellipsoidOf(cal: SiteCalibration): { a: number; e2: number; ep2: number } {
  const f = 1 / cal.invF;
  const b = cal.ellipsoidA * (1 - f);
  const e2 = (cal.ellipsoidA ** 2 - b ** 2) / cal.ellipsoidA ** 2;
  const ep2 = (cal.ellipsoidA ** 2 - b ** 2) / b ** 2;
  return { a: cal.ellipsoidA, e2, ep2 };
}

function meridianArc(lat: number, a: number, e2: number): number {
  const e4 = e2 * e2;
  const e6 = e4 * e2;
  return (
    a *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * lat -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * lat) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * lat) -
      ((35 * e6) / 3072) * Math.sin(6 * lat))
  );
}

/** Local Transverse Mercator, before the horizontal adjustment. */
export function projectSite(latitude: number, longitude: number, cal: SiteCalibration = active): { e: number; n: number } {
  const { a, e2, ep2 } = ellipsoidOf(cal);
  const lat = latitude * DEG;
  const lon = longitude * DEG;
  const lat0 = cal.originLatDeg * DEG;
  const lon0 = cal.originLonDeg * DEG;
  const sin = Math.sin(lat);
  const cos = Math.cos(lat);
  const tan = Math.tan(lat);
  const n = a / Math.sqrt(1 - e2 * sin * sin);
  const t = tan * tan;
  const c = ep2 * cos * cos;
  const aa = (lon - lon0) * cos;
  const m = meridianArc(lat, a, e2) - meridianArc(lat0, a, e2);
  const east =
    cal.falseE +
    cal.k0 * n * (aa + ((1 - t + c) * aa ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep2) * aa ** 5) / 120);
  const north =
    cal.falseN +
    cal.k0 *
      (m +
        n *
          tan *
          (aa ** 2 / 2 +
            ((5 - t + 9 * c + 4 * c * c) * aa ** 4) / 24 +
            ((61 - 58 * t + t * t + 600 * c - 330 * ep2) * aa ** 6) / 720));
  return { e: east, n: north };
}

/**
 * Horizontal adjustment. The file's rotation is applied with easting as x.
 * This is the convention that reproduces the three control residuals.
 */
export function adjustSite(e: number, n: number, cal: SiteCalibration = active): { e: number; n: number } {
  const x = e - cal.hOriginE;
  const y = n - cal.hOriginN;
  const c = Math.cos(cal.rotationRad);
  const s = Math.sin(cal.rotationRad);
  const k = cal.hScale;
  return {
    e: cal.hOriginE + cal.translateE + k * (x * c + y * s),
    n: cal.hOriginN + cal.translateN + k * (-x * s + y * c),
  };
}

export function unadjustSite(e: number, n: number, cal: SiteCalibration = active): { e: number; n: number } {
  const k = cal.hScale || 1;
  const u = (e - cal.hOriginE - cal.translateE) / k;
  const v = (n - cal.hOriginN - cal.translateN) / k;
  const c = Math.cos(cal.rotationRad);
  const s = Math.sin(cal.rotationRad);
  return { e: cal.hOriginE + c * u - s * v, n: cal.hOriginN + s * u + c * v };
}

/** Lat/lon to the site grid the plans are drawn on. */
export function wgsToSite(latitude: number, longitude: number, cal: SiteCalibration = active): { e: number; n: number } {
  const projected = projectSite(latitude, longitude, cal);
  return adjustSite(projected.e, projected.n, cal);
}

/** Inverse Transverse Mercator back to the calibration ellipsoid, then undo the adjustment. */
export function siteToWgs(e: number, n: number, cal: SiteCalibration = active): { latitude: number; longitude: number } {
  const grid = unadjustSite(e, n, cal);
  const { a, e2, ep2 } = ellipsoidOf(cal);
  const lat0 = cal.originLatDeg * DEG;
  const lon0 = cal.originLonDeg * DEG;
  const m0 = meridianArc(lat0, a, e2);
  const falseN = cal.falseN - cal.k0 * m0;
  const x = grid.e - cal.falseE;
  const y = grid.n - falseN;
  const e4 = e2 * e2;
  const e6 = e4 * e2;
  const m = y / cal.k0;
  const mu = m / (a * (1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const c1 = ep2 * cos1 * cos1;
  const t1 = tan1 * tan1;
  const n1 = a / Math.sqrt(1 - e2 * sin1 * sin1);
  const r1 = (a * (1 - e2)) / (1 - e2 * sin1 * sin1) ** 1.5;
  const d = x / (n1 * cal.k0);
  const lat =
    phi1 -
    ((n1 * tan1) / r1) *
      (d ** 2 / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d ** 6) / 720);
  const lon =
    lon0 +
    (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d ** 5) / 120) / cos1;
  return { latitude: (lat * 180) / Math.PI, longitude: (lon * 180) / Math.PI };
}

/** Site RL from ground ellipsoid height. Slopes are metres per million metres. */
export function siteRl(ellipsoidGround: number, e: number, n: number, cal: SiteCalibration = active): number {
  return ellipsoidGround + cal.vConst + (cal.slopeNppm * (n - cal.vOriginN)) / 1e6 + (cal.slopeEppm * (e - cal.vOriginE)) / 1e6;
}

export function formatSiteRl(rl: number | null): string {
  if (rl == null || !Number.isFinite(rl)) return 'RL —';
  return `RL ${rl.toFixed(3)}`;
}
