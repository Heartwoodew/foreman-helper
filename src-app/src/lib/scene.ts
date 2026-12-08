/**
 * Plan east/north onto a Three.js ground plane.
 * +x is east. −z is north, so a camera sitting on the +z side looks north
 * with east to the right. The 2D map uses the same handedness: north up, east right.
 */
export function planToScene(e: number, n: number, originE: number, originN: number): { x: number; z: number } {
  return { x: e - originE, z: -(n - originN) };
}

/** Nominal diameter in millimetres to a radius in metres. Blank sheets use 300 mm. */
export function pipeRadiusMetres(diameterMm: number | null): number {
  const mm = diameterMm != null && diameterMm > 0 ? diameterMm : 300;
  return mm / 2000;
}

/** Sheet origin the Blender ground and the orthographic render share. */
export const SHEET_ORIGIN_E = 8642.352593231662;
export const SHEET_ORIGIN_N = 32336.87635620036;

/** Sheet +N sits this far clockwise from true north. Negative is west of north. */
export const GRID_ROTATION_DEG = -2.1701590558173045;

/**
 * A Blender pipe is 1 m long along glTF +Y and about 1 m across.
 * Scale X and Z by the sheet diameter in metres, and Y by the run length.
 */
export function pipeModelScale(diameterMm: number | null, length: number): { x: number; y: number; z: number } {
  const diameter = pipeRadiusMetres(diameterMm) * 2;
  return { x: diameter, y: length, z: diameter };
}

export function groundYawRadians(): number {
  return (GRID_ROTATION_DEG * Math.PI) / 180;
}

/**
 * A ground-model vertex is true-north: +X east, −Z north, origin on the sheet origin.
 * The pits use the sheet grid, so the model is yawed by the grid rotation.
 */
export function groundVertexToScene(x: number, z: number): { x: number; z: number } {
  const yaw = groundYawRadians();
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return { x: x * cos + z * sin, z: -x * sin + z * cos };
}
