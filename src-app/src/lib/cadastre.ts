import { SITE_CORNER_PIXELS, applyAff, STORMWATER_TO_METRES } from './planframe.ts';

/**
 * Lot 9006 on SP351253, Greenbank. Queensland DCDB cadastral parcel
 * (Land Parcel Property Framework, layer 4), GDA2020 expressed as WGS84.
 * The open address at this block is 150 Teviot Road. 142 Teviot Road is not
 * a current DCDB address. The sheets carry a local grid (eastings near 8500),
 * not MGA zone 56, so the fit uses that grid.
 */
export const LOT_9006 = {
  lot: '9006',
  plan: 'SP351253',
  area: 37770,
  /** Longitude, latitude. Ring is closed by the caller. */
  ring: [
    [152.9872443819, -27.7342440975],
    [152.9851608571, -27.7339348533],
    [152.9851878212, -27.7333940833],
    [152.9849979583, -27.7326298842],
    [152.9849734383, -27.7325310222],
    [152.9850219343, -27.7325324232],
    [152.9851499053, -27.7325173802],
    [152.9855213013, -27.7324443873],
    [152.9856027073, -27.7324425093],
    [152.9871268271, -27.7326691044],
    [152.987449311, -27.7327170415],
    [152.987449772, -27.7327171085],
    [152.987475745, -27.7328234505],
    [152.9872323719, -27.7342025155],
    [152.9872335569, -27.7342244055],
  ] as const,
};

/** Corners of the lot used in the least-squares similarity, same order as the plan corners. */
export const LOT_CONTROL = [
  { name: 'SW', longitude: 152.98516085714357, latitude: -27.73393485326123 },
  { name: 'NW', longitude: 152.98497343834154, latitude: -27.73253102223147 },
  { name: 'NE', longitude: 152.98747574503278, latitude: -27.73282345048457 },
  { name: 'SE', longitude: 152.98723237188452, latitude: -27.734202515470976 },
] as const;

const METRES = 111_320;

export type Similarity = {
  scale: number;
  /** Bearing of local +N, degrees clockwise from true north. */
  rotation: number;
  anchorE: number;
  anchorN: number;
  latitude: number;
  longitude: number;
};

export type CornerResidual = { name: string; metres: number };

function planCorner(name: keyof typeof SITE_CORNER_PIXELS): { e: number; n: number } {
  const [x, y] = SITE_CORNER_PIXELS[name];
  const point = applyAff(STORMWATER_TO_METRES, x, y);
  return { e: point.x, n: point.y };
}

function toMetres(longitude: number, latitude: number, originLon: number, originLat: number): { e: number; n: number } {
  const cos = Math.cos((originLat * Math.PI) / 180);
  return {
    e: (longitude - originLon) * METRES * cos,
    n: (latitude - originLat) * METRES,
  };
}

/**
 * 2D similarity, least squares. Uniform scale, rotation and translation. No skew.
 * East = a e − b n + tx, north = b e + a n + ty.
 */
function similarity(plan: { e: number; n: number }[], ground: { e: number; n: number }[]): {
  scale: number;
  rotation: number;
  matrix: number[][];
  translate: { e: number; n: number };
} {
  const nPts = plan.length;
  const mp = {
    e: plan.reduce((sum, row) => sum + row.e, 0) / nPts,
    n: plan.reduce((sum, row) => sum + row.n, 0) / nPts,
  };
  const mg = {
    e: ground.reduce((sum, row) => sum + row.e, 0) / nPts,
    n: ground.reduce((sum, row) => sum + row.n, 0) / nPts,
  };
  const ata = [0, 0, 0, 0];
  const atb = [0, 0];
  for (let i = 0; i < nPts; i += 1) {
    const e = plan[i].e - mp.e;
    const n = plan[i].n - mp.n;
    const ge = ground[i].e - mg.e;
    const gn = ground[i].n - mg.n;
    ata[0] += e * e + n * n;
    ata[1] += -e * n + n * e;
    ata[2] += -n * e + e * n;
    ata[3] += n * n + e * e;
    atb[0] += e * ge + n * gn;
    atb[1] += -n * ge + e * gn;
  }
  const det = ata[0] * ata[3] - ata[1] * ata[2] || 1e-12;
  const a = (atb[0] * ata[3] - ata[1] * atb[1]) / det;
  const b = (ata[0] * atb[1] - atb[0] * ata[2]) / det;
  const scale = Math.hypot(a, b);
  const rotation = (Math.atan2(-b, a) * 180) / Math.PI;
  const cos = a / scale;
  const sin = -b / scale;
  return {
    scale,
    rotation,
    matrix: [
      [cos, sin],
      [-sin, cos],
    ],
    translate: {
      e: mg.e - a * mp.e + b * mp.n,
      n: mg.n - b * mp.e - a * mp.n,
    },
  };
}

function lotOrigin(): { longitude: number; latitude: number } {
  const ring = LOT_9006.ring;
  return {
    longitude: ring.reduce((sum, point) => sum + point[0], 0) / ring.length,
    latitude: ring.reduce((sum, point) => sum + point[1], 0) / ring.length,
  };
}

export function lotFit(): { similarity: Similarity; corners: CornerResidual[]; rms: number } {
  const origin = lotOrigin();
  const names = ['SW', 'NW', 'NE', 'SE'] as const;
  const plan = names.map((name) => planCorner(name));
  const ground = LOT_CONTROL.map((corner) => toMetres(corner.longitude, corner.latitude, origin.longitude, origin.latitude));
  const fit = similarity(plan, ground);
  const corners = names.map((name, index) => {
    const moved = applySimilarity(plan[index], fit);
    return { name, metres: Math.hypot(moved.e - ground[index].e, moved.n - ground[index].n) };
  });
  const rms = Math.sqrt(corners.reduce((sum, corner) => sum + corner.metres ** 2, 0) / corners.length);
  const anchor = plan[0];
  const placed = applySimilarity(anchor, fit);
  const latitude = origin.latitude + placed.n / METRES;
  const longitude = origin.longitude + placed.e / (METRES * Math.cos((origin.latitude * Math.PI) / 180));
  return {
    similarity: {
      scale: fit.scale,
      rotation: fit.rotation,
      anchorE: anchor.e,
      anchorN: anchor.n,
      latitude,
      longitude,
    },
    corners,
    rms,
  };
}

function applySimilarity(
  point: { e: number; n: number },
  fit: { scale: number; matrix: number[][]; translate: { e: number; n: number } },
): { e: number; n: number } {
  const e = fit.scale * (fit.matrix[0][0] * point.e + fit.matrix[0][1] * point.n) + fit.translate.e;
  const n = fit.scale * (fit.matrix[1][0] * point.e + fit.matrix[1][1] * point.n) + fit.translate.n;
  return { e, n };
}

export function lotFitLabel(): string {
  const fit = lotFit();
  const corners = fit.corners.map((corner) => `${corner.name} ${corner.metres.toFixed(1)} m`).join(', ');
  return `Cadastre fit, lot 9006 on SP351253: scale ${fit.similarity.scale.toFixed(3)}, rotation ${fit.similarity.rotation.toFixed(2)}°. Overall fit error ${fit.rms.toFixed(1)} m RMS (${corners}).`;
}
