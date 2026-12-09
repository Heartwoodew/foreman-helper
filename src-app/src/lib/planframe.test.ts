import { describe, expect, it } from 'vitest';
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
  withPlanPositions,
} from './planframe.ts';
import { applySurvey, surveyBook } from './survey.ts';

const book = surveyBook();

function chainage(id: string): { e: number; n: number } {
  const row = book.structures.find((item) => item.id === id);
  if (!row || row.e == null || row.n == null) throw new Error(id);
  return { e: row.e, n: row.n };
}

describe('plan frame', () => {
  it('draws Arcos in the same overlay frame as a pit', () => {
    const project = (e: number, n: number) => ({ x: e * 2, y: n * -2 });
    const matrix = arcosSvgMatrix(project, 8600, 32300);
    expect(matrix).toBe('matrix(2 0 0 2 0 0)');
  });

  it('keeps the control pits that already match the sheet within 1.5 m of chainage', () => {
    for (const id of ['10/1A', '5/1F', '4/1F', '3/1F', '2/1F', '1/1G', '1/1H', '1/1I', '1/1F']) {
      const plan = planMetres(id);
      const chain = chainage(id);
      expect(plan, id).not.toBeNull();
      expect(Math.hypot(plan!.e - chain.e, plan!.n - chain.n), id).toBeLessThan(1.5);
    }
  });

  it('moves the pits the long sections had left outside the earthworks', () => {
    for (const id of ['1/EX17', '1/1B', '2/1B', '14/1A']) {
      const plan = planMetres(id)!;
      const chain = chainage(id);
      expect(Math.hypot(plan.e - chain.e, plan.n - chain.n), id).toBeGreaterThan(20);
    }
  });

  it('draws every read pit on its stormwater-plan pixel', () => {
    const framed = withPlanPositions(applySurvey({ structures: {}, pipes: {} }).structures);
    const outside = pitsOutOfPlan(framed);
    expect(outside).toEqual([]);
    const read = framed.filter((row) => planMetres(row.id));
    expect(read.length).toBeGreaterThan(20);
    for (const row of read) {
      const plan = planMetres(row.id)!;
      expect(Math.hypot((row.e as number) - plan.e, (row.n as number) - plan.n)).toBeLessThan(1e-6);
    }
  });

  it('flags a pit that has been shifted more than a metre off the sheet', () => {
    const framed = withPlanPositions(book.structures);
    const moved = framed.map((row) => (row.id === '5/1F' ? { ...row, e: (row.e as number) + 1.4 } : row));
    const outside = pitsOutOfPlan(moved);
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
    expect(Math.hypot(point.x - chain.e, point.y - chain.n)).toBeLessThan(1);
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
