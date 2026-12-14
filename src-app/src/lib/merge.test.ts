import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT_ID } from './projects.ts';
import { emptyState, normaliseState, type AppState, type LogRecord } from './state.ts';
import {
  CLOUD_PHOTO_BYTES,
  googleSignInUsesRedirect,
  hasLocalWork,
  mergeAppState,
  mergeWeatherPlace,
  photoFitsInCloud,
  syncStart,
} from './merge.ts';
import type { SavedPlace } from './weather.ts';

function diary(id: string, notes: string, extra: Partial<LogRecord> = {}): LogRecord {
  return {
    id,
    date: extra.date ?? '2026-12-02',
    notes,
    photoIds: extra.photoIds ?? [],
    ticks: extra.ticks ?? {},
    fields: extra.fields ?? { weather: notes },
    projectId: extra.projectId ?? DEFAULT_PROJECT_ID,
  };
}

function withDiary(state: AppState, ...rows: LogRecord[]): AppState {
  return { ...state, logs: { ...state.logs, diary: rows } };
}

describe('prestart tags', () => {
  it('keeps a from-prestart flag and drops a price that was stored on the row', () => {
    const state = normaliseState({
      logs: {
        diary: [
          {
            id: 'd',
            date: '2026-12-10',
            notes: '',
            photoIds: [],
            ticks: {},
            fields: {},
            projectId: 'civcorp-greenbank',
            attendance: [
              { id: 'x', name: 'Chris P', kind: 'crew', onSite: true, hours: '', notes: '', fromPrestart: true, check: true, payRate: '65' },
            ],
          },
        ],
      },
    });
    const row = state.logs.diary[0]?.attendance?.[0];
    expect(row).toMatchObject({ name: 'Chris P', fromPrestart: true, check: true });
    expect(row).not.toHaveProperty('payRate');
  });
});

describe('local work', () => {
  it('ignores a fresh phone and treats records as work', () => {
    expect(hasLocalWork(emptyState())).toBe(false);
    const themed = emptyState();
    themed.settings.theme = 'dark';
    expect(hasLocalWork(themed)).toBe(false);
    expect(hasLocalWork(withDiary(emptyState(), diary('a', 'Rain at 14:00')))).toBe(true);
    const named = emptyState();
    named.settings.name = 'Sam';
    expect(hasLocalWork(named)).toBe(true);
    const quiz = emptyState();
    quiz.quiz.byTopic.dewatering = { correct: 1, wrong: 0 };
    expect(hasLocalWork(quiz)).toBe(true);
  });
});

