import { describe, expect, it } from 'vitest';
import { orientedTeviot, pinsForPhotos, teviotLayers } from './georef.ts';
import { photoFixFromReading } from './photolocate.ts';
import { localToWgs } from './mga.ts';
import type { PhotoMeta } from './state.ts';

describe('Teviot layers on the Trimble grid', () => {
  it('places the rectified plans and leaves the flow spreader off the map', () => {
    const layers = teviotLayers();
    const byId = new Map(layers.map((layer) => [layer.id, layer]));
    for (const id of ['stormwater-layout', 'esc-plan', 'sewer-plan', 'water-plan', 'catchment-major', 'catchment-minor', 'earthworks-plan', 'site-topdown', 'satellite']) {
      expect(byId.get(id)?.placed, id).toBe(true);
      expect(byId.get(id)?.rotationDeg).toBe(0);
      expect(byId.get(id)?.scale).toBe(1);
    }
    expect(byId.get('flow-spreader')?.placed).toBe(false);
    expect(byId.get('sewer-plan')?.note).toMatch(/3–5 m/);
    expect(byId.get('water-plan')?.note).toMatch(/3–5 m/);
  });

  it('draws Greenbank line 1J-1 from the OPW-C-432 coordinates already in the book', () => {
    const { placed, missing } = orientedTeviot();
    const pipe = placed.find((item) => item.id === '1J-1');
    expect(pipe).toMatchObject({
      line: '1J',
      from: '1/1J',
      to: '2/1J',
      diameter: 300,
      material: 'PP SN8',
      grade: 1.19,
      length: 16.856,
      source: 'OPW-C-432',
    });
    expect(pipe?.fromE).toBeCloseTo(8706.8, 1);
    expect(pipe?.fromN).toBeCloseTo(32282.6, 1);
    expect(pipe?.toE).toBeCloseTo(8690.3, 1);
    expect(pipe?.toN).toBeCloseTo(32285.5, 1);
    expect(pipe?.gridMetres).toBeGreaterThan(16);
    expect(pipe?.gridMetres).toBeLessThan(18);
    expect(missing.some((item) => item.id === '1J-1')).toBe(false);
    expect(missing.every((item) => item.reason.length > 0)).toBe(true);
  });
});

