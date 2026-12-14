import { describe, expect, it } from 'vitest';
import { mergeAppState } from './merge.ts';
import { DEFAULT_PROJECT_ID, GREENBANK_PROJECT_ID, healStoredState, seedProjects } from './projects.ts';
import { emptyState, normaliseState, type AppState, type LogRecord, type PhotoMeta } from './state.ts';

/** Open stored records whose project was already merged. This does not merge anything new. */
function openMerged(state: AppState, sourceId = DEFAULT_PROJECT_ID, targetId = GREENBANK_PROJECT_ID): AppState {
  return normaliseState({
    ...state,
    removedProjects: [...state.removedProjects, { id: sourceId, into: targetId }],
  });
}

function entry(id: string, projectId: string, extra: Partial<LogRecord> = {}): LogRecord {
  return {
    id,
    date: extra.date ?? '2026-12-07',
    notes: extra.notes ?? '',
    photoIds: extra.photoIds ?? [],
    prestartPhotoIds: extra.prestartPhotoIds,
    costingPhotoIds: extra.costingPhotoIds,
    pins: extra.pins,
    work: extra.work,
    ticks: extra.ticks ?? {},
    fields: extra.fields ?? {},
    projectId,
  };
}

function photo(projectId: string, projectName: string): PhotoMeta {
  return {
    takenAt: '2026-12-07T01:00:00.000Z',
    timeSource: 'exif',
    latitude: -27.74,
    longitude: 153.21,
    geoSource: 'exif',
    projectId,
    projectName,
    logId: 'diary',
    entryId: 'yatala-day',
    entryLabel: 'Daily diary',
    kind: 'work',
    area: 'Pad',
    stampedId: 'stamp-yatala',
  };
}

function bothProjects(): AppState {
  const state = emptyState();
  state.logs.diary = [
    entry('teviot-day', GREENBANK_PROJECT_ID, {
      notes: 'Fine',
      photoIds: ['teviot-photo'],
      ticks: { ppe: true },
      fields: { weather: 'Fine', lime: '12' },
      pins: [{ photoId: 'teviot-photo', structureId: '1/1A', e: 10, n: 20 }],
    }),
    entry('yatala-day', DEFAULT_PROJECT_ID, {
      notes: 'Rain at 14:00',
      photoIds: ['yatala-photo'],
      costingPhotoIds: ['cost-photo'],
      ticks: { plant: true },
      fields: { weather: 'Rain', lime: '4', chainage: '48' },
      pins: [{ photoId: 'yatala-photo', structureId: '2/1A', e: 11, n: 21 }],
      work: { lineIds: ['1A'], structureIds: ['2/1A'], status: 'laid', box: { e: 100, n: 200, w: 8, h: 4 } },
    }),
    entry('yatala-only', DEFAULT_PROJECT_ID, {
      date: '2026-12-06',
      notes: 'Yesterday on Yatala',
      photoIds: ['yesterday'],
    }),
  ];
  state.logs.prestart = [entry('pre-y', DEFAULT_PROJECT_ID, { date: '2026-12-07', ticks: { harness: true }, notes: 'Prestart on Yatala' })];
  state.logs.pipe = [entry('pipe-t', GREENBANK_PROJECT_ID, { date: '2026-12-05', notes: 'Teviot pipe', fields: { lot: '3' } })];
  state.hours = [{ id: 'h1', date: '2026-12-07', name: 'Excavator', kind: 'plant', hours: 6, notes: 'Shared tally' }];
  state.surveyEdits = { structures: { '1/1A': { invert: '12.4' } }, pipes: {} };
  state.photoMeta = {
    'yatala-photo': photo(DEFAULT_PROJECT_ID, 'Yatala'),
    'teviot-photo': photo(GREENBANK_PROJECT_ID, 'Teviot Rd'),
  };
  state.currentProjectId = DEFAULT_PROJECT_ID;
  return state;
}

