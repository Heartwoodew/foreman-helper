import { normaliseContractors, normaliseJobs, type Contractor, type Job } from './contractors.ts';
import { normaliseCrew, type CrewMember } from './crew.ts';
import {
  currentProjectId,
  GREENBANK_PROJECT_ID,
  normaliseProjectList,
  seedProjects,
  withProjectsForLogs,
  type Project,
} from './projects.ts';

export type Theme = 'light' | 'dark';

export type LogId = 'prestart' | 'dewatering' | 'ass' | 'pipe' | 'compaction' | 'traffic' | 'diary';

export type LogRecord = {
  id: string;
  date: string;
  notes: string;
  photoIds: string[];
  prestartPhotoIds?: string[];
  costingPhotoIds?: string[];
  pins?: { photoId: string; structureId?: string; lineId?: string; e?: number; n?: number }[];
  work?: {
    lineIds: string[];
    structureIds: string[];
    status: '' | 'excavated' | 'laid' | 'backfilled' | 'tested';
    box: { e: number; n: number; w: number; h: number } | null;
  };
  ticks: Record<string, boolean>;
  fields: Record<string, string>;
  projectId: string;
};

export type PhotoKind = 'prestart' | 'costing' | 'work';

export type PhotoMeta = {
  takenAt: string;
  timeSource: 'exif' | 'added';
  latitude?: number;
  longitude?: number;
  geoSource: 'exif' | 'device' | 'none';
  projectId: string;
  projectName: string;
  logId: LogId;
  entryId: string;
  entryLabel: string;
  kind: PhotoKind;
  area: string;
  stampedId: string;
};

export type SurveyEdits = {
  structures: Record<string, Record<string, string>>;
  pipes: Record<string, Record<string, string>>;
};

export type HourEntry = {
  id: string;
  date: string;
  name: string;
  kind: 'crew' | 'plant';
  hours: number;
  notes: string;
};

export type TopicId = 'dewatering' | 'ass' | 'pipes' | 'qa' | 'traffic';

export type QuizTally = { correct: number; wrong: number };

export type QuizStats = {
  byCard: Record<string, QuizTally>;
  byTopic: Record<string, QuizTally>;
};

export type AppState = {
  settings: { theme: Theme; name: string };
  firstWeek: Record<string, boolean>;
  holdToday: { date: string; ticks: Record<string, boolean> };
  toolboxDate: string;
  toolboxId: string;
  logs: Record<LogId, LogRecord[]>;
  hours: HourEntry[];
  quiz: QuizStats;
  contractors: Contractor[];
  jobs: Job[];
  crew: CrewMember[];
  projects: Project[];
  currentProjectId: string;
  surveyEdits: SurveyEdits;
  photoMeta: Record<string, PhotoMeta>;
};

export const LOG_IDS: LogId[] = ['prestart', 'dewatering', 'ass', 'pipe', 'compaction', 'traffic', 'diary'];

