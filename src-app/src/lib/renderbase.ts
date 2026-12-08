import { planMetres } from './planframe.ts';
import { GRID_ROTATION_DEG, SHEET_ORIGIN_E, SHEET_ORIGIN_N } from './scene.ts';

/**
 * North-up orthographic render of the site.
 * The image is a square in true north. In the sheet grid it is rotated by the
 * same angle as the lot-fit, so the corners below are the registration.
 */
export const RENDER_BASE = {
  href: './maps/site-map-4096-base.webp',
  pixels: 4096,
  metresPerPixel: 0.0830078125,
  scene: { xmin: -175, xmax: 165, ymin: -180, ymax: 160 },
  corners: {
    NW: [8473.537, 32503.388] as const,
    NE: [8813.293, 32490.513] as const,
    SE: [8800.418, 32150.757] as const,
    SW: [8460.662, 32163.632] as const,
  },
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
  const span = ax * ax + ay * ay || 1;
  const u = ((e - nw[0]) * ax + (n - nw[1]) * ay) / span;
  const v = ((e - nw[0]) * bx + (n - nw[1]) * by) / span;
  return { x: u * RENDER_BASE.pixels, y: v * RENDER_BASE.pixels };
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
    x: ((east - xmin) / width) * RENDER_BASE.pixels,
    y: ((ymax - north) / height) * RENDER_BASE.pixels,
  };
}

/** SVG image placement. y is −northing, and a positive angle is clockwise. */
export function renderBaseSvg() {
  const [e, n] = RENDER_BASE.corners.NW;
  const ne = RENDER_BASE.corners.NE;
  const width = Math.hypot(ne[0] - e, ne[1] - n);
  const angle = (Math.atan2(-(ne[1] - n), ne[0] - e) * 180) / Math.PI;
  return { x: e, y: -n, width, height: width, angle };
}

/** Pits read off the stormwater sheet, and where they fall on the render. */
export function pitOnRender(id: string): ImagePixel | null {
  const point = planMetres(id);
  if (!point) return null;
  return sheetToImagePixel(point.e, point.n);
}
