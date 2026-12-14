export type MapView = { minE: number; minN: number; w: number; h: number };

/** Keep the current zoom and put the rover in the middle. A wide view closes in to about 80 m. */
export function followFrame(view: MapView | null, e: number, n: number): MapView {
  const wide = !view || view.w > 180 || view.h > 180;
  const w = wide ? 80 : view.w;
  const h = wide ? 80 : view.h;
  return { minE: e - w / 2, minN: n - h / 2, w, h };
}

/** SVG rotate() degrees. Heading-up turns the map so the direction of travel points to the top. */
export function svgHeadingRotation(heading: number | null, headingUp: boolean): number {
  if (!headingUp || heading == null || !Number.isFinite(heading)) return 0;
  const wrapped = ((heading % 360) + 360) % 360;
  return wrapped === 0 ? 0 : wrapped;
}

/**
 * Camera offset in a scene where x is east, z is −north, and y is up.
 * The camera sits behind the rover so the view looks along the heading.
 */
export function headingCameraOffset(headingDeg: number | null, distance: number, height: number): { x: number; y: number; z: number } {
  if (headingDeg == null || !Number.isFinite(headingDeg)) return { x: distance * 0.7, y: height, z: distance * 0.7 };
  const rad = (headingDeg * Math.PI) / 180;
  return { x: -Math.sin(rad) * distance, y: height, z: Math.cos(rad) * distance };
}

/** Undo an SVG heading rotation so a tap lands on the map coordinate. */
export function worldFromView(
  e: number,
  n: number,
  originE: number,
  originN: number,
  rotationDeg: number,
): { e: number; n: number } {
  if (!rotationDeg) return { e, n };
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x = e - originE;
  const y = originN - n;
  const dx = cos * x - sin * y;
  const dy = sin * x + cos * y;
  return { e: originE + dx, n: originN - dy };
}

/** Pan deltas in metres. Screen drag follows the finger while the map is heading-up. */
export function panShift(
  dxPx: number,
  dyPx: number,
  widthPx: number,
  heightPx: number,
  viewW: number,
  viewH: number,
  rotationDeg: number,
): { e: number; n: number } {
  const width = Math.max(widthPx, 1);
  const height = Math.max(heightPx, 1);
  const mx = (-dxPx / width) * viewW;
  const my = (dyPx / height) * viewH;
  if (!rotationDeg) return { e: mx, n: my };
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { e: mx * cos + my * sin, n: -mx * sin + my * cos };
}

export function accuracyRadius(accuracy: number | null | undefined): number | null {
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy <= 0) return null;
  return accuracy;
}