describe('merge app state', () => {
  it('unions logs, keeps both notes, and does not drop a tick or a photo', () => {
    const local = withDiary(emptyState(), diary('same', 'Rain at 14:00', { ticks: { wet: true }, photoIds: ['local-photo'], date: '2026-12-02' }), diary('phone-only', 'Prestart', { date: '2026-12-01' }));
    const cloud = withDiary(emptyState(), diary('same', 'Fine morning', { ticks: { ppe: true }, photoIds: ['cloud-photo'], fields: { weather: 'Fine' }, date: '2026-12-03' }), diary('account-only', 'Hold point', { date: '2026-12-04' }));
    const merged = mergeAppState(local, cloud);
    const same = merged.logs.diary.find((row) => row.id === 'same');
    expect(same?.notes).toContain('Fine morning');
    expect(same?.notes).toContain('Rain at 14:00');
    expect(same?.ticks).toEqual({ wet: true, ppe: true });
    expect(same?.photoIds.sort()).toEqual(['cloud-photo', 'local-photo']);
    expect(same?.fields.weather).toContain('Fine');
    expect(same?.fields.weather).toContain('Rain at 14:00');
    expect(same?.date).toBe('2026-12-03');
    expect(merged.logs.diary.map((row) => row.id).sort()).toEqual(['account-only', 'phone-only', 'same']);
  });

  it('adds quiz counts and unions hours', () => {
    const local = emptyState();
    local.quiz.byCard['q1'] = { correct: 2, wrong: 1 };
    local.hours = [{ id: 'h1', date: '2026-12-02', name: 'Excavator', kind: 'plant', hours: 4, notes: 'Wet pad' }];
    const cloud = emptyState();
    cloud.quiz.byCard['q1'] = { correct: 3, wrong: 0 };
    cloud.quiz.byTopic.pipes = { correct: 1, wrong: 2 };
    cloud.hours = [
      { id: 'h1', date: '2026-12-01', name: 'Excavator', kind: 'plant', hours: 6, notes: '' },
      { id: 'h2', date: '2026-12-03', name: 'Crew', kind: 'crew', hours: 8, notes: '' },
    ];
    const merged = mergeAppState(local, cloud);
    expect(merged.quiz.byCard['q1']).toEqual({ correct: 5, wrong: 1 });
    expect(merged.quiz.byTopic.pipes).toEqual({ correct: 1, wrong: 2 });
    expect(merged.hours.find((row) => row.id === 'h1')?.hours).toBe(6);
    expect(merged.hours.find((row) => row.id === 'h1')?.notes).toBe('Wet pad');
    expect(merged.hours.map((row) => row.id).sort()).toEqual(['h1', 'h2']);
  });

  it('ignores a first-week checklist saved on an older phone', () => {
    const local = normaliseState({ firstWeek: { drawings: true, walk: false, bad: 'x' } });
    const cloud = normaliseState({ firstWeek: null, hours: [{ id: 'h9', date: '2026-12-02', name: 'Crew', kind: 'crew', hours: 2, notes: '' }] });
    expect(local).not.toHaveProperty('firstWeek');
    expect(cloud).not.toHaveProperty('firstWeek');
    expect(hasLocalWork(local)).toBe(false);
    const merged = mergeAppState(local, cloud);
    expect(merged).not.toHaveProperty('firstWeek');
    expect(merged.hours.map((row) => row.id)).toEqual(['h9']);
  });

  it('keeps a custom name, a dark theme, and the later hold day', () => {
    const local = emptyState();
    local.settings = { theme: 'dark', name: 'Samantha Daly' };
    local.holdToday = { date: '2026-12-01', ticks: { pipes: true } };
    local.toolboxDate = '2026-12-01';
    local.toolboxId = 'old';
    const cloud = emptyState();
    cloud.settings = { theme: 'site', name: 'Sam' };
    cloud.holdToday = { date: '2026-12-02', ticks: { lime: true } };
    cloud.toolboxDate = '2026-12-03';
    cloud.toolboxId = 'new';
    const merged = mergeAppState(local, cloud);
    expect(merged.settings.theme).toBe('dark');
    expect(emptyState().settings.theme).toBe('earth');
    expect(normaliseState({ settings: { theme: 'light' } }).settings.theme).toBe('earth');
    expect(normaliseState({ settings: { theme: 'site' } }).settings.theme).toBe('site');
    const savedSite = emptyState();
    savedSite.settings.theme = 'site';
    expect(mergeAppState(savedSite, emptyState()).settings.theme).toBe('site');
    expect(mergeAppState(emptyState(), savedSite).settings.theme).toBe('site');
    expect(merged.settings.name).toBe('Samantha Daly');
    expect(mergeAppState(emptyState(), cloud).settings.name).toBe('Sam');
    expect(merged.holdToday).toEqual({ date: '2026-12-02', ticks: { lime: true } });
    expect(merged.toolboxDate).toBe('2026-12-03');
    expect(merged.toolboxId).toBe('new');

    const sameDay = mergeAppState(
      { ...emptyState(), holdToday: { date: '2026-12-02', ticks: { pipes: true } } },
      { ...emptyState(), holdToday: { date: '2026-12-02', ticks: { lime: false } } },
    );
    expect(sameDay.holdToday.ticks).toEqual({ pipes: true, lime: false });
  });

  it('returns the other side unchanged when one side is empty', () => {
    const local = withDiary(emptyState(), diary('a', 'Only phone'));
    expect(mergeAppState(local, emptyState()).logs.diary).toHaveLength(1);
    expect(mergeAppState(emptyState(), local).logs.diary[0]?.notes).toBe('Only phone');
  });
});

describe('sync start and weather place', () => {
  it('offers once, and shows the account when it already has records', () => {
    const phone = withDiary(emptyState(), diary('a', 'Phone'));
    const account = withDiary(emptyState(), diary('b', 'Account'));
    expect(syncStart(phone, account, null)).toEqual({ mode: 'account', offer: true });
    expect(syncStart(phone, emptyState(), null)).toEqual({ mode: 'device', offer: true });
    expect(syncStart(phone, account, 'yes')).toEqual({ mode: 'account', offer: false });
    expect(syncStart(phone, emptyState(), 'no')).toEqual({ mode: 'device', offer: false });
    expect(syncStart(emptyState(), account, null)).toEqual({ mode: 'account', offer: false });
  });

  it('keeps this phone’s place when both sides have one', () => {
    const local: SavedPlace = { name: 'Yatala, Queensland', latitude: -27.7, longitude: 153.2, source: 'search' };
    const cloud: SavedPlace = { name: 'Beenleigh, Queensland', latitude: -27.71, longitude: 153.2, source: 'gps' };
    expect(mergeWeatherPlace(local, cloud)).toEqual(local);
    expect(mergeWeatherPlace(null, cloud)).toEqual(cloud);
    expect(mergeWeatherPlace(null, null)).toBeNull();
  });
});

describe('photo size', () => {
  it('allows a photo up to 700 KB', () => {
    expect(CLOUD_PHOTO_BYTES).toBe(700 * 1024);
    expect(photoFitsInCloud(CLOUD_PHOTO_BYTES)).toBe(true);
    expect(photoFitsInCloud(CLOUD_PHOTO_BYTES + 1)).toBe(false);
    expect(photoFitsInCloud(0)).toBe(true);
    expect(photoFitsInCloud(Number.NaN)).toBe(false);
  });
});

describe('google redirect', () => {
  it('uses redirect only for an iOS home-screen app', () => {
    expect(googleSignInUsesRedirect({ userAgent: 'iPhone', standalone: true })).toBe(true);
    expect(googleSignInUsesRedirect({ userAgent: 'iPhone', standalone: false })).toBe(false);
    expect(googleSignInUsesRedirect({ userAgent: 'Android', standalone: true })).toBe(false);
    expect(
      googleSignInUsesRedirect({ userAgent: 'Mozilla', platform: 'MacIntel', maxTouchPoints: 5, standalone: true }),
    ).toBe(true);
  });
});
