import { planMetres } from './planframe.ts';
import { FRAME_LOCAL } from './planframe.ts';
import { GRID_ROTATION_DEG, SHEET_ORIGIN_E, SHEET_ORIGIN_N } from './scene.ts';

/**
 * North-up Blender preview of the site.
 * The image covers the shared frame E 8480–8800, N 32200–32470. Grid rotation is zero.
 */
export const RENDER_BASE = {
  href: './maps/site-topdown.webp',
  widthPx: 1024,
  heightPx: 864,
  metresPerPixel: 320 / 1024,
  scene: {
    xmin: FRAME_LOCAL.minE - SHEET_ORIGIN_E,
    xmax: FRAME_LOCAL.maxE - SHEET_ORIGIN_E,
    ymin: FRAME_LOCAL.minN - SHEET_ORIGIN_N,
    ymax: FRAME_LOCAL.maxN - SHEET_ORIGIN_N,
  },
  corners: {
    NW: [FRAME_LOCAL.minE, FRAME_LOCAL.maxN] as const,
    NE: [FRAME_LOCAL.maxE, FRAME_LOCAL.maxN] as const,
    SE: [FRAME_LOCAL.maxE, FRAME_LOCAL.minN] as const,
    SW: [FRAME_LOCAL.minE, FRAME_LOCAL.minN] as const,
  },
};

export const CUTFILL_BASE = {
  href: './maps/site-cutfill.webp',
  widthPx: 1024,
  heightPx: 864,
};

export type ImagePixel = { x: number; y: number };

/** Sheet east/north to a pixel on the north-up render. (0, 0) is the north-west corner. */
export function sheetToImagePixel(e: number, n: number): ImagePixel {
  const nw = RENDER_BASE.corners.NW;
  const ne = RENDER_BASE.corners.NE;
  const sw = RENDER_BASE.corners.SW;
  const ax = ne[0] - nw[0];
  const ay = ne[1] - nw[1];
  const bx = sw[0] - nw[0];
  const by = sw[1] - nw[1];
  const spanU = ax * ax + ay * ay || 1;
  const spanV = bx * bx + by * by || 1;
  const u = ((e - nw[0]) * ax + (n - nw[1]) * ay) / spanU;
  const v = ((e - nw[0]) * bx + (n - nw[1]) * by) / spanV;
  return { x: u * RENDER_BASE.widthPx, y: v * RENDER_BASE.heightPx };
}

/** Same point via the true-north scene bounds, to check the corner registration. */
export function sheetToScenePixel(e: number, n: number): ImagePixel {
  const rot = (GRID_ROTATION_DEG * Math.PI) / 180;
  const de = e - SHEET_ORIGIN_E;
  const dn = n - SHEET_ORIGIN_N;
  const east = de * Math.cos(rot) + dn * Math.sin(rot);
  const north = -de * Math.sin(rot) + dn * Math.cos(rot);
  const { xmin, xmax, ymin, ymax } = RENDER_BASE.scene;
  const width = xmax - xmin;
  const height = ymax - ymin;
  return {
    x: ((east - xmin) / width) * RENDER_BASE.widthPx,
    y: ((ymax - north) / height) * RENDER_BASE.heightPx,
  };
}

/** SVG image placement. y is −northing, and a positive angle is clockwise. */
export function renderBaseSvg() {
  const [e, n] = RENDER_BASE.corners.NW;
  const ne = RENDER_BASE.corners.NE;
  const sw = RENDER_BASE.corners.SW;
  const width = Math.hypot(ne[0] - e, ne[1] - n);
  const height = Math.hypot(sw[0] - e, sw[1] - n);
  const angle = (Math.atan2(-(ne[1] - n), ne[0] - e) * 180) / Math.PI;
  return { x: e, y: -n, width, height, angle };
}

/** Pits read off the stormwater sheet, and where they fall on the render. */
export function pitOnRender(id: string): ImagePixel | null {
  const point = planMetres(id);
  if (!point) return null;
  return sheetToImagePixel(point.e, point.n);
}
