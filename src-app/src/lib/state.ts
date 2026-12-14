import { normaliseContractors, normaliseJobs, type Contractor, type Job } from './contractors.ts';
import { cleanPhotoNote } from './photonote.ts';
import { normaliseCrew, type CrewMember } from './crew.ts';
import {
  currentProjectId,
  GREENBANK_PROJECT_ID,
  normaliseProjectList,
  seedProjects,
  withProjectsForLogs,
  type Project,
} from './projects.ts';

export type Theme = 'site' | 'dark' | 'earth';

export type LogId = 'prestart' | 'dewatering' | 'ass' | 'pipe' | 'compaction' | 'traffic' | 'diary';

export type HeightPin = {
  id: string;
  at: string;
  latitude: number;
  longitude: number;
  /** MGA2020 zone 56. */
  easting: number;
  northing: number;
  localE: number;
  localN: number;
  /** GNSS ellipsoidal height minus pole height. Not an AHD level. */
  rl: number | null;
  poleHeight: number;
  accuracy: number | null;
  verticalAccuracy: number | null;
  note: string;
};

export type LogRecord = {
  id: string;
  date: string;
  notes: string;
  photoIds: string[];
  prestartPhotoIds?: string[];
  costingPhotoIds?: string[];
  pins?: { photoId: string; structureId?: string; lineId?: string; e?: number; n?: number }[];
  /** One-tap height and location shots on a daily log. */
  heights?: HeightPin[];
  work?: {
    lineIds: string[];
    structureIds: string[];
    status: '' | 'excavated' | 'laid' | 'backfilled' | 'tested';
    box: { e: number; n: number; w: number; h: number } | null;
  };
  ticks: Record<string, boolean>;
  fields: Record<string, string>;
  projectId: string;
  /** People and machines for this day. Absent means the log has not used the roster yet. */
  attendance?: DayAttendance[];
  /** Deliveries for this day. Absent means an older log that only has the text field. */
  deliveryLines?: DeliveryLine[];
  /** ISO date of the earlier diary this empty day was copied from. Absent once cleared or typed from scratch. */
  carriedFrom?: string;
};

export type DayAttendance = {
  id: string;
  name: string;
  kind: 'crew' | 'plant';
  onSite: boolean;
  hours: string;
  notes: string;
  /** Set only while this name is a suggestion. Absent means it was confirmed or typed in. */
  predicted?: boolean;
  /** This row was added from a prestart photo. The foreman can remove it. */
  fromPrestart?: boolean;
  /** Free text from a prestart that did not match a saved crew or plant name. */
  check?: boolean;
};

export type DeliveryLine = {
  id: string;
  text: string;
};

export type PhotoKind = 'prestart' | 'costing' | 'work';

export type PhotoFeatureRef = {
  kind: 'pit' | 'line';
  pitId?: string;
  fromId?: string;
  toId?: string;
  lineId?: string;
  pipeId?: string;
};

/** Where the photo was taken, in the Arcos local frame, and the foreman's pit or line choice. */
export type PhotoFix = {
  altitude?: number;
  /** Clockwise degrees from grid north. */
  heading?: number;
  /** Horizontal accuracy in metres. Absent when the file or the phone did not say. */
  accuracy?: number;
  localE: number;
  localN: number;
  /** auto follows the suggestion. confirmed keeps a chosen pit or line. cleared hides the tag. */
  choice: 'auto' | 'confirmed' | 'cleared';
  confirmed?: PhotoFeatureRef;
};

/** Helmert that maps surveyed plan metres onto photo GPS. Rotation is degrees counterclockwise from grid east. */
export type PlanTransform = {
  tx: number;
  ty: number;
  rotation: number;
  scale: number;
};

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
  fix?: PhotoFix;
  /** Short field note. Prices are removed before this is stored. */
  note?: string;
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
  /** Accepted GPS fits, per project and per plan. Survey numbers are not stored here. */
  planFits: Record<string, Record<string, PlanTransform>>;
  /** Projects merged away. `into` is where their records now live. */
  removedProjects: { id: string; into: string }[];
};

export const LOG_IDS: LogId[] = ['prestart', 'dewatering', 'ass', 'pipe', 'compaction', 'traffic', 'diary'];

export function emptyState(): AppState {
  return {
    settings: { theme: 'earth', name: 'Alex Daly' },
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
    planFits: {},
    removedProjects: [],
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
      heights: asHeights(item.heights),
      work: asWork(item.work),
      ticks: asStringBoolMap(item.ticks),
      fields: asFields(item.fields),
      projectId,
      attendance: asAttendance(item.attendance),
      deliveryLines: asDeliveries(item.deliveryLines),
      ...(typeof item.carriedFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.carriedFrom) ? { carriedFrom: item.carriedFrom } : {}),
    });
  }
  return records;
}

