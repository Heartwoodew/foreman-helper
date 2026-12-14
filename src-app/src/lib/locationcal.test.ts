import { describe, expect, it } from 'vitest';
import {
  calibrationFromDraft,
  compassCheck,
  emptyDraft,
  feedWarning,
  headingFromWalk,
  nearestKnown,
  redoDraft,
  skipDraft,
  standHere,
  standOnKnown,
  summaryLines,
  withWalk,
  type CalPoint,
} from './locationcal.ts';

function point(partial: Partial<CalPoint> & Pick<CalPoint, 'id' | 'e' | 'n' | 'stoodE' | 'stoodN'>): CalPoint {
  return {
    label: partial.id,
    accuracy: 0.02,
    at: 1,
    ...partial,
  };
}

describe('location wizard', () => {
  it('warns when the Trimble feed is missing or coarse', () => {
    expect(feedWarning(null, 'off')).toMatch(/Trimble Mobile Manager/);
    expect(feedWarning(0.02, 'fixed')).toBeNull();
    expect(feedWarning(0.4, 'float')).toMatch(/0\.40 m/);
  });

  it('records a stand on a known pit and a 5 m straight walk', () => {
    const stood = standOnKnown({ id: '1/1J', label: 'Pit 1/1J', e: 10, n: 20 }, { e: 10.2, n: 20.1, accuracy: 0.02 }, 5);
    expect(stood.ok).toBe(true);
    if (!stood.ok) return;
    expect(stood.gap).toBeLessThan(0.3);
    const here = standHere({ e: 10.2, n: 20.1, accuracy: 0.02 }, 5);
    expect(here.ok).toBe(true);
    const end = point({ id: 'walk', e: 10.2, n: 26, stoodE: 10.2, stoodN: 26 });
    const walk = headingFromWalk(stood.point, end, true);
    expect(walk.ok).toBe(true);
    if (!walk.ok) return;
    expect(walk.bearing).toBeCloseTo(0, 3);
    expect(walk.distance).toBeGreaterThan(5);
    const short = headingFromWalk(stood.point, point({ id: 'walk', e: 11, n: 21, stoodE: 11, stoodN: 21 }), true);
    expect(short.ok).toBe(false);
  });

  it('uses the design bearing between two known points', () => {
    const start = point({ id: '1/1J', e: 0, n: 0, stoodE: 0.2, stoodN: 0.1 });
    const end = point({ id: '2/1J', e: 0, n: 16.856, stoodE: 0.1, stoodN: 16.7 });
    const walked = headingFromWalk(start, end, false);
    expect(walked.ok).toBe(true);
    if (!walked.ok) return;
    expect(walked.bearing).toBeCloseTo(0, 4);
    expect(walked.distance).toBeCloseTo(16.856, 3);
    expect(walked.quality).toBe('good');
  });

  it('saves the compass offset and can skip or redo a step', () => {
    const check = compassCheck(90, 80);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.offset).toBeCloseTo(10, 4);
    let draft = emptyDraft();
    draft = skipDraft(draft);
    expect(draft.step).toBe(1);
    expect(draft.skipped).toEqual(['feed']);
    draft = { ...draft, step: 2, bearing: 90, pointA: point({ id: 'a', e: 0, n: 0, stoodE: 0, stoodN: 0 }) };
    const again = redoDraft(draft);
    expect(again.bearing).toBeNull();
    expect(again.step).toBe(2);
  });

  it('builds a calibration the maps can apply', () => {
    const start = standHere({ e: 0, n: 0, accuracy: 0.02 }, 1);
    if (!start.ok) throw new Error('stand');
    const walked = withWalk(emptyDraft(), point({ id: 'b', e: 6, n: 0, stoodE: 6, stoodN: 0 }), true);
    expect(walked.error).toMatch(/first point/);
    const ready = withWalk({ ...emptyDraft(), pointA: start.point }, point({ id: 'b', e: 6, n: 0, stoodE: 6, stoodN: 0 }), true);
    expect(ready.error).toBeNull();
    expect(ready.draft.bearing).toBeCloseTo(90, 3);
    const cal = calibrationFromDraft({ ...ready.draft, offset: 4, compass: 86 }, 'greenbank', 50, 0.02);
    expect(cal.offsetFrom).toBe('twopoint');
    expect(cal.quality).toBe('good');
    expect(summaryLines(cal).join(' ')).toMatch(/90°/);
    const spots = nearestKnown(
      [
        { id: 'far', label: 'Pit far', e: 100, n: 100 },
        { id: '1/1J', label: 'Pit 1/1J', e: 1, n: 1 },
      ],
      { e: 0, n: 0 },
      '',
    );
    expect(spots[0]?.id).toBe('1/1J');
  });
});
