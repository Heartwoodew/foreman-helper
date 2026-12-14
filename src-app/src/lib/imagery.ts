/**
 * Esri World Imagery tiles in Web Mercator, for draping a flat aerial photo.
 * The service worker does not precache these. The view stores a tile after it loads.
 */

export const IMAGERY_ATTRIBUTION =
  'Imagery © Esri — Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community';

export type TileSpan = {
  zoom: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
};

export function imageryUrl(zoom: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${y}/${x}`;
}

/** Web Mercator tile fraction. Y grows southward. */
export function mercatorFraction(longitude: number, latitude: number): { x: number; y: number } {
  const sin = Math.sin((latitude * Math.PI) / 180);
  const clamped = Math.min(0.9999, Math.max(-0.9999, sin));
  return {
    x: (longitude + 180) / 360,
    y: 0.5 - Math.log((1 + clamped) / (1 - clamped)) / (4 * Math.PI),
  };
}

function tileIndex(fraction: number, zoom: number): number {
  const n = 2 ** zoom;
  return Math.min(n - 1, Math.max(0, Math.floor(fraction * n)));
}

export function tileSpan(west: number, south: number, east: number, north: number, zoom: number): TileSpan {
  const nw = mercatorFraction(west, north);
  const se = mercatorFraction(east, south);
  return {
    zoom,
    x0: tileIndex(Math.min(nw.x, se.x), zoom),
    x1: tileIndex(Math.max(nw.x, se.x), zoom),
    y0: tileIndex(Math.min(nw.y, se.y), zoom),
    y1: tileIndex(Math.max(nw.y, se.y), zoom),
  };
}

export function tileCount(span: TileSpan): number {
  return (span.x1 - span.x0 + 1) * (span.y1 - span.y0 + 1);
}

/** Highest zoom that stays within a small tile budget, so a phone can draw it. */
export function chooseImageryZoom(west: number, south: number, east: number, north: number, maxTiles = 9): TileSpan {
  let best = tileSpan(west, south, east, north, 15);
  for (let zoom = 18; zoom >= 14; zoom -= 1) {
    const span = tileSpan(west, south, east, north, zoom);
    best = span;
    if (tileCount(span) <= maxTiles) return span;
  }
  return best;
}

/**
 * UV on a canvas whose tile y0 is the top row.
 * With a Three.js texture flipY left on, v = 1 is north.
 */
export function imageryUv(longitude: number, latitude: number, span: TileSpan): { u: number; v: number } {
  const n = 2 ** span.zoom;
  const point = mercatorFraction(longitude, latitude);
  const cols = span.x1 - span.x0 + 1;
  const rows = span.y1 - span.y0 + 1;
  return {
    u: (point.x * n - span.x0) / cols,
    v: 1 - (point.y * n - span.y0) / rows,
  };
}
