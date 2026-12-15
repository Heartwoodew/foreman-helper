import { describe, expect, it } from 'vitest';
import { defaultAlignment, localToLatLng } from './align.ts';
import { locatedStructures } from './corrections.ts';
import { wgsToLocal } from './mga.ts';
import { flaggedPits } from './pits.ts';
import {
  PLAN_TOLERANCE_M,
  STORMWATER_TO_METRES,
  applyAff,
  arcosSvgMatrix,
  labelsAtThisZoom,
  layoutLabels,
  pitScreenSize,
  pitsOutOfPlan,
  planMetres,
  rectifiedFrameLatLng,
  withPlanPositions,
} from './planframe.ts';
import { TEVIOT_CONTROL } from './sitecal.ts';
import { applySurvey, surveyBook } from './survey.ts';

function metresApart(
  left: { latitude: number; longitude: number },
  right: { latitude: number; longitude: number },
): number {
  const a = wgsToLocal(left.latitude, left.longitude);
  const b = wgsToLocal(right.latitude, right.longitude);
  return Math.hypot(a.e - b.e, a.n - b.n);
}

const book = surveyBook();

function chainage(id: string): { e: number; n: number } {
  const row = book.structures.find((item) => item.id === id);
  if (!row || row.e == null || row.n == null) throw new Error(id);
  return { e: row.e, n: row.n };
}

describe('plan frame', () => {
  it('draws pit 1/1J on the same lat/lon as the rectified stormwater plan', () => {
    const e = 8706.8;
    const n = 32282.6;
    const drawn = locatedStructures(book.structures).find((row) => row.id === '1/1J');
    expect(drawn?.e).toBeCloseTo(e, 1);
    expect(drawn?.n).toBeCloseTo(n, 1);
    const align = defaultAlignment({ minE: 0, minN: 0, maxE: 1, maxN: 1 });
    const pipe = localToLatLng(drawn?.e ?? e, drawn?.n ?? n, align);
    const plan = rectifiedFrameLatLng(e, n);
    expect(metresApart(pipe, plan)).toBeLessThan(0.02);
    for (const id of ['C302', 'C304', 'C305']) {
      const mark = TEVIOT_CONTROL.find((row) => row.id === id);
      expect(mark, id).toBeTruthy();
      const onPlan = rectifiedFrameLatLng(mark!.e, mark!.n);
      expect(metresApart(onPlan, { latitude: mark!.latitude, longitude: mark!.longitude }), id).toBeLessThan(0.05);
      expect(metresApart(localToLatLng(mark!.e, mark!.n, align), onPlan), id).toBeLessThan(0.05);
    }
  });

  it('draws Arcos in the same overlay frame as a pit', () => {
    const project = (e: number, n: number) => ({ x: e * 2, y: n * -2 });
    const matrix = arcosSvgMatrix(project, 8600, 32300);
    expect(matrix).toBe('matrix(2 0 0 2 0 0)');
  });

  it('keeps the control pits within 4 m of the registered sheet', () => {
    for (const id of ['10/1A', '5/1F', '4/1F', '3/1F', '2/1F', '1/1G', '1/1H', '1/1I', '1/1F']) {
      const plan = planMetres(id);
      const chain = chainage(id);
      expect(plan, id).not.toBeNull();
      expect(Math.hypot(plan!.e - chain.e, plan!.n - chain.n), id).toBeLessThan(4);
    }
  });

  it('names the 14 pits whose plan pixel and setout disagree', () => {
    const flagged = flaggedPits();
    expect(flagged).toHaveLength(14);
    expect(flagged.map((pit) => pit.id)).toEqual([
      '6/1A',
      '7/1A',
      '8/1A',
      '11/1A',
      '12/1A',
      '13/1A',
      '14/1A',
      '1/EX17',
      '1/1B',
      '1/1C',
      '1/1K',
      '2/1B',
      '1/1D',
      '2/1J',
    ]);
    for (const pit of flagged) {
      expect(pit.plan_vs_setout_m).toBeGreaterThan(4.5);
      expect(pit.flag).toMatch(/disagree/);
    }
  });

  it('keeps a long-section setout instead of the plan pixel', () => {
    const framed = withPlanPositions(applySurvey({ structures: {}, pipes: {} }).structures);
    const pit = framed.find((row) => row.id === '5/1F');
    const chain = chainage('5/1F');
    expect(pit?.e).toBeCloseTo(chain.e, 2);
    expect(pit?.n).toBeCloseTo(chain.n, 2);
    const pixel = planMetres('5/1F')!;
    expect(Math.hypot(pixel.e - chain.e, pixel.n - chain.n)).toBeGreaterThan(0.2);
  });

  it('flags a pit that has been shifted more than a metre off the sheet', () => {
    const plan = planMetres('5/1F')!;
    const outside = pitsOutOfPlan([{ id: '5/1F', e: plan.e + 1.4, n: plan.n }]);
    expect(outside.map((flag) => flag.id)).toEqual(['5/1F']);
    expect(outside[0]?.metres).toBeGreaterThan(PLAN_TOLERANCE_M);
  });

  it('leaves a typed easting or northing alone', () => {
    const edited = applySurvey({ structures: { '5/1F': { e: '8700' } }, pipes: {} });
    const framed = withPlanPositions(edited.structures, { '5/1F': { e: '8700' } });
    expect(framed.find((row) => row.id === '5/1F')?.e).toBe(8700);
  });

  it('uses the stormwater affine on a known pit pixel', () => {
    const point = applyAff(STORMWATER_TO_METRES, 790, 741);
    const chain = chainage('5/1F');
    expect(Math.hypot(point.x - chain.e, point.y - chain.n)).toBeLessThan(2);
  });
});

describe('pit symbols', () => {
  it('shrinks symbols as the view zooms out and hides labels until the view is close', () => {
    const far = pitScreenSize(0.5);
    const near = pitScreenSize(0.08);
    expect(far).toBeLessThan(near);
    expect(far).toBeLessThanOrEqual(5);
    expect(near).toBeLessThanOrEqual(11);
    expect(labelsAtThisZoom(0.4)).toBe(false);
    expect(labelsAtThisZoom(0.12)).toBe(true);
  });

  it('does not stack labels on a tight cluster', () => {
    const pits = ['1/1E', '1/1F', '1/1G', '2/1F'].map((id, index) => ({ id, x: index * 6, y: 0, r: 4 }));
    const labels = layoutLabels(pits, 8);
    const shown = labels.filter((label) => label.shown);
    expect(shown.length).toBeLessThan(pits.length);
    for (let i = 0; i < shown.length; i += 1) {
      for (let j = i + 1; j < shown.length; j += 1) {
        const a = shown[i];
        const b = shown[j];
        const pitA = pits.find((pit) => pit.id === a.id)!;
        const pitB = pits.find((pit) => pit.id === b.id)!;
        const ax = pitA.x + a.dx;
        const ay = pitA.y + a.dy;
        const bx = pitB.x + b.dx;
        const by = pitB.y + b.dy;
        expect(Math.hypot(ax - bx, ay - by)).toBeGreaterThan(6);
      }
    }
  });
});
