import { describe, expect, it } from 'vitest';
import { classifyFix, fixLabel, formatBearing, gridBearing, reducedHeight, trimbleCsv } from './rover.ts';

describe('SPS985 rover', () => {
  it('names the fix from the reported accuracy', () => {
    expect(classifyFix(null)).toBe('off');
    expect(classifyFix(0.014)).toBe('fixed');
    expect(classifyFix(0.2)).toBe('float');
    expect(classifyFix(4.2)).toBe('gps');
    expect(fixLabel('fixed')).toBe('RTK Fixed');
    expect(fixLabel('off')).toBe('Off');
  });

  it('subtracts the pole from the GNSS height', () => {
    expect(reducedHeight(48.32, 2)).toBeCloseTo(46.32, 3);
    expect(reducedHeight(null, 2)).toBeNull();
  });

  it('bears grid north as 000 and grid east as 090', () => {
    expect(gridBearing(0, 10)).toBeCloseTo(0, 4);
    expect(gridBearing(10, 0)).toBeCloseTo(90, 4);
    expect(formatBearing(90)).toBe("090°00'");
  });

  it('writes a Siteworks point file in northing, easting order', () => {
    const csv = trimbleCsv([{ point: 'HP1', n: 6932255.974, e: 498655.79, rl: 46.32, code: 'RL' }]);
    expect(csv.startsWith('Point,N,E,RL,Code\n')).toBe(true);
    expect(csv).toContain('HP1,6932255.974,498655.790,46.320,RL');
  });
});