function asAttendance(value: unknown): DayAttendance[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const rows: DayAttendance[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Partial<DayAttendance>;
    if (typeof row.id !== 'string' || !row.id || typeof row.name !== 'string') continue;
    if (row.kind !== 'crew' && row.kind !== 'plant') continue;
    rows.push({
      id: row.id,
      name: row.name,
      kind: row.kind,
      onSite: row.onSite !== false,
      hours: typeof row.hours === 'string' ? row.hours : '',
      notes: typeof row.notes === 'string' ? row.notes : '',
      ...(row.predicted === true ? { predicted: true } : {}),
      ...(row.fromPrestart === true ? { fromPrestart: true } : {}),
      ...(row.check === true ? { check: true } : {}),
    });
  }
  return rows;
}

function asDeliveries(value: unknown): DeliveryLine[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const rows: DeliveryLine[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Partial<DeliveryLine>;
    if (typeof row.id !== 'string' || !row.id) continue;
    rows.push({ id: row.id, text: typeof row.text === 'string' ? row.text : '' });
  }
  return rows;
}

function asHeights(value: unknown): HeightPin[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const rows: HeightPin[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Partial<HeightPin>;
    if (typeof row.id !== 'string' || !row.id || typeof row.at !== 'string') continue;
    if (typeof row.latitude !== 'number' || typeof row.longitude !== 'number') continue;
    if (typeof row.easting !== 'number' || typeof row.northing !== 'number') continue;
    if (typeof row.localE !== 'number' || typeof row.localN !== 'number') continue;
    rows.push({
      id: row.id,
      at: row.at,
      latitude: row.latitude,
      longitude: row.longitude,
      easting: row.easting,
      northing: row.northing,
      localE: row.localE,
      localN: row.localN,
      rl: typeof row.rl === 'number' && Number.isFinite(row.rl) ? row.rl : null,
      poleHeight: typeof row.poleHeight === 'number' && Number.isFinite(row.poleHeight) ? row.poleHeight : 2,
      accuracy: typeof row.accuracy === 'number' && Number.isFinite(row.accuracy) ? row.accuracy : null,
      verticalAccuracy: typeof row.verticalAccuracy === 'number' && Number.isFinite(row.verticalAccuracy) ? row.verticalAccuracy : null,
      note: typeof row.note === 'string' ? row.note : '',
    });
  }
  return rows.length > 0 ? rows : undefined;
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
  const removedProjects = asTombstones(incoming.removedProjects);
  const movedLogs = retargetLogs(logs, removedProjects);
  const referenced = LOG_IDS.flatMap((id) => movedLogs[id].map((record) => record.projectId));
  const listed = withProjectsForLogs(normaliseProjectList(incoming.projects), referenced).filter(
    (project) => !removedProjects.some((tomb) => tomb.id === project.id),
  );
  const seeded = seedProjects().filter((project) => !removedProjects.some((tomb) => tomb.id === project.id));
  const projects = listed.length > 0 ? listed : seeded;
  return {
    settings: {
      theme: settings.theme === 'dark' || settings.theme === 'earth' || settings.theme === 'site' ? settings.theme : 'earth',
      name: typeof settings.name === 'string' && settings.name.trim() ? settings.name : base.settings.name,
    },
    firstWeek: asStringBoolMap(incoming.firstWeek),
    holdToday: {
      date: typeof hold.date === 'string' ? hold.date : '',
      ticks: asStringBoolMap(hold.ticks),
    },
    toolboxDate: typeof incoming.toolboxDate === 'string' ? incoming.toolboxDate : '',
    toolboxId: typeof incoming.toolboxId === 'string' ? incoming.toolboxId : '',
    logs: movedLogs,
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
    currentProjectId: currentProjectId(resolveProjectId(incoming.currentProjectId, removedProjects), projects),
    surveyEdits: asEdits(incoming.surveyEdits),
    photoMeta: retargetPhotoMeta(asPhotoMeta(incoming.photoMeta), removedProjects, projects),
    planFits: asPlanFits(incoming.planFits),
    removedProjects,
  };
}

function asTombstones(value: unknown): { id: string; into: string }[] {
  if (!Array.isArray(value)) return [];
  const rows: { id: string; into: string }[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { id?: unknown; into?: unknown };
    if (typeof row.id !== 'string' || typeof row.into !== 'string') continue;
    const id = row.id.trim();
    const into = row.into.trim();
    if (!id || !into || id === into) continue;
    rows.push({ id, into });
  }
  return collapseTombstones(rows);
}

