import { describe, expect, it } from 'vitest';
import { locatedStructures } from './corrections.ts';
import {
  applyAcceptedFits,
  applyPlanTransform,
  flaggedAfterFit,
  helmert,
  proposePlanFits,
} from './geofit.ts';
import { GREENBANK_PROJECT_ID } from './projects.ts';
import { surveyBook } from './survey.ts';
import type { PhotoFix, PhotoMeta } from './state.ts';

describe('plan fit from photo GPS', () => {
  it('turns and shifts a rigid pair, and keeps scale at 1', () => {
    const transform = helmert(
      [
        { x: 0, y: 0, X: 10, Y: 0, w: 1 },
        { x: 0, y: 10, X: 10, Y: 10, w: 1 },
      ],
      false,
    );
    const origin = applyPlanTransform(transform, 0, 0);
    const north = applyPlanTransform(transform, 0, 10);
    expect(origin.e).toBeCloseTo(10, 4);
    expect(origin.n).toBeCloseTo(0, 4);
    expect(north.e).toBeCloseTo(10, 4);
    expect(north.n).toBeCloseTo(10, 4);
    expect(transform.scale).toBe(1);
  });

  it('follows the accurate point when the other fix is loose', () => {
    const transform = helmert(
      [
        { x: 0, y: 0, X: 5, Y: 0, w: 1 / 0.5 ** 2 },
        { x: 0, y: 0, X: 0, Y: 0, w: 1 / 20 ** 2 },
      ],
      false,
    );
    const moved = applyPlanTransform(transform, 0, 0);
    expect(moved.e).toBeGreaterThan(4.9);
    expect(Math.abs(moved.n)).toBeLessThan(0.05);
  });

  it('fits the tower-tied pits without rewriting the survey book', () => {
    const book = surveyBook();
    expect(book.structures.find((row) => row.id === '1/1J')).toMatchObject({ e: 8706.186, n: 32247.782 });
    expect(book.structures.find((row) => row.id === '2/1J')).toMatchObject({ e: 8686.444, n: 32264.551 });
    const [fit] = proposePlanFits({}, GREENBANK_PROJECT_ID);
    expect(fit?.drawing).toBe('stormwater-layout');
    expect(fit?.ready).toBe(true);
    expect(fit?.usedScale).toBe(false);
    expect(fit?.transform?.scale).toBe(1);
    expect(fit?.transform?.rotation).toBeCloseTo(30.4, 0);
    expect(fit?.rms).toBeCloseTo(4.6, 0);
    expect(fit?.scaleLeftOff).toBeNull();
    const shifts = flaggedAfterFit(fit);
    expect(shifts.map((shift) => `${shift.id} ${shift.metres.toFixed(1)} → ${shift.after.toFixed(1)}`)).toEqual([
      '1/EX17 97.4 → 175.9',
      '2/1B 61.7 → 130.1',
      '1/1B 51.9 → 126.2',
      '1/1C 46.3 → 83.9',
      '14/1A 27.9 → 114.4',
      '2/1J 21.3 → 14.4',
      '8/1A 19.8 → 72.8',
      '1/1K 18.6 → 22.8',
      '7/1A 18.4 → 66.7',
      '6/1A 17.7 → 59.3',
      '1/1D 16.6 → 22.4',
      '13/1A 10.5 → 94.8',
    ]);
  });

  it('does not move a corrected pit or a typed coordinate when the fit is accepted', () => {
    const [fit] = proposePlanFits({}, GREENBANK_PROJECT_ID);
    const book = surveyBook();
    const drawn = locatedStructures(book.structures);
    const moved = applyAcceptedFits(drawn, book.structures, { 'stormwater-layout': fit!.transform! }, { '1/1D': { e: '8600' } });
    expect(moved.find((row) => row.id === '1/1J')?.e).toBeCloseTo(8706.8, 1);
    expect(moved.find((row) => row.id === '1/1J')?.planFit).toBeUndefined();
    expect(moved.find((row) => row.id === '2/1J')?.n).toBeCloseTo(32285.5, 1);
    const edited = drawn.find((row) => row.id === '1/1D');
    expect(moved.find((row) => row.id === '1/1D')).toBe(edited);
    expect(book.structures.find((row) => row.id === '1/1D')?.e).not.toBe(8600);
  });

  it('drops a wild photo and still uses the two field pits', () => {
    const fix: PhotoFix = { localE: 8000, localN: 32000, accuracy: 4, choice: 'confirmed', confirmed: { kind: 'pit', pitId: '1/1D' } };
    const photo: PhotoMeta = {
      takenAt: '2026-12-14T01:00:00.000Z',
      timeSource: 'exif',
      latitude: -27.73,
      longitude: 152.98,
      geoSource: 'exif',
      projectId: GREENBANK_PROJECT_ID,
      projectName: 'Teviot Rd',
      logId: 'diary',
      entryId: 'day',
      entryLabel: 'Daily diary',
      kind: 'work',
      area: '1/1D',
      stampedId: 'stamp',
      fix,
    };
    const [fit] = proposePlanFits({ shot: photo }, GREENBANK_PROJECT_ID);
    const photoPoint = fit?.points.find((point) => point.id === 'photo:shot');
    expect(photoPoint?.outlier).toBe(true);
    expect(photoPoint?.used).toBe(false);
    expect(fit?.ready).toBe(true);
    expect(fit?.points.filter((point) => point.used).map((point) => point.pitId).sort()).toEqual(['1/1J', '2/1J']);
  });

  it('waits until a second control point exists', () => {
    const lone = proposePlanFits({}, 'someone-else');
    expect(lone).toEqual([]);
  });
});
