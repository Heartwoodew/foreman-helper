import { LOT_9006_LOCAL_RING } from './cadastre.ts';
import { localToWgs } from './mga.ts';
import { alignedPit } from './pits.ts';
import type { StructureRow } from './survey.ts';

/**
 * One frame for the Teviot Road plans.
 * Stormwater-layout pixels are the plan view. An affine takes those pixels into the
 * local metre grid used by the long sections, fitted on pits whose chainage already
 * sits on the sheet. Every other sheet is registered onto that same photo, then
 * into the same metres. Chainage is only a length check, not the drawn position.
 */
export type Aff = readonly [number, number, number, number, number, number];

/** x' = a x + c y + e, y' = b x + d y + f. Affine fallback when a sheet is not the rectified frame. */
export const STORMWATER_TO_METRES: Aff = [
  0.25582563542889797, -0.02104302453948759, -0.03152820632283109, -0.24486145797941547, 8447.854974789174, 32486.55418655574,
];

/**
 * Shared north-up frame. Every rectified sheet and the Blender top-down sit on these bounds.
 * Pixel size of the source frame is 3200 × 2700 at 0.1 m. Web copies keep that aspect.
 */
export const FRAME_LOCAL = {
  minE: 8480,
  maxE: 8800,
  minN: 32200,
  maxN: 32470,
} as const;

/** Sheet pixel to local metres. Used only as a fallback. The map draws the rectified images on FRAME_LOCAL. */
const SHEET_AFFINE: Record<string, Aff> = {
  'stormwater-layout': STORMWATER_TO_METRES,
  'earthworks-plan': [0.25310432097090224, -0.0409719229863403, -0.031386634277460176, -0.21619209058665273, 8456.799677104136, 32502.30328713775],
  'earthworks-bands': [0.25310432097090224, -0.0409719229863403, -0.031386634277460176, -0.21619209058665273, 8456.799677104136, 32502.30328713775],
  'esc-plan': [0.33572528241946614, -0.07402603618956585, -0.08468236958524403, -0.3214523942882553, 8498.616567252508, 32532.92853093287],
  'catchment-major': [0.34385599888539875, -0.043369416560919395, -0.05078527464700893, -0.3291058145881165, 8448.775823779908, 32523.42745212193],
  'catchment-minor': [0.30866609184595917, -0.06127029479042976, -0.052348553935869534, -0.2992858123523221, 8486.400864331747, 32512.39590703137],
  'sewer-plan': [0.11789145552472274, -0.009581617749362647, -0.016283331947357385, -0.1120713114847387, 8653.845511894662, 32414.87658043756],
  'water-plan': [0.11836600430066115, -0.01973547634802408, -0.019735476394426462, -0.11836600434102994, 8639.13392999462, 32390.40134530908],
};

/** SVG placement of a north-up image on the local grid. y is −northing. */
export function frameImageSvg(): { x: number; y: number; width: number; height: number } {
  return {
    x: FRAME_LOCAL.minE,
    y: -FRAME_LOCAL.maxN,
    width: FRAME_LOCAL.maxE - FRAME_LOCAL.minE,
    height: FRAME_LOCAL.maxN - FRAME_LOCAL.minN,
  };
}

/** Same frame in an overlay that is already in screen pixels. */
export function frameOverlay(project: (e: number, n: number) => { x: number; y: number }): { x: number; y: number; width: number; height: number } {
  const nw = project(FRAME_LOCAL.minE, FRAME_LOCAL.maxN);
  const se = project(FRAME_LOCAL.maxE, FRAME_LOCAL.minN);
  return { x: nw.x, y: nw.y, width: se.x - nw.x, height: se.y - nw.y };
}

/**
 * Lat/lon of a site-grid point on the rectified north-up sheets.
 * The map stretches that image from the north-west corner to the south-east
 * corner in web mercator. Pipes use the same site calibration, so a pit drawn
 * at these metres must land on this lat/lon.
 */
export function rectifiedFrameLatLng(e: number, n: number): { latitude: number; longitude: number } {
  const nw = localToWgs(FRAME_LOCAL.minE, FRAME_LOCAL.maxN);
  const se = localToWgs(FRAME_LOCAL.maxE, FRAME_LOCAL.minN);
  const north = mercator(nw.latitude, nw.longitude);
  const south = mercator(se.latitude, se.longitude);
  const u = (e - FRAME_LOCAL.minE) / (FRAME_LOCAL.maxE - FRAME_LOCAL.minE);
  const v = (FRAME_LOCAL.maxN - n) / (FRAME_LOCAL.maxN - FRAME_LOCAL.minN);
  return unmercator(north.x + u * (south.x - north.x), north.y + v * (south.y - north.y));
}