function collapseTombstones(rows: { id: string; into: string }[]): { id: string; into: string }[] {
  const map = new Map<string, string>();
  for (const row of rows) map.set(row.id, row.into);
  const out: { id: string; into: string }[] = [];
  for (const id of map.keys()) {
    const into = resolveProjectId(id, [...map.entries()].map(([key, value]) => ({ id: key, into: value })));
    if (into !== id) out.push({ id, into });
  }
  return out;
}

export function resolveProjectId(value: unknown, removed: { id: string; into: string }[]): string {
  let current = typeof value === 'string' ? value.trim() : '';
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    const next = removed.find((row) => row.id === current);
    if (!next) return current;
    seen.add(current);
    current = next.into;
  }
  return typeof value === 'string' ? value.trim() : '';
}

function retargetLogs(logs: Record<LogId, LogRecord[]>, removed: { id: string; into: string }[]): Record<LogId, LogRecord[]> {
  const next = {} as Record<LogId, LogRecord[]>;
  for (const id of LOG_IDS) next[id] = foldMovedDays(logs[id], removed);
  return next;
}

/**
 * A tombstone moves a record onto the project it was merged into.
 * Two logs for the same day are folded together so neither day's notes, ticks,
 * photos or quantities are dropped. Two different map areas on that day both stay.
 */
