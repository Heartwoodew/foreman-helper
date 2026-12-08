/**
 * Plan east/north onto a Three.js ground plane.
 * +x is east. −z is north, so a camera sitting on the +z side looks north
 * with east to the right. The 2D map uses the same handedness: north up, east right.
 */
export function planToScene(e: number, n: number, originE: number, originN: number): { x: number; z: number } {
  return { x: e - originE, z: -(n - originN) };
}
