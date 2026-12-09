import type { StructureRow } from './survey.ts';

/**
 * One frame for the Teviot Road plans.
 * Stormwater-layout pixels are the plan view. An affine takes those pixels into the
 * local metre grid used by the long sections, fitted on pits whose chainage already
 * sits on the sheet. Every other sheet is registered onto that same photo, then
 * into the same metres. Chainage is only a length check, not the drawn position.
 */
export type Aff = readonly [number, number, number, number, number, number];

/** x' = a x + c y + e, y' = b x + d y + f */
export const STORMWATER_TO_METRES: Aff = [
  0.25765229694830355, -0.023045515353692293, -0.036195796372670265, -0.24382986234284187, 8448.24122645911, 32487.222511834603,
];

/** Sheet pixel to stormwater-layout pixel. Stormwater itself is the identity. */
const TO_STORMWATER: Record<string, Aff> = {
  'stormwater-layout': [1, 0, 0, 1, 0, 0],
  'earthworks-plan': [0.96568116, -0.23337607, 0.23337607, 0.96568116, -89.10764533, 131.63533949],
  'earthworks-bands': [0.96568116, -0.23337607, 0.23337607, 0.96568116, -89.10764533, 131.63533949],
  'esc-plan': [0.910148763867596, 0.04769887553150576, -0.04769887553150576, 0.910148763867596, 282.47610800846235, 65.23860847544182],
  'sewer-plan': [0.8467089295691113, -0.04437413469783852, 0.04437413469783852, 0.8467089295691113, 203.773411773774, 154.6605353184466],
  'water-plan': [0.78973951094902, -0.041388493980913564, 0.041388493980913564, 0.78973951094902, 232.47307674984972, 149.17721683829149],
  'catchment-major': [0.8696741308159868, -0.09140643444975612, 0.09140643444975612, 0.8696741308159868, 187.3353190371381, 167.19584876339934],
  'catchment-minor': [0.8478489253092152, 0, 0, 0.8478489253092152, 245.28545328010102, 132.94898432628122],
  'flow-spreader': [-0.8535416048391641, 1.0452869943053773e-16, -1.0452869943053773e-16, -0.8535416048391641, 1397.6683116483455, 1037.978201943953],
};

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
export const SITE_CORNER_PIXELS = {
  SW: [504, 774],
  NW: [440, 251],
  NE: [1190, 316],
  SE: [1182, 812],
} as const;

const SITE_PIXELS: readonly (readonly [number, number])[] = [
  SITE_CORNER_PIXELS.SW,
  SITE_CORNER_PIXELS.NW,
  SITE_CORNER_PIXELS.NE,
  SITE_CORNER_PIXELS.SE,
];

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
  const toPhoto = TO_STORMWATER[sheetId] ?? TO_STORMWATER['stormwater-layout'];
  return composeAff(STORMWATER_TO_METRES, toPhoto);
}

export function planMetres(id: string): { e: number; n: number } | null {
  const pixel = PLAN_PIXELS[id];
  if (!pixel) return null;
  const point = applyAff(STORMWATER_TO_METRES, pixel[0], pixel[1]);
  return { e: point.x, n: point.y };
}

/** Drawn position. A coordinate typed over e or n in the table wins. Otherwise the plan pixel wins. */
export function withPlanPositions(rows: StructureRow[], edits?: Record<string, Record<string, string>>): StructureRow[] {
  return rows.map((row) => {
    const edited = edits?.[row.id];
    if (edited && ('e' in edited || 'n' in edited)) return row;
    const plan = planMetres(row.id);
    if (!plan) return row;
    return { ...row, e: plan.e, n: plan.n };
  });
}

export function siteRing(): { e: number; n: number }[] {
  return SITE_PIXELS.map(([x, y]) => {
    const point = applyAff(STORMWATER_TO_METRES, x, y);
    return { e: point.x, n: point.y };
  });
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
