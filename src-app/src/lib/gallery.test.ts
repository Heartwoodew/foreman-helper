import { describe, expect, it } from 'vitest';
import { collectGallery, filterGallery, groupGallery, photoSummaryLine } from './gallery.ts';
import type { LogRecord, PhotoMeta } from './state.ts';

function record(extra: Partial<LogRecord> = {}): LogRecord {
  return {
    id: 'diary-1',
    date: '2026-12-08',
    notes: '',
    photoIds: ['work'],
    prestartPhotoIds: ['pre'],
    costingPhotoIds: ['cost'],
    pins: [{ photoId: 'work', structureId: '5/1A', e: 1, n: 2 }],
    ticks: {},
    fields: {},
    projectId: 'civcorp-greenbank',
    ...extra,
  };
}

const meta: Record<string, PhotoMeta> = {
  pre: {
    takenAt: '2026-12-08T04:00:00.000Z',
    timeSource: 'exif',
    geoSource: 'none',
    projectId: 'civcorp-greenbank',
    projectName: 'Teviot Rd',
    logId: 'diary',
    entryId: 'diary-1',
    entryLabel: 'Daily diary',
    kind: 'prestart',
    area: '',
    stampedId: 'pre-stamp',
  },
  work: {
    takenAt: '2026-12-08T05:15:00.000Z',
    timeSource: 'added',
    latitude: -27.739,
    longitude: 152.985,
    geoSource: 'device',
    projectId: 'civcorp-greenbank',
    projectName: 'Teviot Rd',
    logId: 'diary',
    entryId: 'diary-1',
    entryLabel: 'Daily diary',
    kind: 'work',
    area: '5/1A',
    stampedId: 'work-stamp',
  },
};

describe('photo gallery', () => {
  it('collects every slot on the day and groups newest first by pit', () => {
    const photos = collectGallery({ diary: [record()], pipe: [record({ id: 'pipe-1', photoIds: ['pipe-photo'], prestartPhotoIds: [], costingPhotoIds: [], pins: [], fields: { pipeId: 'SW-04' } })] }, meta, 'civcorp-greenbank');
    expect(photos.map((photo) => photo.id)).toEqual(['work', 'pre', 'pipe-photo', 'cost']);
    expect(photos[0]?.displayId).toBe('work-stamp');
    expect(photos[0]?.area).toBe('5/1A');
    expect(photos[0]?.placeLabel).toContain('152.98500°E');
    expect(photos.find((photo) => photo.id === 'cost')?.kind).toBe('costing');
    expect(photos.find((photo) => photo.id === 'pipe-photo')?.area).toBe('SW-04');
    const days = groupGallery(photos);
    expect(days.map((day) => day.date)).toEqual(['2026-12-08']);
    expect(days[0]?.areas.map((area) => area.area)).toEqual(['5/1A', 'SW-04', 'No work area']);
    expect(photoSummaryLine(photos[0]!).includes('stamped copy kept')).toBe(true);
  });

  it('filters by date, work area and photo type', () => {
    const photos = collectGallery({ diary: [record(), record({ id: 'older', date: '2026-12-01', photoIds: [], prestartPhotoIds: ['old'], costingPhotoIds: [] })] }, meta, 'civcorp-greenbank');
    expect(filterGallery(photos, { from: '2026-12-08', to: '2026-12-08', area: 'all', kind: 'prestart' }).map((photo) => photo.id)).toEqual(['pre']);
    expect(filterGallery(photos, { from: '', to: '', area: '5/1A', kind: 'all' }).map((photo) => photo.id)).toEqual(['work']);
  });
});
