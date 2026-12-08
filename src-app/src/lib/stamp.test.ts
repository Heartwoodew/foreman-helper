import { describe, expect, it } from 'vitest';
import { formatCoords, formatStampClock, formatStampWhen, stampLines } from './stamp.ts';

describe('photo stamp', () => {
  it('prints the capture in AEST with the project and the pit', () => {
    const taken = '2026-12-08T04:32:00.000Z';
    expect(formatStampWhen(taken)).toBe('Tue 8 Dec 2026 14:32 AEST');
    expect(formatStampClock(taken)).toBe('14:32 AEST');
    expect(formatCoords(-27.73917, 152.985)).toBe('27.73917°S 152.98500°E');
    expect(stampLines({ takenAt: taken, latitude: -27.73917, longitude: 152.985, projectName: 'Teviot Rd', area: '5/1A' })).toEqual([
      'Tue 8 Dec 2026 14:32 AEST',
      '27.73917°S 152.98500°E',
      'Teviot Rd · 5/1A',
    ]);
  });

  it('still stamps a photo when the phone has no GPS', () => {
    expect(stampLines({ takenAt: '2026-12-08T04:32:00.000Z', projectName: 'Teviot Rd', area: '' })).toEqual([
      'Tue 8 Dec 2026 14:32 AEST',
      'No GPS',
      'Teviot Rd',
    ]);
  });
});
