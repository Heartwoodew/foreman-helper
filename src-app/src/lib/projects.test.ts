import { describe, expect, it } from 'vitest';
import { emptyState, normaliseState, type LogRecord } from './state.ts';
import { mergeAppState } from './merge.ts';
import {
  DEFAULT_PROJECT_ID,
  GREENBANK_PROJECT_ID,
  healStoredState,
  pickPlace,
  planWeatherPin,
  preferProjectId,
  projectLabel,
  projectsAreWork,
  searchPhrases,
  seedProjects,
  type WeatherPin,
} from './projects.ts';
import type { PlaceHit } from './weather.ts';

function legacyDiary(id: string, notes: string, projectId?: string): LogRecord {
  const row: LogRecord = {
    id,
    date: '2026-12-01',
    notes,
    photoIds: ['pit-photo'],
    ticks: { ppe: true },
    fields: { weather: notes },
    projectId: projectId ?? '',
  };
  if (!projectId) delete (row as { projectId?: string }).projectId;
  return row;
}

describe('project migration', () => {
  it('files old logs under Civcorp · Yatala and keeps every record', () => {
    const diary = legacyDiary('d1', 'Rain at 14:00');
    const pipe = { ...legacyDiary('p1', 'Lot 4'), date: '2026-12-02', fields: { lot: '4' } };
    delete (pipe as { projectId?: string }).projectId;
    const raw = {
      settings: { theme: 'dark', name: 'Alex Daly' },
      logs: { diary: [diary], pipe: [pipe], prestart: [] },
      hours: [{ id: 'h1', date: '2026-12-01', name: 'Excavator', kind: 'plant', hours: 6, notes: 'Wet pad' }],
    };
    const state = normaliseState(raw);
    expect(state.logs.diary).toHaveLength(1);
    expect(state.logs.pipe).toHaveLength(1);
    expect(state.logs.diary[0]).toMatchObject({
      id: 'd1',
      notes: 'Rain at 14:00',
      photoIds: ['pit-photo'],
      projectId: GREENBANK_PROJECT_ID,
      ticks: { ppe: true },
    });
    expect(state.logs.pipe[0]?.projectId).toBe(GREENBANK_PROJECT_ID);
    expect(state.logs.pipe[0]?.fields.lot).toBe('4');
    expect(state.hours).toHaveLength(1);
    expect(state.settings).toEqual({ theme: 'dark', name: 'Alex Daly' });
    expect(state.projects.map((project) => project.id)).toEqual([DEFAULT_PROJECT_ID, GREENBANK_PROJECT_ID]);
    expect(projectLabel(state.projects[0])).toBe('Civcorp · Yatala');
    expect(state.currentProjectId).toBe(GREENBANK_PROJECT_ID);
    expect(projectsAreWork(state.projects)).toBe(false);
  });

  it('does not move a log that already names a project, and does not drop that project', () => {
    const raw = {
      projects: [
        {
          id: 'pad-9',
          name: 'Pad 9',
          client: 'Civcorp',
          place: 'Beenleigh',
          number: 'P9',
          archived: true,
          latitude: -27.71,
          longitude: 153.2,
        },
      ],
      logs: {
        diary: [legacyDiary('kept', 'Hold point', 'pad-9'), legacyDiary('old', 'No project yet')],
      },
    };
    const state = normaliseState(raw);
    expect(state.logs.diary.map((row) => row.id)).toEqual(['kept', 'old']);
    expect(state.logs.diary.find((row) => row.id === 'kept')?.projectId).toBe('pad-9');
    expect(state.logs.diary.find((row) => row.id === 'old')?.projectId).toBe(GREENBANK_PROJECT_ID);
    const pad = state.projects.find((project) => project.id === 'pad-9');
    expect(pad).toMatchObject({ name: 'Pad 9', client: 'Civcorp', archived: true, number: 'P9' });
    expect(state.projects.some((project) => project.id === GREENBANK_PROJECT_ID)).toBe(true);
    expect(state.projects.filter((project) => project.id === 'pad-9')).toHaveLength(1);
  });

  it('is stable when run twice and still ignores an untouched seed list', () => {
    const once = normaliseState({ logs: { diary: [legacyDiary('d1', 'Rain')] } });
    const twice = normaliseState(once);
    expect(twice.logs.diary).toEqual(once.logs.diary);
    expect(twice.projects).toEqual(once.projects);
    expect(projectsAreWork(emptyState().projects)).toBe(false);
    const renamed = emptyState();
    renamed.projects = renamed.projects.map((project) => (project.id === GREENBANK_PROJECT_ID ? { ...project, number: '24-118' } : project));
    expect(projectsAreWork(renamed.projects)).toBe(true);
  });

  it('puts a mirrored project back when an older save dropped the list', () => {
    const mirrored = [{ id: 'pad-9', name: 'Pad 9', client: 'Civcorp', place: 'Beenleigh', number: 'P9', archived: false }];
    const healed = healStoredState({ logs: { diary: [{ id: 'd1' }] } }, mirrored);
    const state = normaliseState(healed);
    expect(state.projects.some((project) => project.id === 'pad-9' && project.name === 'Pad 9')).toBe(true);
    const kept = healStoredState({ projects: seedProjects() }, mirrored);
    const merged = normaliseState(kept);
    expect(merged.projects.filter((project) => project.id === 'pad-9')).toHaveLength(1);
    expect(merged.projects.filter((project) => project.id === DEFAULT_PROJECT_ID)).toHaveLength(1);
  });
});