describe('photo pins', () => {
  it('puts an EXIF position on the map and tags the nearest pit', () => {
    const wgs = localToWgs(8706.8, 32282.6);
    const fix = photoFixFromReading({ latitude: wgs.latitude, longitude: wgs.longitude, accuracy: 4 });
    const meta: PhotoMeta = {
      takenAt: '2026-12-14T00:00:00.000Z',
      timeSource: 'exif',
      latitude: wgs.latitude,
      longitude: wgs.longitude,
      geoSource: 'exif',
      projectId: 'greenbank',
      projectName: 'Teviot',
      logId: 'diary',
      entryId: 'today',
      entryLabel: 'Daily diary',
      kind: 'work',
      area: '',
      stampedId: '',
      fix,
    };
    const { placed } = orientedTeviot();
    expect(placed.length).toBeGreaterThan(0);
    const untagged = pinsForPhotos([{ id: 'shot-1', meta }], [], []);
    expect(untagged[0]?.tag).toBe('');
    expect(untagged[0]?.photoId).toBe('shot-1');
    const structures = [
      { id: '1/1J', line: '1J', type: 'Field inlet', size: '', e: 8706.8, n: 32282.6, surface: null, invert: null, chainage: 0, source: 'OPW-C-432', verified: true },
    ];
    const pipes = [
      { id: '1J-1', line: '1J', from: '1/1J', to: '2/1J', diameter: 300, material: 'PP SN8', grade: 1.19, length: 16.856, source: 'OPW-C-432', verified: true },
    ];
    const pins = pinsForPhotos([{ id: 'shot-1', meta }], structures, pipes);
    expect(pins[0]?.e).toBeCloseTo(8706.8, 0);
    expect(pins[0]?.tag).toMatch(/1\/1J/);
    const blank = pinsForPhotos([{ id: 'shot-2', meta: { ...meta, geoSource: 'none', fix: undefined, latitude: undefined, longitude: undefined } }], structures, pipes);
    expect(blank).toEqual([]);
  });

  it('keeps a GPS pin on its lat/lon when the stored grid point is the old setout', () => {
    const wgs = localToWgs(8706.8, 32282.6);
    const meta: PhotoMeta = {
      takenAt: '2026-12-14T00:00:00.000Z',
      timeSource: 'exif',
      latitude: wgs.latitude,
      longitude: wgs.longitude,
      geoSource: 'exif',
      projectId: 'greenbank',
      projectName: 'Teviot',
      logId: 'diary',
      entryId: 'today',
      entryLabel: 'Daily diary',
      kind: 'work',
      area: '',
      stampedId: '',
      fix: { localE: 8706.186, localN: 32247.782, choice: 'auto', accuracy: 5 },
    };
    const structures = [
      { id: '1/1J', line: '1J', type: 'Field inlet', size: '', e: 8706.8, n: 32282.6, surface: null, invert: null, chainage: 0, source: 'OPW-C-432', verified: true },
    ];
    const pins = pinsForPhotos([{ id: 'shot', meta }], structures, []);
    expect(pins[0]?.gps).toBe(true);
    expect(pins[0]?.offsite).toBe(false);
    expect(pins[0]?.n).toBeCloseTo(32282.6, 0);
    expect(pins[0]?.n).not.toBeCloseTo(32247.782, 0);
  });

  it('sits a tagged pin with no GPS on the fitted pit', () => {
    const meta: PhotoMeta = {
      takenAt: '2026-12-14T00:00:00.000Z',
      timeSource: 'added',
      geoSource: 'device',
      projectId: 'greenbank',
      projectName: 'Teviot',
      logId: 'diary',
      entryId: 'today',
      entryLabel: 'Daily diary',
      kind: 'work',
      area: '',
      stampedId: '',
      fix: { localE: 8706.186, localN: 32247.782, choice: 'confirmed', confirmed: { kind: 'pit', pitId: '1/1J' } },
    };
    const structures = [
      { id: '1/1J', line: '1J', type: 'Field inlet', size: '', e: 8706.8, n: 32282.6, surface: null, invert: null, chainage: 0, source: 'OPW-C-432', verified: true },
    ];
    const pins = pinsForPhotos([{ id: 'shot', meta }], structures, []);
    expect(pins[0]?.gps).toBe(false);
    expect(pins[0]?.e).toBeCloseTo(8706.8, 1);
    expect(pins[0]?.n).toBeCloseTo(32282.6, 1);
    expect(pins[0]?.tag).toMatch(/1\/1J/);
  });

  it('flags a phone GPS point south of Anderson Dr and does not move it onto the pipes', () => {
    const wgs = localToWgs(8700, 32100);
    const meta: PhotoMeta = {
      takenAt: '2026-12-14T00:00:00.000Z',
      timeSource: 'exif',
      latitude: wgs.latitude,
      longitude: wgs.longitude,
      geoSource: 'exif',
      projectId: 'greenbank',
      projectName: 'Teviot',
      logId: 'diary',
      entryId: 'today',
      entryLabel: 'Daily diary',
      kind: 'work',
      area: '',
      stampedId: '',
      fix: photoFixFromReading({ latitude: wgs.latitude, longitude: wgs.longitude, accuracy: 13 }),
    };
    const structures = [
      { id: '1/1J', line: '1J', type: 'Field inlet', size: '', e: 8706.8, n: 32282.6, surface: null, invert: null, chainage: 0, source: 'OPW-C-432', verified: true },
    ];
    const pins = pinsForPhotos([{ id: 'shot', meta }], structures, []);
    expect(pins[0]?.offsite).toBe(true);
    expect(pins[0]?.gps).toBe(true);
    expect(pins[0]?.n).toBeCloseTo(32100, 0);
    expect(pins[0]?.tag).toBe('');
  });
});