function foldMovedDays(records: LogRecord[], removed: { id: string; into: string }[]): LogRecord[] {
  const shifted = records.map((record) => {
    const projectId = resolveProjectId(record.projectId, removed) || record.projectId;
    return { record, projectId, moved: projectId !== record.projectId };
  });
  const groups = new Map<string, typeof shifted>();
  const order: string[] = [];
  for (const row of shifted) {
    const key = `${row.projectId}\0${row.record.date}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else {
      groups.set(key, [row]);
      order.push(key);
    }
  }
  const out: LogRecord[] = [];
  for (const key of order) {
    const group = groups.get(key) ?? [];
    const moved = group.some((row) => row.moved);
    if (group.length < 2 || !moved || boxesConflict(group.map((row) => row.record))) {
      for (const row of group) out.push({ ...row.record, projectId: row.projectId });
      continue;
    }
    const base = group.find((row) => !row.moved) ?? group[0];
    let combined: LogRecord = { ...base.record, projectId: base.projectId };
    for (const row of group) {
      if (row.record.id === combined.id) continue;
      combined = combineDay(combined, { ...row.record, projectId: row.projectId });
    }
    out.push(combined);
  }
  return out;
}

function boxesConflict(records: LogRecord[]): boolean {
  const boxes = records.flatMap((record) => (record.work?.box ? [record.work.box] : []));
  if (boxes.length < 2) return false;
  const [first] = boxes;
  return boxes.some((box) => box.e !== first.e || box.n !== first.n || box.w !== first.w || box.h !== first.h);
}

function combineDay(target: LogRecord, source: LogRecord): LogRecord {
  const fields = { ...target.fields };
  for (const [key, value] of Object.entries(source.fields)) fields[key] = joinLines(fields[key] ?? '', value);
  return {
    ...target,
    notes: joinLines(target.notes, source.notes),
    photoIds: unionIds(target.photoIds, source.photoIds),
    prestartPhotoIds: unionIds(target.prestartPhotoIds ?? [], source.prestartPhotoIds ?? []),
    costingPhotoIds: unionIds(target.costingPhotoIds ?? [], source.costingPhotoIds ?? []),
    pins: unionPins(target.pins, source.pins),
    heights: unionHeights(target.heights, source.heights),
    work: unionWork(target.work, source.work),
    ticks: orChecklist(target.ticks, source.ticks),
    fields,
  };
}

function joinLines(left: string, right: string): string {
  const lines = left
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const seen = new Set(lines);
  for (const line of right.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    lines.push(trimmed);
  }
  return lines.join('\n');
}

function unionIds(left: string[], right: string[]): string[] {
  return [...new Set([...left, ...right])];
}

function unionPins(left: LogRecord['pins'], right: LogRecord['pins']): LogRecord['pins'] {
  const byId = new Map<string, NonNullable<LogRecord['pins']>[number]>();
  for (const pin of left ?? []) byId.set(pin.photoId, pin);
  for (const pin of right ?? []) if (!byId.has(pin.photoId)) byId.set(pin.photoId, pin);
  const pins = [...byId.values()];
  return pins.length > 0 ? pins : undefined;
}

function unionHeights(left: LogRecord['heights'], right: LogRecord['heights']): LogRecord['heights'] {
  const byId = new Map<string, HeightPin>();
  for (const pin of left ?? []) byId.set(pin.id, pin);
  for (const pin of right ?? []) if (!byId.has(pin.id)) byId.set(pin.id, pin);
  const pins = [...byId.values()];
  return pins.length > 0 ? pins : undefined;
}

function unionWork(left: LogRecord['work'], right: LogRecord['work']): LogRecord['work'] {
  if (!left && !right) return undefined;
  const rank = ['', 'excavated', 'laid', 'backfilled', 'tested'];
  const leftStatus = left?.status ?? '';
  const rightStatus = right?.status ?? '';
  const status = rank.indexOf(rightStatus) > rank.indexOf(leftStatus) ? rightStatus : leftStatus;
  return {
    lineIds: unionIds(left?.lineIds ?? [], right?.lineIds ?? []),
    structureIds: unionIds(left?.structureIds ?? [], right?.structureIds ?? []),
    status: status === 'excavated' || status === 'laid' || status === 'backfilled' || status === 'tested' ? status : '',
    box: left?.box ?? right?.box ?? null,
  };
}

function orChecklist(left: Record<string, boolean>, right: Record<string, boolean>): Record<string, boolean> {
  const ticks = { ...left };
  for (const [key, value] of Object.entries(right)) ticks[key] = Boolean(ticks[key]) || Boolean(value);
  return ticks;
}

function retargetPhotoMeta(
  photos: Record<string, PhotoMeta>,
  removed: { id: string; into: string }[],
  projects: { id: string; name: string }[],
): Record<string, PhotoMeta> {
  const out: Record<string, PhotoMeta> = {};
  for (const [id, photo] of Object.entries(photos)) {
    const projectId = resolveProjectId(photo.projectId, removed) || photo.projectId;
    const project = projects.find((item) => item.id === projectId);
    out[id] = { ...photo, projectId, projectName: project?.name || photo.projectName };
  }
  return out;
}

function photoNote(value: unknown): { note?: string } {
  if (typeof value !== 'string') return {};
  const note = cleanPhotoNote(value);
  return note ? { note } : {};
}

function asPlanFits(value: unknown): Record<string, Record<string, PlanTransform>> {
  const out: Record<string, Record<string, PlanTransform>> = {};
  for (const [projectId, drawings] of Object.entries(asRecord(value))) {
    if (!projectId) continue;
    const bag: Record<string, PlanTransform> = {};
    for (const [drawing, row] of Object.entries(asRecord(drawings))) {
      const item = asRecord(row);
      const tx = finiteOptional(item.tx);
      const ty = finiteOptional(item.ty);
      const rotation = finiteOptional(item.rotation);
      const scale = finiteOptional(item.scale);
      if (tx == null || ty == null || rotation == null || scale == null || scale <= 0) continue;
      bag[drawing] = { tx, ty, rotation, scale };
    }
    if (Object.keys(bag).length > 0) out[projectId] = bag;
  }
  return out;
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
      fix: asFix(item.fix),
      ...photoNote(item.note),
    };
  }
  return out;
}

function asFix(value: unknown): PhotoFix | undefined {
  const row = asRecord(value);
  const choice = row.choice;
  if (typeof row.localE !== 'number' || typeof row.localN !== 'number') return undefined;
  if (!Number.isFinite(row.localE) || !Number.isFinite(row.localN)) return undefined;
  if (choice !== 'auto' && choice !== 'confirmed' && choice !== 'cleared') return undefined;
  const altitude = finiteOptional(row.altitude);
  const heading = finiteOptional(row.heading);
  const accuracy = finiteOptional(row.accuracy);
  const confirmed = choice === 'confirmed' ? asFeatureRef(row.confirmed) : undefined;
  return {
    localE: row.localE,
    localN: row.localN,
    altitude,
    heading: heading != null ? ((heading % 360) + 360) % 360 : undefined,
    accuracy: accuracy != null && accuracy >= 0 ? accuracy : undefined,
    choice: confirmed || choice !== 'confirmed' ? choice : 'auto',
    confirmed,
  };
}

function asFeatureRef(value: unknown): PhotoFeatureRef | undefined {
  const row = asRecord(value);
  if (row.kind !== 'pit' && row.kind !== 'line') return undefined;
  const text = (item: unknown) => (typeof item === 'string' && item.trim() ? item : undefined);
  const ref: PhotoFeatureRef = {
    kind: row.kind,
    pitId: text(row.pitId),
    fromId: text(row.fromId),
    toId: text(row.toId),
    lineId: text(row.lineId),
    pipeId: text(row.pipeId),
  };
  if (ref.kind === 'pit' && !ref.pitId) return undefined;
  if (ref.kind === 'line' && (!ref.fromId || !ref.toId)) return undefined;
  return ref;
}

function finiteOptional(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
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