export function emptyState(): AppState {
  return {
    settings: { theme: 'light', name: 'Alex Daly' },
    firstWeek: {},
    holdToday: { date: '', ticks: {} },
    toolboxDate: '',
    toolboxId: '',
    logs: {
      prestart: [],
      dewatering: [],
      ass: [],
      pipe: [],
      compaction: [],
      traffic: [],
      diary: [],
    },
    hours: [],
    quiz: { byCard: {}, byTopic: {} },
    contractors: [],
    jobs: [],
    crew: [],
    projects: seedProjects(),
    currentProjectId: GREENBANK_PROJECT_ID,
    surveyEdits: { structures: {}, pipes: {} },
    photoMeta: {},
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asLog(value: unknown): LogRecord[] {
  if (!Array.isArray(value)) return [];
  const records: LogRecord[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Partial<LogRecord>;
    if (typeof item.id !== 'string' || typeof item.date !== 'string' || !item.fields || typeof item.fields !== 'object') continue;
    const projectId = typeof item.projectId === 'string' && item.projectId.trim() ? item.projectId.trim() : GREENBANK_PROJECT_ID;
    records.push({
      id: item.id,
      date: item.date,
      notes: typeof item.notes === 'string' ? item.notes : '',
      photoIds: asIds(item.photoIds),
      prestartPhotoIds: asIds(item.prestartPhotoIds),
      costingPhotoIds: asIds(item.costingPhotoIds),
      pins: asPins(item.pins),
      work: asWork(item.work),
      ticks: asStringBoolMap(item.ticks),
      fields: asFields(item.fields),
      projectId,
    });
  }
  return records;
}

function asFields(value: unknown): Record<string, string> {
  const record = asRecord(value);
  const fields: Record<string, string> = {};
  for (const [key, item] of Object.entries(record)) {
    if (typeof item === 'string') fields[key] = item;
    else if (typeof item === 'number' || typeof item === 'boolean') fields[key] = String(item);
  }
  return fields;
}

/** Fill anything missing so an older backup still opens. */
export function normaliseState(raw: unknown): AppState {
  const base = emptyState();
  const incoming = asRecord(raw);
  const settings = asRecord(incoming.settings);
  const logBag = asRecord(incoming.logs);
  const quiz = asRecord(incoming.quiz);
  const hold = asRecord(incoming.holdToday);
  const logs = {
    prestart: asLog(logBag.prestart),
    dewatering: asLog(logBag.dewatering),
    ass: asLog(logBag.ass),
    pipe: asLog(logBag.pipe),
    compaction: asLog(logBag.compaction),
    traffic: asLog(logBag.traffic),
    diary: asLog(logBag.diary),
  };
  const referenced = LOG_IDS.flatMap((id) => logs[id].map((record) => record.projectId));
  const projects = withProjectsForLogs(normaliseProjectList(incoming.projects), referenced);
  return {
    settings: {
      theme: settings.theme === 'dark' ? 'dark' : 'light',
      name: typeof settings.name === 'string' && settings.name.trim() ? settings.name : base.settings.name,
    },
    firstWeek: asStringBoolMap(incoming.firstWeek),
    holdToday: {
      date: typeof hold.date === 'string' ? hold.date : '',
      ticks: asStringBoolMap(hold.ticks),
    },
    toolboxDate: typeof incoming.toolboxDate === 'string' ? incoming.toolboxDate : '',
    toolboxId: typeof incoming.toolboxId === 'string' ? incoming.toolboxId : '',
    logs,
    hours: Array.isArray(incoming.hours)
      ? incoming.hours.filter((row): row is HourEntry => {
          if (!row || typeof row !== 'object') return false;
          const item = row as HourEntry;
          return typeof item.id === 'string' && (item.kind === 'crew' || item.kind === 'plant') && typeof item.hours === 'number';
        })
      : [],
    quiz: {
      byCard: asTallyMap(quiz.byCard),
      byTopic: asTallyMap(quiz.byTopic),
    },
    contractors: normaliseContractors(incoming.contractors),
    jobs: normaliseJobs(incoming.jobs),
    crew: normaliseCrew(incoming.crew),
    projects,
    currentProjectId: currentProjectId(incoming.currentProjectId, projects),
    surveyEdits: asEdits(incoming.surveyEdits),
    photoMeta: asPhotoMeta(incoming.photoMeta),
  };
}

function asPhotoMeta(value: unknown): Record<string, PhotoMeta> {
  const out: Record<string, PhotoMeta> = {};
  for (const [id, row] of Object.entries(asRecord(value))) {
    if (!id) continue;
    const item = asRecord(row);
    const kind = item.kind;
    const geo = item.geoSource;
    const timeSource = item.timeSource;
    if (typeof item.takenAt !== 'string' || !item.takenAt) continue;
    if (kind !== 'prestart' && kind !== 'costing' && kind !== 'work') continue;
    if (typeof item.stampedId !== 'string' || !item.stampedId) continue;
    if (geo !== 'exif' && geo !== 'device' && geo !== 'none') continue;
    const latitude = typeof item.latitude === 'number' && Number.isFinite(item.latitude) ? item.latitude : undefined;
    const longitude = typeof item.longitude === 'number' && Number.isFinite(item.longitude) ? item.longitude : undefined;
    out[id] = {
      takenAt: item.takenAt,
      timeSource: timeSource === 'exif' ? 'exif' : 'added',
      latitude: latitude != null && longitude != null ? latitude : undefined,
      longitude: latitude != null && longitude != null ? longitude : undefined,
      geoSource: geo,
      projectId: typeof item.projectId === 'string' ? item.projectId : '',
      projectName: typeof item.projectName === 'string' ? item.projectName : '',
      logId: isLogId(item.logId) ? item.logId : 'diary',
      entryId: typeof item.entryId === 'string' ? item.entryId : '',
      entryLabel: typeof item.entryLabel === 'string' ? item.entryLabel : '',
      kind,
      area: typeof item.area === 'string' ? item.area : '',
      stampedId: item.stampedId,
    };
  }
  return out;
}

function isLogId(value: unknown): value is LogId {
  return typeof value === 'string' && LOG_IDS.includes(value as LogId);
}

function asIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
}

function asPins(value: unknown): NonNullable<LogRecord['pins']> {
  if (!Array.isArray(value)) return [];
  const pins: NonNullable<LogRecord['pins']> = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const pin = row as Record<string, unknown>;
    if (typeof pin.photoId !== 'string') continue;
    pins.push({
      photoId: pin.photoId,
      structureId: typeof pin.structureId === 'string' ? pin.structureId : undefined,
      lineId: typeof pin.lineId === 'string' ? pin.lineId : undefined,
      e: typeof pin.e === 'number' ? pin.e : undefined,
      n: typeof pin.n === 'number' ? pin.n : undefined,
    });
  }
  return pins;
}

