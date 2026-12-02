import { normaliseContractors, normaliseJobs, type Contractor, type Job } from './contractors.ts';
import { normaliseCrew, type CrewMember } from './crew.ts';

export type Theme = 'light' | 'dark';

export type LogId = 'prestart' | 'dewatering' | 'ass' | 'pipe' | 'compaction' | 'traffic' | 'diary';

export type LogRecord = {
  id: string;
  date: string;
  notes: string;
  photoIds: string[];
  ticks: Record<string, boolean>;
  fields: Record<string, string>;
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
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asLog(value: unknown): LogRecord[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is LogRecord => {
    if (!row || typeof row !== 'object') return false;
    const item = row as LogRecord;
    return typeof item.id === 'string' && typeof item.date === 'string' && item.fields && typeof item.fields === 'object';
  });
}

/** Fill anything missing so an older backup still opens. */
export function normaliseState(raw: unknown): AppState {
  const base = emptyState();
  const incoming = asRecord(raw);
  const settings = asRecord(incoming.settings);
  const logs = asRecord(incoming.logs);
  const quiz = asRecord(incoming.quiz);
  const hold = asRecord(incoming.holdToday);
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
    logs: {
      prestart: asLog(logs.prestart),
      dewatering: asLog(logs.dewatering),
      ass: asLog(logs.ass),
      pipe: asLog(logs.pipe),
      compaction: asLog(logs.compaction),
      traffic: asLog(logs.traffic),
      diary: asLog(logs.diary),
    },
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
  };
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
