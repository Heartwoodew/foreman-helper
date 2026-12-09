import { describe, expect, it } from 'vitest';
import {
  AISLE_BEARING_DEG,
  GRID_CLOCKWISE_DEG,
  ROAD_SIDES,
  buildingPads,
  controlStrings,
  stormwaterGaps,
  straightLegErrorMetres,
} from './arcos.ts';
import { surveyBook } from './survey.ts';

describe('Arcos local grid', () => {
  it('puts the aisles 9.47° clockwise of grid north', () => {
    expect(AISLE_BEARING_DEG).toBeCloseTo(99.4656, 3);
    expect(GRID_CLOCKWISE_DEG).toBeCloseTo(9.4656, 3);
  });

  it('keeps Teviot to the west and Anderson to the south on the same grid as the survey book', () => {
    const mc001 = controlStrings().find((line) => line.id === 'MC001');
    expect(mc001).toBeTruthy();
    const start = mc001!.points[0];
    const end = mc001!.points[mc001!.points.length - 1];
    expect(start!.e).toBeGreaterThan(end!.e);
    expect(end!.n).toBeGreaterThan(start!.n);
    const placed = surveyBook().structures.filter((row) => row.e != null && row.n != null);
    const west = placed.reduce((best, row) => (row.e! < best.e! ? row : best));
    const south = placed.reduce((best, row) => (row.n! < best.n! ? row : best));
    const midE = (8539.7 + 8736.6) / 2;
    const midN = (32256.5 + 32418.2) / 2;
    expect(west.e!).toBeLessThan(midE);
    expect(south.n!).toBeLessThan(midN);
    expect(ROAD_SIDES.map((road) => road.side)).toEqual(['west', 'south', 'north', 'east']);
  });

  it('closes the straight setout legs that run to the next point', () => {
    const errors = straightLegErrorMetres();
    expect(errors.length).toBeGreaterThan(0);
    expect(Math.max(...errors.map((row) => row.metres))).toBeLessThan(0.006);
  });

  it('marks the trench grates approximate and does not draw an unconfirmed run', () => {
    const gaps = stormwaterGaps();
    const tg = gaps.filter((gap) => gap.id.startsWith('TG'));
    expect(tg).toHaveLength(3);
    expect(tg.every((gap) => gap.status === 'approximate' && gap.points.length === 1)).toBe(true);
    expect(tg.every((gap) => Math.hypot(gap.points[0]!.e - 8546.5, gap.points[0]!.n - 32330) < 8)).toBe(true);
    for (const id of ['2C-1', '2E-1']) {
      const gap = gaps.find((item) => item.id === id);
      expect(gap?.status).toBe('unconfirmed');
      expect(gap?.points).toEqual([]);
    }
    for (const id of ['2A-3', '2B-1', '2F-1', '2G-1']) {
      expect(gaps.find((item) => item.id === id)?.status).toBe('needs-plans');
    }
  });

  it('keeps the fast-food pad excluded and the sheet FFLs', () => {
    const pads = buildingPads();
    expect(pads.find((pad) => pad.id === 'supermarket')?.ffl).toBe(69.74);
    expect(pads.find((pad) => pad.id === 't06')?.ffl).toBe(69.5);
    expect(pads.find((pad) => pad.id === 'car-wash')?.ffl).toBe(71.05);
    const food = pads.find((pad) => pad.id === 'fast-food');
    expect(food?.ffl).toBe(70.5);
    expect(food?.note).toMatch(/excluded/i);
    expect(food!.n).toBeLessThan(pads.find((pad) => pad.id === 'supermarket')!.n);
    expect(pads.find((pad) => pad.id === 'car-wash')!.e).toBeGreaterThan(pads.find((pad) => pad.id === 'supermarket')!.e);
  });
});