function mercator(latitude: number, longitude: number): { x: number; y: number } {
  const lat = (latitude * Math.PI) / 180;
  return {
    x: (longitude * Math.PI) / 180,
    y: Math.log(Math.tan(Math.PI / 4 + lat / 2)),
  };
}

function unmercator(x: number, y: number): { latitude: number; longitude: number } {
  return {
    latitude: ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI,
    longitude: (x * 180) / Math.PI,
  };
}

export const PLAN_IMAGE = { width: 1400, height: 1050 };

/**
 * Pit centres read off the stormwater layout photo, in that photo's pixels.
 * These are the plan-view positions. A pit with no entry was not read on the sheet.
 */
export const PLAN_PIXELS: Record<string, readonly [number, number]> = {
  '14/1A': [483, 239],
  '13/1A': [430, 304],
  '12/1A': [427, 359],
  '11/1A': [418, 441],
  '10/1A': [436, 495],
  '9/1A': [448, 544],
  '8/1A': [529, 571],
  '7/1A': [555, 601],
  '6/1A': [611, 608],
  '5/1F': [790, 741],
  '4/1F': [865, 743],
  '3/1F': [929, 752],
  '2/1F': [989, 753],
  '2/1J': [1075, 745],
  '1/1G': [787, 824],
  '1/1H': [857, 830],
  '1/1I': [927, 835],
  '1/1F': [994, 839],
  '1/1K': [1123, 807],
  '1/1B': [481, 357],
  '2/1B': [501, 382],
  '1/1C': [489, 682],
  '1/1D': [613, 674],
  '1/EX17': [715, 199],
  '1/TG4': [848, 704],
  '1/TG9': [697, 259],
  '2/1A': [891, 682],
  '3/1A': [817, 676],
};

/**
 * Site boundary corners on the stormwater photo, matched to lot 9006 on SP351253.
 * Order: south-west, north-west, north-east, south-east.
 */
/**
 * Old photo corners. They sat 21–35 m off the true lot corners and are not used for the boundary.
 * The boundary is LOT_9006_LOCAL_RING.
 */
export const SITE_CORNER_PIXELS = {
  SW: [504, 774],
  NW: [440, 251],
  NE: [1190, 316],
  SE: [1182, 812],
} as const;

export const PLAN_TOLERANCE_M = 1;

