import { describe, expect, it } from 'vitest';
import { locatedStructures } from './corrections.ts';
import { applyAcceptedFits, applyPlanTransform, helmert, proposePlanFits, structuresOnGround } from './geofit.ts';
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

  it('draws the network on the ground fit without a saved accept, and does not apply that fit twice', () => {
    const book = surveyBook();
    const from = book.structures.find((row) => row.id === '1/1J');
    const to = book.structures.find((row) => row.id === '2/1J');
    expect(from).toMatchObject({ e: 8706.186, n: 32247.782 });
    expect(to).toMatchObject({ e: 8686.444, n: 32264.551 });
    expect(Math.hypot(from!.e! - to!.e!, from!.n! - to!.n!)).toBeCloseTo(25.9, 0);
    const [fit] = proposePlanFits({}, GREENBANK_PROJECT_ID);
    expect(fit?.drawing).toBe('stormwater-layout');
    expect(fit?.ready).toBe(true);
    expect(fit?.transform?.rotation).toBeCloseTo(30.4, 0);
    expect(fit?.transform?.scale).toBe(1);
    const drawn = locatedStructures(book.structures);
    const placed = structuresOnGround(drawn, book.structures, {}, [fit!]);
    const pit = placed.find((row) => row.id === '14/1A');
    const was = drawn.find((row) => row.id === '14/1A');
    const shift = Math.hypot((pit?.e ?? 0) - (was?.e ?? 0), (pit?.n ?? 0) - (was?.n ?? 0));
    expect(shift).toBeGreaterThan(50);
    const again = structuresOnGround(placed, book.structures, { 'stormwater-layout': fit!.transform! }, [fit!]);
    expect(again.find((row) => row.id === '14/1A')?.e).toBeCloseTo(pit?.e ?? 0, 3);
    expect(again.find((row) => row.id === '14/1A')?.n).toBeCloseTo(pit?.n ?? 0, 3);
    const one = placed.find((row) => row.id === '1/1J');
    const two = placed.find((row) => row.id === '2/1J');
    expect(one).toMatchObject({ e: 8706.8, n: 32282.6 });
    expect(two?.n).toBeCloseTo(32285.5, 1);
    expect(Math.hypot((one?.e ?? 0) - (two?.e ?? 0), (one?.n ?? 0) - (two?.n ?? 0))).toBeCloseTo(16.8, 0);
    expect(book.structures.find((row) => row.id === '1/1J')?.n).toBeCloseTo(32247.782, 3);
  });

  it('does not move a corrected pit or a typed coordinate when the fit is accepted', () => {
    const book = surveyBook();
    const drawn = locatedStructures(book.structures);
    const shift = { tx: 10, ty: 0, rotation: 0, scale: 1 };
    const moved = applyAcceptedFits(drawn, book.structures, { 'stormwater-layout': shift }, { '1/1D': { e: '8600' } }, 'drawn');
    expect(moved.find((row) => row.id === '1/1J')?.e).toBeCloseTo(8706.8, 1);
    expect(moved.find((row) => row.id === '1/1J')?.planFit).toBeUndefined();
    expect(moved.find((row) => row.id === '2/1J')?.n).toBeCloseTo(32285.5, 1);
    const edited = drawn.find((row) => row.id === '1/1D');
    expect(moved.find((row) => row.id === '1/1D')).toBe(edited);
    const shifted = moved.find((row) => row.id === '14/1A');
    const was = drawn.find((row) => row.id === '14/1A');
    expect(shifted?.e).toBeCloseTo((was?.e ?? 0) + 10, 3);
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
