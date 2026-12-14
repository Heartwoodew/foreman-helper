import { describe, expect, it } from 'vitest';
import { locatedStructures } from './corrections.ts';
import { toMga } from './mga.ts';
import {
  TRUE_SCALE,
  DEFAULT_LAYERS,
  applyPhotoFit,
  buildGraphics,
  buildTin,
  classifyNode,
  describePipe,
  describePit,
  groundRelation,
  infoValue,
  jobModelUrl,
  mergeModelRecord,
  parsePhotoFit,
  runsFromSamples,
  sampleTin,
  toScene,
  type MapContext,
} from './map3d.ts';
import { chooseImageryZoom, imageryUv, tileCount } from './imagery.ts';
import { applySurvey, type PipeRow, type StructureRow, type SurveyBook } from './survey.ts';

function pit(id: string, e: number, n: number, extra: Record<string, unknown> = {}): StructureRow {
  return {
    id,
    line: '1J',
    type: 'Field inlet',
    size: '900x900',
    e,
    n,
    surface: null,
    invert: null,
    chainage: null,
    source: 'OPW-C-432',
    verified: true,
    ...extra,
  } as StructureRow;
}

const line1J: PipeRow = {
  id: '1J-1',
  line: '1J',
  from: '1/1J',
  to: '2/1J',
  diameter: 300,
  material: 'PP SN8',
  grade: 1.19,
  length: 16.856,
  source: 'OPW-C-432',
  verified: true,
};

function checkBook(): { book: SurveyBook; structures: StructureRow[] } {
  const structures = [
    pit('1/1J', 8706.8, 32282.6, {
      existing: 69.875,
      design: 70.939,
      inverts: [{ role: 'out', il: 69.98, pipe: '1J-1' }],
    }),
    pit('2/1J', 8690.3, 32285.5, {
      existing: 69.516,
      design: 70.721,
      inverts: [
        { role: 'in', il: 69.78, pipe: '1J-1' },
        { role: 'out', il: 69.76, pipe: '1J-2' },
      ],
    }),
  ];
  const book: SurveyBook = {
    projectNumber: '240077A-02',
    site: 'Teviot',
    note: '',
    structures,
    pipes: [line1J],
    lines: [{ id: '1J', name: 'Line 1J', group: 'stormwater', covered: true }],
    features: [],
    catchments: [],
  };
  return { book, structures };
}

function context(): MapContext {
  const { book, structures } = checkBook();
  return { book, structures, logs: [], photoMeta: {} };
}