describe('previously merged projects still open', () => {
  it('shows the source records on the project they were merged into', () => {
    const merged = openMerged(bothProjects());
    expect(merged.projects.map((project) => project.id)).toEqual([GREENBANK_PROJECT_ID]);
    expect(merged.currentProjectId).toBe(GREENBANK_PROJECT_ID);
    expect(merged.removedProjects).toEqual([{ id: DEFAULT_PROJECT_ID, into: GREENBANK_PROJECT_ID }]);
    expect(merged.logs.diary.find((row) => row.id === 'yatala-only')).toMatchObject({
      projectId: GREENBANK_PROJECT_ID,
      notes: 'Yesterday on Yatala',
      photoIds: ['yesterday'],
    });
    expect(merged.logs.prestart[0]).toMatchObject({
      projectId: GREENBANK_PROJECT_ID,
      notes: 'Prestart on Yatala',
      ticks: { harness: true },
    });
    expect(merged.logs.pipe[0]).toMatchObject({ id: 'pipe-t', projectId: GREENBANK_PROJECT_ID, fields: { lot: '3' } });
    expect(merged.photoMeta['yatala-photo']).toMatchObject({
      projectId: GREENBANK_PROJECT_ID,
      projectName: 'Teviot Rd',
      stampedId: 'stamp-yatala',
      latitude: -27.74,
    });
    expect(merged.hours).toEqual(bothProjects().hours);
    expect(merged.surveyEdits.structures['1/1A']).toEqual({ invert: '12.4' });
  });

  it('combines the same day without dropping notes, photos, ticks, quantities or the map mark', () => {
    const merged = openMerged(bothProjects());
    const day = merged.logs.diary.filter((row) => row.date === '2026-12-07');
    expect(day).toHaveLength(1);
    expect(day[0]).toMatchObject({
      id: 'teviot-day',
      projectId: GREENBANK_PROJECT_ID,
      notes: 'Fine\nRain at 14:00',
      photoIds: ['teviot-photo', 'yatala-photo'],
      costingPhotoIds: ['cost-photo'],
      ticks: { ppe: true, plant: true },
      fields: { weather: 'Fine\nRain', lime: '12\n4', chainage: '48' },
    });
    expect(day[0]?.pins?.map((pin) => pin.photoId)).toEqual(['teviot-photo', 'yatala-photo']);
    expect(day[0]?.work).toMatchObject({
      lineIds: ['1A'],
      structureIds: ['2/1A'],
      status: 'laid',
      box: { e: 100, n: 200, w: 8, h: 4 },
    });
  });

  it('keeps both map areas when the same day already has a different box', () => {
    const state = bothProjects();
    state.logs.diary[0] = {
      ...state.logs.diary[0],
      work: { lineIds: ['1B'], structureIds: [], status: 'excavated', box: { e: 1, n: 2, w: 3, h: 4 } },
    };
    const merged = openMerged(state);
    const day = merged.logs.diary.filter((row) => row.date === '2026-12-07');
    expect(day).toHaveLength(2);
    expect(day.map((row) => row.work?.box)).toEqual([
      { e: 1, n: 2, w: 3, h: 4 },
      { e: 100, n: 200, w: 8, h: 4 },
    ]);
    expect(day.every((row) => row.projectId === GREENBANK_PROJECT_ID)).toBe(true);
  });

  it('ignores a tombstone that points a project at itself', () => {
    const opened = normaliseState({
      ...bothProjects(),
      removedProjects: [{ id: DEFAULT_PROJECT_ID, into: DEFAULT_PROJECT_ID }],
    });
    expect(opened.projects.map((project) => project.id)).toEqual([DEFAULT_PROJECT_ID, GREENBANK_PROJECT_ID]);
    expect(opened.removedProjects).toEqual([]);
    expect(opened.logs.diary.find((row) => row.id === 'yatala-only')?.projectId).toBe(DEFAULT_PROJECT_ID);
  });
});

describe('merged projects stay merged across sync', () => {
  it('does not let mergeAppState or the project mirror bring the removed project back', () => {
    const phone = bothProjects();
    const merged = openMerged(phone);
    const stale = bothProjects();
    stale.logs.diary.push(
      entry('later', DEFAULT_PROJECT_ID, { date: '2026-12-08', notes: 'Still filed on Yatala', photoIds: ['later-photo'] }),
    );
    const synced = mergeAppState(merged, stale);
    expect(synced.projects.some((project) => project.id === DEFAULT_PROJECT_ID)).toBe(false);
    expect(synced.removedProjects).toEqual([{ id: DEFAULT_PROJECT_ID, into: GREENBANK_PROJECT_ID }]);
    expect(synced.currentProjectId).toBe(GREENBANK_PROJECT_ID);
    const later = synced.logs.diary.find((row) => row.id === 'later');
    expect(later).toMatchObject({ projectId: GREENBANK_PROJECT_ID, notes: 'Still filed on Yatala', photoIds: ['later-photo'] });
    const day = synced.logs.diary.filter((row) => row.date === '2026-12-07');
    expect(day).toHaveLength(1);
    expect(day[0]?.notes).toContain('Fine');
    expect(day[0]?.notes).toContain('Rain at 14:00');
    expect(day[0]?.photoIds).toEqual(expect.arrayContaining(['teviot-photo', 'yatala-photo']));

    const mirror = seedProjects();
    const healed = healStoredState(synced, mirror);
    const healedState = normaliseState(healed);
    expect(healedState.projects.some((project) => project.id === DEFAULT_PROJECT_ID)).toBe(false);
    expect(healedState.logs.diary.find((row) => row.id === 'later')?.projectId).toBe(GREENBANK_PROJECT_ID);
  });

  it('follows a chain of tombstones onto the project that remains', () => {
    const state = normaliseState({
      ...emptyState(),
      projects: seedProjects(),
      logs: { diary: [entry('moved', 'pad-9', { notes: 'From the old site' })] },
      removedProjects: [
        { id: 'pad-9', into: DEFAULT_PROJECT_ID },
        { id: DEFAULT_PROJECT_ID, into: GREENBANK_PROJECT_ID },
      ],
    });
    expect(state.projects.map((project) => project.id)).toEqual([GREENBANK_PROJECT_ID]);
    expect(state.logs.diary[0]).toMatchObject({ projectId: GREENBANK_PROJECT_ID, notes: 'From the old site' });
  });
});
