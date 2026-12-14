import { describe, expect, it } from 'vitest';
import { describeLine, orderLineNodes, profileStations } from './lineview.ts';
import { surveyBook, type StructureRow, type PipeRow } from './survey.ts';

describe('line detail', () => {
  it('orders line 1A from the chainage-zero inlet toward the outlet', () => {
    const book = surveyBook();
    const detail = describeLine(book, '1A');
    expect(detail).not.toBeNull();
    expect(detail?.network).toBe('Stormwater');
    const ids = detail?.nodes.map((node) => node.id) ?? [];
    expect(ids[0]).toBe('1/1A');
    expect(detail?.nodes[0]?.chainage).toBe(0);
    expect(ids.indexOf('1/EX17')).toBeGreaterThan(ids.indexOf('14/1A'));
    expect(ids.indexOf('15/1A')).toBeGreaterThan(ids.indexOf('1/EX17'));
    expect(detail?.nodes.every((node) => node.invert == null && node.surface == null && node.depth == null)).toBe(true);
    expect(detail?.segments.every((segment) => segment.sheetLength == null)).toBe(true);
    expect(detail?.sources).toContain('OPW-C-431');
  });

  it('reads line 1J-1 as 300 mm at 1.19% and leaves 1J-2 as printed', () => {
    const line = describeLine(surveyBook(), '1J');
    const pipe = line?.segments.find((segment) => segment.id === '1J-1');
    const next = line?.segments.find((segment) => segment.id === '1J-2');
    const upstream = line?.nodes.find((node) => node.id === '1/1J');
    const downstream = line?.nodes.find((node) => node.id === '2/1J');
    expect(pipe).toMatchObject({ diameter: 300, grade: 1.19, sheetLength: 16.856, material: 'PP SN8' });
    expect(next).toMatchObject({ diameter: 225, grade: 0.51, sheetLength: null });
    expect(upstream).toMatchObject({ chainage: 0, invert: 69.98, existingSurface: 69.875, designSurface: 70.939 });
    expect(downstream).toMatchObject({ chainage: 16.856, invert: 69.78, invertOut: 69.76, existingSurface: 69.516, designSurface: 70.721 });
    const fall = ((upstream?.invert ?? 0) - (downstream?.invert ?? 0)) / (pipe?.sheetLength ?? 1);
    expect(fall * 100).toBeCloseTo(1.19, 2);
  });

  it('does not invent a length when the sheet left it blank', () => {
    const book = surveyBook();
    const detail = describeLine(book, '1A');
    const first = detail?.segments.find((segment) => segment.id === '1A-1');
    expect(first?.diameter).toBe(375);
    expect(first?.material).toBe('PP SN8');
    expect(first?.grade).toBe(0.53);
    expect(first?.sheetLength).toBeNull();
  });

  it('lists a connection where another line meets a pit', () => {
    const nodes = [
      node('A', '1A'),
      node('B', '1A'),
    ];
    const segments = [pipe('p', '1A', 'A', 'B')];
    const ordered = orderLineNodes(nodes, segments);
    expect(ordered.map((row) => row.id)).toEqual(['A', 'B']);
  });

  it('uses setout distance for the profile and leaves unread levels empty', () => {
    const stations = profileStations([
      { id: 'A', type: '', size: '', chainage: 0, invert: null, invertOut: null, surface: null, existingSurface: null, designSurface: null, depth: null, e: 0, n: 0, source: '' },
      { id: 'B', type: '', size: '', chainage: null, invert: null, invertOut: null, surface: null, existingSurface: null, designSurface: null, depth: null, e: 3, n: 4, source: '' },
    ]);
    expect(stations[1]?.distance).toBeCloseTo(5);
    expect(stations[1]?.invert).toBeNull();
    expect(stations[1]?.surface).toBeNull();
  });
});

function node(id: string, line: string): StructureRow {
  return { id, line, type: 'Pit', size: '', e: 0, n: 0, surface: null, invert: null, chainage: null, source: 'sheet', verified: false };
}

function pipe(id: string, line: string, from: string, to: string): PipeRow {
  return { id, line, from, to, diameter: null, material: '', grade: null, length: null, source: 'sheet', verified: false };
}