export function applyAff(m: Aff, x: number, y: number): { x: number; y: number } {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

export function composeAff(outer: Aff, inner: Aff): Aff {
  const [a, b, c, d, e, f] = inner;
  const [A, B, C, D, E, F] = outer;
  return [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
}

export function sheetToMetres(sheetId: string): Aff {
  return SHEET_AFFINE[sheetId] ?? STORMWATER_TO_METRES;
}

export function planMetres(id: string): { e: number; n: number } | null {
  const pixel = PLAN_PIXELS[id];
  if (!pixel) return null;
  const point = applyAff(STORMWATER_TO_METRES, pixel[0], pixel[1]);
  return { e: point.x, n: point.y };
}

/**
 * Drawn position. A coordinate typed over e or n wins.
 * Otherwise the aligned setout (or the registered plan pixel, when that is all there is) wins.
 */
export function withPlanPositions(rows: StructureRow[], edits?: Record<string, Record<string, string>>): StructureRow[] {
  return rows.map((row) => {
    const edited = edits?.[row.id];
    if (edited && ('e' in edited || 'n' in edited)) return row;
    const aligned = alignedPit(row.id);
    if (aligned) return { ...row, e: aligned.e, n: aligned.n };
    if (row.e != null && row.n != null) return row;
    const plan = planMetres(row.id);
    if (!plan) return row;
    return { ...row, e: plan.e, n: plan.n };
  });
}

export function siteRing(): { e: number; n: number }[] {
  return LOT_9006_LOCAL_RING.map(([e, n]) => ({ e, n }));
}

export type PlanFlag = { id: string; metres: number; read: boolean };

/** Distance from the drawn point to the stormwater-plan pixel, in metres. */
export function planFlags(rows: { id: string; e: number | null; n: number | null }[]): PlanFlag[] {
  const flags: PlanFlag[] = [];
  for (const row of rows) {
    const plan = planMetres(row.id);
    if (!plan || row.e == null || row.n == null) {
      flags.push({ id: row.id, metres: Number.NaN, read: false });
      continue;
    }
    flags.push({ id: row.id, metres: Math.hypot(row.e - plan.e, row.n - plan.n), read: true });
  }
  return flags;
}

export function pitsOutOfPlan(rows: { id: string; e: number | null; n: number | null }[], tolerance = PLAN_TOLERANCE_M): PlanFlag[] {
  return planFlags(rows).filter((flag) => flag.read && flag.metres > tolerance);
}

/** Surveyed setout more than about 10 m from the stormwater-plan georeference. Pits with no plan pixel are skipped. */
export const PLAN_DRIFT_M = 10;

export function setoutFarFromPlan(
  rows: { id: string; e: number | null; n: number | null }[],
  tolerance = PLAN_DRIFT_M,
): PlanFlag[] {
  return planFlags(rows)
    .filter((flag) => flag.read && flag.metres > tolerance)
    .sort((a, b) => b.metres - a.metres || a.id.localeCompare(b.id));
}

/** Screen size of a pit. Real size when that is readable, and smaller as the view zooms out. */
export function pitScreenSize(metresPerPx: number, realMetres = 0.9): number {
  const realPx = realMetres / Math.max(metresPerPx, 0.02);
  return Math.min(11, Math.max(3.5, realPx));
}

export function labelsAtThisZoom(metresPerPx: number): boolean {
  return metresPerPx < 0.22 && metresPerPx > 0;
}

export type LabelPlace = { id: string; dx: number; dy: number; shown: boolean; leader: boolean };

/**
 * Keep labels off each other. A label that cannot find a free spot is hidden.
 * Offsets are in the same units as x, y and radius.
 */
export function layoutLabels(
  pits: { id: string; x: number; y: number; r: number }[],
  font: number,
): LabelPlace[] {
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const gap = font * 0.35;
  const hits = (box: { x: number; y: number; w: number; h: number }) =>
    placed.some((other) => box.x < other.x + other.w && box.x + box.w > other.x && box.y < other.y + other.h && box.y + box.h > other.y);
  return pits.map((pit) => {
    const width = Math.max(font, pit.id.length * font * 0.62);
    const height = font;
    const tries = [
      { dx: pit.r + 2, dy: -height * 0.2 },
      { dx: -(width + pit.r + 2), dy: -height * 0.2 },
      { dx: pit.r * 0.2, dy: -(pit.r + height + 2) },
      { dx: pit.r * 0.2, dy: pit.r + 4 },
      { dx: pit.r + width * 0.3, dy: -(pit.r + height) },
      { dx: -(width + pit.r), dy: pit.r },
    ];
    for (const attempt of tries) {
      const box = { x: pit.x + attempt.dx - gap, y: pit.y + attempt.dy - height - gap, w: width + gap * 2, h: height + gap * 2 };
      if (hits(box)) continue;
      placed.push(box);
      const leader = Math.hypot(attempt.dx, attempt.dy) > pit.r + font * 0.8;
      return { id: pit.id, dx: attempt.dx, dy: attempt.dy, shown: true, leader };
    }
    return { id: pit.id, dx: 0, dy: 0, shown: false, leader: false };
  });
}

/**
 * SVG matrix taking Arcos drawing coordinates (easting, negative northing)
 * into the same overlay frame as the sheets and pits.
 */
export function arcosSvgMatrix(
  toOverlay: (e: number, n: number) => { x: number; y: number },
  originE: number,
  originN: number,
): string {
  const span = 100;
  const origin = toOverlay(originE, originN);
  const east = toOverlay(originE + span, originN);
  const south = toOverlay(originE, originN - span);
  const a = (east.x - origin.x) / span;
  const b = (east.y - origin.y) / span;
  const c = (south.x - origin.x) / span;
  const d = (south.y - origin.y) / span;
  const x0 = originE;
  const y0 = -originN;
  const e = origin.x - a * x0 - c * y0;
  const f = origin.y - b * x0 - d * y0;
  return `matrix(${a} ${b} ${c} ${d} ${e} ${f})`;
}

/** SVG matrix mapping sheet pixels onto points already in the overlay's coordinates. */
export function sheetSvgMatrix(
  sheetId: string,
  toOverlay: (e: number, n: number) => { x: number; y: number },
): string {
  const aff = sheetToMetres(sheetId);
  const origin = toOverlayPoint(aff, 0, 0, toOverlay);
  const east = toOverlayPoint(aff, PLAN_IMAGE.width, 0, toOverlay);
  const south = toOverlayPoint(aff, 0, PLAN_IMAGE.height, toOverlay);
  const a = (east.x - origin.x) / PLAN_IMAGE.width;
  const b = (east.y - origin.y) / PLAN_IMAGE.width;
  const c = (south.x - origin.x) / PLAN_IMAGE.height;
  const d = (south.y - origin.y) / PLAN_IMAGE.height;
  return `matrix(${a} ${b} ${c} ${d} ${origin.x} ${origin.y})`;
}

function toOverlayPoint(
  aff: Aff,
  x: number,
  y: number,
  toOverlay: (e: number, n: number) => { x: number; y: number },
): { x: number; y: number } {
  const metres = applyAff(aff, x, y);
  return toOverlay(metres.x, metres.y);
}