describe('3D map levels', () => {
  it('puts line 1J-1 about 0.41 m and 0.56 m above existing ground', () => {
    const info = describePipe('1J-1', context());
    expect(info).not.toBeNull();
    if (!info) return;
    expect(infoValue(info, 'Diameter')).toBe('300 mm');
    expect(infoValue(info, 'Material')).toBe('PP SN8');
    expect(infoValue(info, 'Grade')).toBe('1.19%');
    expect(infoValue(info, 'Length')).toBe('16.856 m');
    expect(infoValue(info, 'Obvert at 1/1J')).toBe('70.280 m');
    expect(infoValue(info, 'Obvert at 2/1J')).toBe('70.080 m');
    expect(infoValue(info, 'Top of pipe vs existing ground at 1/1J')).toBe('+0.41 m above ground');
    expect(infoValue(info, 'Top of pipe vs existing ground at 2/1J')).toBe('+0.56 m above ground');
    expect(infoValue(info, 'Cover to design surface at 1/1J')).toBe('0.66 m');
    expect(infoValue(info, 'Cover to design surface at 2/1J')).toBe('0.64 m');
    expect(infoValue(info, 'IL at 2/1J')).toBe('69.780 m');
    expect(info.rows.some((row) => /price|cost|\$/i.test(row.label) || row.value.includes('$'))).toBe(false);
  });

  it('names every missing pit fact instead of hiding it', () => {
    const row = pit('9/9Z', 1, 2);
    const book: SurveyBook = {
      projectNumber: '',
      site: '',
      note: '',
      structures: [row],
      pipes: [],
      lines: [],
      features: [],
      catchments: [],
    };
    const info = describePit('9/9Z', { book, structures: [row], logs: [], photoMeta: {} });
    expect(infoValue(info!, 'Lid / grate class')).toBe('not recorded');
    expect(infoValue(info!, 'Existing surface')).toBe('not recorded');
    expect(infoValue(info!, 'Design surface')).toBe('not recorded');
    expect(infoValue(info!, 'Invert level')).toBe('not recorded');
    expect(infoValue(info!, 'Depth to invert')).toBe('not recorded');
    expect(infoValue(info!, 'Connected lines')).toBe('not recorded');
    expect(infoValue(info!, 'Dates worked')).toBe('not recorded');
    expect(info!.photos).toEqual([]);
    expect(info!.logs).toEqual([]);
  });

  it('keeps the corrected Teviot positions for 1/1J and 2/1J', () => {
    const book = applySurvey({ structures: {}, pipes: {} });
    const structures = locatedStructures(book.structures);
    const from = structures.find((row) => row.id === '1/1J');
    const to = structures.find((row) => row.id === '2/1J');
    expect(from).toMatchObject({ e: 8706.8, n: 32282.6 });
    expect(to).toMatchObject({ e: 8690.3, n: 32285.5 });
    const mgaE = toMga(8706.8, 32282.6).e;
    const pitInfo = describePit('1/1J', { book, structures, logs: [], photoMeta: {} });
    expect(infoValue(pitInfo!, 'Local easting')).toBe('8706.800');
    expect(infoValue(pitInfo!, 'MGA easting')).toBe(mgaE.toFixed(3));
  });

  it('draws a smooth planar TIN through the level points and nowhere else', () => {
    const points = [
      { e: 0, n: 0, z: 10 },
      { e: 10, n: 0, z: 10 },
      { e: 0, n: 10, z: 12 },
      { e: 10, n: 10, z: 12 },
    ];
    const tin = buildTin(points);
    expect(tin?.points).toEqual(points);
    expect(sampleTin(tin!, 0, 0)).toBeCloseTo(10, 5);
    expect(sampleTin(tin!, 5, 5)).toBeCloseTo(11, 5);
    expect(sampleTin(tin!, 10, 10)).toBeCloseTo(12, 5);
  });

  it('marks the check pipe above existing ground and stays at true scale', () => {
    const { book, structures } = checkBook();
    const graphics = buildGraphics(book, structures);
    expect(graphics.flat).toBe(false);
    expect(TRUE_SCALE).toBe(1);
    expect(DEFAULT_LAYERS.finished).toBe(false);
    expect(DEFAULT_LAYERS.finishedClear).toBe(true);
    const pipe = graphics.pipes.find((item) => item.id === '1J-1');
    expect(pipe?.runs.every((run) => run.kind === 'above')).toBe(true);
    const one = graphics.pits.find((item) => item.id === '1/1J');
    expect(one && one.top - one.base).toBeCloseTo(70.939 - 69.98, 5);
    const frame = graphics.frame;
    expect(toScene(8706.8, 32282.6, 70.939, frame).y - toScene(8706.8, 32282.6, 69.98, frame).y).toBeCloseTo(70.939 - 69.98, 5);
  });

  it('splits a pipe where the obvert crosses the ground', () => {
    const runs = runsFromSamples([
      { t: 0, kind: 'above' },
      { t: 0.5, kind: 'above' },
      { t: 1, kind: 'below' },
    ]);
    expect(runs.map((run) => run.kind)).toEqual(['above', 'below']);
    expect(groundRelation(70, 71)).toBe('1.00 m below ground');
  });

  it('reads Blender node names, including the finished project', () => {
    expect(classifyNode('pit_1/1J')).toEqual({ kind: 'pit', id: '1/1J' });
    expect(classifyNode('line_1J-1')).toEqual({ kind: 'pipe', id: '1J-1' });
    expect(classifyNode('terrain_existing')).toEqual({ kind: 'existing', id: 'terrain_existing' });
    expect(classifyNode('surface_design')).toEqual({ kind: 'design', id: 'surface_design' });
    expect(classifyNode('future_buildings')).toEqual({ kind: 'buildings', id: 'future_buildings' });
    expect(classifyNode('future_landscape.001')).toEqual({ kind: 'landscape', id: 'future_landscape' });
  });

  it('uses a photo fit when that layer exists and ignores an empty one', () => {
    expect(parsePhotoFit({})).toBeNull();
    const fit = parsePhotoFit({ structures: [{ id: '1/1J', e: 1, n: 2 }], east: 3, north: 4, rotation: 0, scale: 1 });
    const moved = applyPhotoFit([pit('1/1J', 9, 9), pit('2/1J', 4, 5)], fit);
    expect(moved[0]).toMatchObject({ e: 1, n: 2 });
    expect(moved[1]).toMatchObject({ e: 4, n: 5 });
  });

  it('shows the Teviot book obverts for line 1J-1', () => {
    const book = applySurvey({ structures: {}, pipes: {} });
    const structures = locatedStructures(book.structures);
    const info = describePipe('1J-1', { book, structures, logs: [], photoMeta: {} });
    expect(infoValue(info!, 'Diameter')).toBe('300 mm');
    expect(infoValue(info!, 'Grade')).toBe('1.19%');
    expect(infoValue(info!, 'Length')).toBe('16.856 m');
    expect(infoValue(info!, 'Top of pipe vs existing ground at 1/1J')).toBe('+0.41 m above ground');
    expect(infoValue(info!, 'Top of pipe vs existing ground at 2/1J')).toBe('+0.56 m above ground');
  });

  it('fills a blank book row from the model and keeps a disagreement', () => {
    const info = describePipe('1J-1', context());
    const merged = mergeModelRecord(info!, {
      diameter_mm: 225,
      note: 'JSON says 225',
      assumed: '[]',
      obvert_max_above_existing_m: 0.564,
    });
    expect(infoValue(merged, 'Diameter')).toBe('300 mm');
    expect(infoValue(merged, 'Model diameter')).toBe('225 mm');
    expect(infoValue(merged, 'Model note')).toBe('JSON says 225');
    expect(infoValue(merged, 'Assumption')).toBe('');
    expect(merged.rows.some((row) => /price|cost|\$/i.test(row.label))).toBe(false);
  });

  it('points a job model path at the file named in the book', () => {
    const { book } = checkBook();
    expect(jobModelUrl(book, './')).toBeNull();
    const listed = { ...book, model: 'models/teviot-stormwater.glb' } as SurveyBook;
    expect(jobModelUrl(listed, './')).toBe('./models/teviot-stormwater.glb');
  });

  it('chooses a small aerial tile set around the site', () => {
    const span = chooseImageryZoom(152.98, -27.74, 153.0, -27.72);
    expect(tileCount(span)).toBeLessThanOrEqual(9);
    expect(span.zoom).toBeGreaterThanOrEqual(14);
    const north = imageryUv(152.99, -27.72, span);
    const south = imageryUv(152.99, -27.74, span);
    expect(north.v).toBeGreaterThan(south.v);
  });
});