function asWork(value: unknown): NonNullable<LogRecord['work']> {
  const row = asRecord(value);
  const status = row.status;
  const box = asRecord(row.box);
  const ready =
    typeof box.e === 'number' && typeof box.n === 'number' && typeof box.w === 'number' && typeof box.h === 'number';
  return {
    lineIds: asIds(row.lineIds),
    structureIds: asIds(row.structureIds),
    status: status === 'excavated' || status === 'laid' || status === 'backfilled' || status === 'tested' ? status : '',
    box: ready ? { e: box.e as number, n: box.n as number, w: box.w as number, h: box.h as number } : null,
  };
}

function asEdits(value: unknown): SurveyEdits {
  const row = asRecord(value);
  return { structures: asCellMap(row.structures), pipes: asCellMap(row.pipes) };
}

function asCellMap(value: unknown): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  const record = asRecord(value);
  for (const [id, cells] of Object.entries(record)) {
    const bag = asRecord(cells);
    const next: Record<string, string> = {};
    for (const [key, item] of Object.entries(bag)) if (typeof item === 'string') next[key] = item;
    if (Object.keys(next).length > 0) out[id] = next;
  }
  return out;
}

function asStringBoolMap(value: unknown): Record<string, boolean> {
  const record = asRecord(value);
  const out: Record<string, boolean> = {};
  for (const [key, item] of Object.entries(record)) {
    if (typeof item === 'boolean') out[key] = item;
  }
  return out;
}

function asTallyMap(value: unknown): Record<string, QuizTally> {
  const record = asRecord(value);
  const out: Record<string, QuizTally> = {};
  for (const [key, item] of Object.entries(record)) {
    const tally = asRecord(item);
    const correct = typeof tally.correct === 'number' ? tally.correct : 0;
    const wrong = typeof tally.wrong === 'number' ? tally.wrong : 0;
    out[key] = { correct, wrong };
  }
  return out;
}
