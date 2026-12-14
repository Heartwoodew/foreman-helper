import { describe, expect, it } from 'vitest';
import { followFrame, headingCameraOffset, panShift, svgHeadingRotation, worldFromView } from './mappose.ts';

describe('map follow and heading-up', () => {
  it('centres a wide view on the rover at a working scale', () => {
    const frame = followFrame({ minE: 0, minN: 0, w: 400, h: 300 }, 100, 50);
    expect(frame.w).toBe(80);
    expect(frame.minE).toBeCloseTo(60, 4);
    expect(frame.minN).toBeCloseTo(10, 4);
    const tight = followFrame({ minE: 0, minN: 0, w: 40, h: 40 }, 10, 10);
    expect(tight.w).toBe(40);
    expect(tight.minE).toBeCloseTo(-10, 4);
  });

  it('rotates heading-up and puts taps back on the world point', () => {
    expect(svgHeadingRotation(0, true)).toBe(0);
    expect(svgHeadingRotation(90, false)).toBe(0);
    expect(svgHeadingRotation(90, true)).toBe(90);
    const visual = worldFromView(100, 110, 100, 100, 90);
    expect(visual.e).toBeCloseTo(110, 4);
    expect(visual.n).toBeCloseTo(100, 4);
    const shift = panShift(40, 0, 80, 80, 40, 40, 90);
    expect(shift.e).toBeCloseTo(0, 4);
    expect(shift.n).toBeCloseTo(20, 4);
  });

  it('sits the 3D camera behind the direction of travel', () => {
    const north = headingCameraOffset(0, 20, 10);
    expect(north.x).toBeCloseTo(0, 4);
    expect(north.z).toBeCloseTo(20, 4);
    const east = headingCameraOffset(90, 20, 10);
    expect(east.x).toBeCloseTo(-20, 4);
    expect(east.z).toBeCloseTo(0, 4);
  });
});