describe('project merge and place search', () => {
  it('keeps the specific project when the other copy only has the default', () => {
    expect(preferProjectId(GREENBANK_PROJECT_ID, DEFAULT_PROJECT_ID)).toBe(GREENBANK_PROJECT_ID);
    expect(preferProjectId(DEFAULT_PROJECT_ID, 'pad-9')).toBe('pad-9');
    expect(preferProjectId('pad-9', 'pad-8')).toBe('pad-9');
    const local = emptyState();
    local.logs.diary = [
      {
        id: 'a',
        date: '2026-12-02',
        notes: 'Phone',
        photoIds: [],
        ticks: {},
        fields: { weather: 'Phone' },
        projectId: GREENBANK_PROJECT_ID,
      },
    ];
    const cloud = emptyState();
    cloud.logs.diary = [
      {
        id: 'a',
        date: '2026-12-02',
        notes: 'Account',
        photoIds: [],
        ticks: {},
        fields: { weather: 'Account' },
        projectId: DEFAULT_PROJECT_ID,
      },
      {
        id: 'b',
        date: '2026-12-03',
        notes: 'Cloud only',
        photoIds: [],
        ticks: {},
        fields: {},
        projectId: DEFAULT_PROJECT_ID,
      },
    ];
    const merged = mergeAppState(local, cloud);
    expect(merged.logs.diary).toHaveLength(2);
    expect(merged.logs.diary.find((row) => row.id === 'a')?.projectId).toBe(GREENBANK_PROJECT_ID);
    expect(merged.logs.diary.find((row) => row.id === 'a')?.notes).toContain('Phone');
    expect(merged.logs.diary.find((row) => row.id === 'b')?.notes).toBe('Cloud only');
  });

  it('does not keep another project’s forecast when this project has no site', () => {
    const beenleigh = JSON.stringify({ name: 'Beenleigh, Queensland', latitude: -27.71, longitude: 153.2, source: 'search' });
    const greenbank = { name: '142 Teviot Rd, Greenbank', latitude: -27.73941, longitude: 152.98461, source: 'search' as const };
    const blank: WeatherPin = { saved: null, manual: null, applied: null, forecast: null };
    const applied = planWeatherPin({ ...blank, saved: beenleigh }, greenbank);
    expect(applied.manual).toBe(beenleigh);
    expect(applied.saved).toContain('Greenbank');
    const back = planWeatherPin(applied, null);
    expect(back.saved).toBe(beenleigh);
    expect(back.applied).toBeNull();

    const onlyProject = planWeatherPin(blank, greenbank);
    const cleared = planWeatherPin({ ...onlyProject, forecast: '{"place":true}' }, null);
    expect(cleared.saved).toBeNull();
    expect(cleared.forecast).toBeNull();
    expect(cleared.applied).toBeNull();
  });

  it('prefers Queensland when a place name is shared with another state', () => {
    const hits: PlaceHit[] = [
      { id: 1, name: 'Greenbank', label: 'Greenbank, Hilltops, New South Wales', latitude: -34.17, longitude: 148.1 },
      { id: 2, name: 'Greenbank', label: 'Greenbank, Logan, Queensland', latitude: -27.72, longitude: 152.98 },
    ];
    expect(pickPlace(hits, 'Greenbank')?.label).toContain('Queensland');
    expect(pickPlace(hits, 'Greenbank, New South Wales')?.label).toContain('New South Wales');
    expect(searchPhrases('142 Teviot Rd, Greenbank')).toEqual(['142 Teviot Rd, Greenbank', 'Greenbank', 'Teviot Rd Greenbank']);
  });

  it('keeps an optional log email and restores one an older save dropped', () => {
    const withEmail = normaliseState({
      projects: [
        {
          id: 'pad-9',
          name: 'Pad 9',
          client: 'Civcorp',
          place: '',
          number: '',
          archived: false,
          reportTo: '  alex@civcorp.example  ',
        },
      ],
    });
    expect(withEmail.projects.find((item) => item.id === 'pad-9')?.reportTo).toBe('alex@civcorp.example');
    const legacy = normaliseState({ logs: { diary: [legacyDiary('d1', 'Rain')] } });
    expect(legacy.projects.every((item) => item.reportTo === '')).toBe(true);
    const local = emptyState();
    const cloud = emptyState();
    cloud.projects = cloud.projects.map((item) => (item.id === DEFAULT_PROJECT_ID ? { ...item, reportTo: 'site@civcorp.example' } : item));
    expect(mergeAppState(local, cloud).projects.find((item) => item.id === DEFAULT_PROJECT_ID)?.reportTo).toBe('site@civcorp.example');
    const healed = normaliseState(
      healStoredState({ projects: seedProjects() }, [
        { id: DEFAULT_PROJECT_ID, name: 'Yatala', client: 'Civcorp', reportTo: 'site@civcorp.example' },
      ]),
    );
    expect(healed.projects.find((item) => item.id === DEFAULT_PROJECT_ID)?.reportTo).toBe('site@civcorp.example');
    const kept = normaliseState(
      healStoredState(
        { projects: seedProjects().map((item) => (item.id === DEFAULT_PROJECT_ID ? { ...item, reportTo: 'phone@civcorp.example' } : item)) },
        [{ id: DEFAULT_PROJECT_ID, reportTo: 'cloud@civcorp.example' }],
      ),
    );
    expect(kept.projects.find((item) => item.id === DEFAULT_PROJECT_ID)?.reportTo).toBe('phone@civcorp.example');
    const emailed = emptyState();
    emailed.projects = emailed.projects.map((item) => (item.id === DEFAULT_PROJECT_ID ? { ...item, reportTo: 'site@civcorp.example' } : item));
    expect(projectsAreWork(emailed.projects)).toBe(true);
  });
});
