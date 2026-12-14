import { logById, type LogConfig } from '../content/logs.ts';
import { addDaysIso, formatLogDate, weekEndIso, weekStartIso } from './dates.ts';
import { chipText, diaryTag, matchBook, placeForPhoto } from './photolocate.ts';
import { projectFileSlug, projectLabel, type Project } from './projects.ts';
import { formatStampClock } from './stamp.ts';
import { LOG_IDS, type LogId, type LogRecord, type PhotoMeta } from './state.ts';

/**
 * Builds the daily or weekly log that the PDF and the zip are made from.
 * Money is never read. Rates, costs and prices are not fields on this model.
 * Costing files are included only when `includeCosting` is true.
 */

export type ExportMode = 'day' | 'week';

export type ShotSlot = 'photo' | 'prestart' | 'costing' | 'other';

export type ExportShot = {
  id: string;
  slot: ShotSlot;
  /** Written note on the photo, when the record has one. */
  caption: string;
  time: string;
  /** GPS-matched pit or line, or a blank string. */
  feature: string;
  /** Where the shot came from, such as a pipe log. Blank for a diary photo. */
  source: string;
};

export type ExportDay = {
  date: string;
  title: string;
  worked: boolean;
  weather: string;
  crew: string[];
  plant: string[];
  /** Confirmed crew hours, when the roster stored a number. */
  crewHours: number;
  /** Confirmed plant hours, when the roster stored a number. */
  plantHours: number;
  hours: string;
  work: string;
  /** Deduped pit ids and line names, already short enough for one line. */
  pits: string[];
  notes: string;
  issues: string[];
  deliveries: string[];
  visitors: string;
  shots: ExportShot[];
  /** Short lines from the other logs that day. */
  also: string[];
};

export type SummaryFigure = {
  label: string;
  value: string;
  tone?: 'plain' | 'issue' | 'muted';
};

export type SummaryRow = {
  day: string;
  crew: string;
  plant: string;
  work: string;
  weather: string;
  issues: string;
  hasIssue: boolean;
};

export type LogSummary = {
  figures: SummaryFigure[];
  /** One row per day worked. Empty on a single-day export. */
  rows: SummaryRow[];
  note: string;
};

export type LogExportDoc = {
  mode: ExportMode;
  jobName: string;
  jobNumber: string;
  foreman: string;
  from: string;
  to: string;
  rangeLabel: string;
  summary: LogSummary;
  days: ExportDay[];
  pdfName: string;
  zipName: string;
};

const COSTING_ROLES = new Set([
  'foreman',
  'supervisor',
  'leading hand',
  'leadinghand',
  'office',
  'admin',
  'administrator',
  'project manager',
  'pm',
  'manager',
  'director',
]);

const MONEY_KEY = /(cost|price|rate|pay|invoice|quote|amount|dollar|gst|margin)/i;

const MONEY_TEXT =
  /(?:a\$|\$)\s?\d{1,3}(?:[ ,]\d{3})*(?:\.\d{1,2})?|\b\d{1,3}(?:[ ,]\d{3})*(?:\.\d{1,2})?\s?(?:aud|dollars?)\b|\baud\s?\d{1,3}(?:[ ,]\d{3})*(?:\.\d{1,2})?\b|\b\d+(?:\.\d+)?\s*(?:\/\s*h(?:r|our)?|per\s+hour)\b/gi;

const CAPTION_KEYS = ['caption', 'note', 'notes', 'photoNote'] as const;

const WEEK_NOTE_LIMIT = 420;

const STATUS_LABEL: Record<string, string> = {
  excavated: 'Excavated',
  laid: 'Laid',
  backfilled: 'Backfilled',
  tested: 'Tested',
};

type LogsBag = Partial<Record<LogId, LogRecord[]>>;

export function canSeeCosting(role: string | null | undefined): boolean {
  const clean = (role ?? '').trim().toLowerCase();
  if (!clean) return true;
  return COSTING_ROLES.has(clean);
}

/** Role string from the signed-in user or settings, when a future change adds one. */
export function readExportRole(input: { settings?: unknown; userRole?: unknown; user?: unknown }): string {
  const settings = recordOf(input.settings);
  const user = recordOf(input.user);
  const values = [user.role, input.userRole, settings.role];
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

/**
 * Note written against a photo.
 * Photo notes are optional on the record. When they land, put the text on
 * `caption`, `note`, or `notes` of the photo meta and this export will print it.
 */
export function photoCaption(meta: PhotoMeta | undefined | null): string {
  if (!meta) return '';
  const bag = meta as PhotoMeta & Record<string, unknown>;
  for (const key of CAPTION_KEYS) {
    const value = bag[key];
    if (typeof value === 'string' && value.trim()) return stripMoney(value);
  }
  return '';
}

export function stripMoney(text: string): string {
  const cleaned = text
    .replace(MONEY_TEXT, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\(\s*\)/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned;
}

export function exportRange(mode: ExportMode, iso: string): { from: string; to: string } {
  if (mode === 'week') return { from: weekStartIso(iso), to: weekEndIso(iso) };
  return { from: iso, to: iso };
}

export function exportFileName(mode: ExportMode, label: string, from: string, to: string, extension: 'pdf' | 'zip'): string {
  const prefix = mode === 'day' ? 'daily-log' : 'weekly-log';
  const span = from === to ? from : `${from}-to-${to}`;
  return `${prefix}-${projectFileSlug(label)}-${span}.${extension}`;
}

export function buildLogExport(input: {
  mode: ExportMode;
  date: string;
  logs: LogsBag;
  photoMeta: Record<string, PhotoMeta>;
  project: Project;
  foreman: string;
  includeCosting: boolean;
}): LogExportDoc {
  const range = exportRange(input.mode, input.date);
  const jobName = projectLabel(input.project);
  const dates = input.mode === 'day' ? [range.from] : eachDate(range.from, range.to);
  const days = dates
    .map((date) => buildDay(date, input.logs, input.project.id, input.photoMeta, input.includeCosting, input.mode))
    .filter((day) => input.mode === 'day' || day.worked);
  const foreman = stripMoney(input.foreman.trim()) || 'Not set';
  return {
    mode: input.mode,
    jobName,
    jobNumber: input.project.number.trim(),
    foreman,
    from: range.from,
    to: range.to,
    rangeLabel: range.from === range.to ? formatLogDate(range.from) : `${formatLogDate(range.from)} to ${formatLogDate(range.to)}`,
    summary: summarise(input.mode, days, range.from, range.to),
    days,
    pdfName: exportFileName(input.mode, jobName, range.from, range.to, 'pdf'),
    zipName: exportFileName(input.mode, jobName, range.from, range.to, 'zip'),
  };
}

export type NamedExportFile = {
  date: string;
  id: string;
  slot: ShotSlot;
  fileName: string;
  zipPath: string;
};

export function nameExportFiles(doc: LogExportDoc, types: Record<string, string>): NamedExportFile[] {
  const counts = new Map<string, number>();
  const named: NamedExportFile[] = [];
  for (const day of doc.days) {
    for (const shot of day.shots) {
      const key = `${day.date}:${shot.slot}`;
      const index = (counts.get(key) ?? 0) + 1;
      counts.set(key, index);
      const fileName = `${stemFor(shot.slot)}-${index}.${extensionFor(types[shot.id] ?? '')}`;
      named.push({ date: day.date, id: shot.id, slot: shot.slot, fileName, zipPath: `${day.date}/${fileName}` });
    }
  }
  return named;
}

export function sniffKind(type: string, bytes: Uint8Array): 'jpeg' | 'png' | 'pdf' | 'other' {
  const mime = type.toLowerCase();
  if (mime.includes('pdf') || starts(bytes, [0x25, 0x50, 0x44, 0x46])) return 'pdf';
  if (mime.includes('png') || starts(bytes, [0x89, 0x50, 0x4e, 0x47])) return 'png';
  if (mime.includes('jpeg') || mime.includes('jpg') || starts(bytes, [0xff, 0xd8])) return 'jpeg';
  return 'other';
}

function stemFor(slot: ShotSlot): string {
  if (slot === 'photo') return 'photo';
  if (slot === 'other') return 'record';
  return slot;
}

function extensionFor(type: string): string {
  const mime = type.toLowerCase();
  if (mime.includes('pdf')) return 'pdf';
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  return 'bin';
}

function summarise(mode: ExportMode, days: ExportDay[], from: string, to: string): LogSummary {
  const worked = days.filter((day) => day.worked);
  const span = mode === 'week' ? eachDate(from, to).length : 1;
  const figures = headlineFigures(worked, span);
  if (mode === 'day') {
    return {
      figures: figures.filter((figure) => figure.label !== 'Days worked'),
      rows: [],
      note: worked.length === 0 ? `${formatLogDate(from)}. No records for this day.` : '',
    };
  }
  const range = `${formatLogDate(from)} to ${formatLogDate(to)}`;
  return {
    figures,
    rows: worked.map(summaryRow),
    note: worked.length === 0 ? `${range}. No records this week.` : '',
  };
}

function headlineFigures(days: ExportDay[], span: number): SummaryFigure[] {
  const crew = days.reduce((sum, day) => sum + day.crewHours, 0);
  const plant = days.reduce((sum, day) => sum + day.plantHours, 0);
  const issues = days.reduce((sum, day) => sum + day.issues.length, 0);
  const metres = chainageMetres(days.map((day) => day.work));
  const pits = new Set(days.flatMap((day) => day.pits.filter((token) => !token.startsWith('line ')))).size;
  const figures: SummaryFigure[] = [{ label: 'Days worked', value: `${days.length}/${span || 1}` }];
  if (crew > 0) figures.push({ label: 'Crew', value: `${trimHours(crew)} h` });
  if (plant > 0) figures.push({ label: 'Plant', value: `${trimHours(plant)} h` });
  const progress: SummaryFigure | null =
    metres > 0 ? { label: 'Chainage', value: `${trimHours(metres)} m` } : pits > 0 ? { label: 'Pits', value: String(pits) } : null;
  if (progress && figures.length < 4) figures.push(progress);
  const issueFigure: SummaryFigure = { label: 'Issues', value: String(issues), tone: issues > 0 ? 'issue' : 'muted' };
  if (issues > 0 && figures.length >= 4) figures.pop();
  if (figures.length < 4) figures.push(issueFigure);
  return figures.slice(0, 4);
}

function summaryRow(day: ExportDay): SummaryRow {
  return {
    day: shortDay(day.date),
    crew: briefPeople(day.crew) || '—',
    plant: briefPeople(day.plant) || '—',
    work: day.work || '—',
    weather: day.weather || '—',
    issues: day.issues.length ? day.issues.join('; ') : 'None',
    hasIssue: day.issues.length > 0,
  };
}

function briefPeople(lines: string[]): string {
  return lines
    .map((line) => {
      const parts = line.split(',').map((part) => part.trim()).filter(Boolean);
      if (parts.length === 0) return '';
      const hours = parts.find((part) => /^\d+(?:\.\d+)?\s*h$/i.test(part));
      return hours ? `${parts[0]} ${hours}` : parts[0];
    })
    .filter(Boolean)
    .join(', ');
}

function shortDay(iso: string): string {
  return formatLogDate(iso).replace(/ \d{4}$/, '');
}

function chainageMetres(texts: string[]): number {
  const seen = new Set<string>();
  let total = 0;
  const pattern = /\bch(?:ainage)?\s*(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/gi;
  for (const text of texts) {
    for (const match of text.matchAll(pattern)) {
      const key = `${match[1]}-${match[2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const span = Number(match[2]) - Number(match[1]);
      if (span > 0) total += span;
    }
  }
  return total;
}

function buildDay(
  date: string,
  logs: LogsBag,
  projectId: string,
  photoMeta: Record<string, PhotoMeta>,
  includeCosting: boolean,
  mode: ExportMode,
): ExportDay {
  const diary = rowsOn(logs, 'diary', projectId, date);
  const others = LOG_IDS.filter((id) => id !== 'diary').flatMap((id) => rowsOn(logs, id, projectId, date).map((record) => ({ id, record })));
  const crew = unique(diary.flatMap((record) => people(record, 'crew')));
  const plant = unique(diary.flatMap((record) => people(record, 'plant')));
  const weather = joinUnique(diary.map((record) => clean(record.fields.weather ?? '')));
  const hours = hoursLine(diary);
  const work = workLine(diary, others);
  const pits = pitTags(diary, photoMeta);
  const notes = capNotes(
    diary
      .map((record) => clean(record.notes))
      .filter(Boolean)
      .join('\n\n'),
    mode,
  );
  const issues = issueLines(diary, others);
  const deliveries = unique(diary.flatMap(deliveryLines));
  const visitors = joinUnique(diary.map((record) => clean(record.fields.visitors ?? '')));
  const shots = shotsFor(diary, others, photoMeta, includeCosting);
  const also = alsoLines(others);
  const day: ExportDay = {
    date,
    title: formatLogDate(date),
    worked: false,
    weather,
    crew,
    plant,
    crewHours: hours.crew,
    plantHours: hours.plant,
    hours: hours.text,
    work,
    pits,
    notes,
    issues,
    deliveries,
    visitors,
    shots,
    also,
  };
  day.worked = hasWork(day);
  return day;
}

function hasWork(day: ExportDay): boolean {
  return Boolean(
    day.weather ||
      day.crew.length ||
      day.plant.length ||
      day.hours ||
      day.work ||
      day.pits.length ||
      day.notes ||
      day.issues.length ||
      day.deliveries.length ||
      day.visitors ||
      day.shots.length ||
      day.also.length,
  );
}

function people(record: LogRecord, kind: 'crew' | 'plant'): string[] {
  const rows = (record.attendance ?? []).filter((row) => row.kind === kind && row.onSite && row.predicted !== true);
  if (rows.length > 0) {
    return rows
      .map((row) => clean([row.name.trim(), row.hours.trim() ? `${row.hours.trim()} h` : '', row.notes.trim()].filter(Boolean).join(', ')))
      .filter(Boolean);
  }
  return splitLines(record.fields[kind] ?? '');
}

function hoursLine(records: LogRecord[]): { text: string; crew: number; plant: number } {
  const spans: string[] = [];
  let crew = 0;
  let plant = 0;
  let crewAny = false;
  let plantAny = false;
  for (const record of records) {
    const start = (record.fields.start ?? '').trim();
    const finish = (record.fields.finish ?? '').trim();
    if (start && finish) spans.push(`${start}-${finish}`);
    else if (start || finish) spans.push(start || finish);
    for (const row of record.attendance ?? []) {
      if (!row.onSite || row.predicted === true) continue;
      const value = Number(row.hours);
      if (!Number.isFinite(value) || value <= 0) continue;
      if (row.kind === 'crew') {
        crew += value;
        crewAny = true;
      } else {
        plant += value;
        plantAny = true;
      }
    }
  }
  const totals: string[] = [];
  if (crewAny) totals.push(`Crew ${trimHours(crew)} h`);
  if (plantAny) totals.push(`Plant ${trimHours(plant)} h`);
  return { text: unique([...spans, ...totals]).join(', '), crew, plant };
}

function workLine(diary: LogRecord[], others: { id: LogId; record: LogRecord }[]): string {
  const parts: string[] = [];
  for (const record of diary) {
    const area = tidyPlace(clean(record.fields.chainage ?? ''));
    const status = record.work?.status ? STATUS_LABEL[record.work.status].toLowerCase() : '';
    const piece = [area, status].filter(Boolean).join(' ');
    if (piece) parts.push(piece);
  }
  for (const item of others) {
    if (item.id !== 'pipe') continue;
    const phrase = pipePhrase(item.record);
    if (phrase) parts.push(phrase);
  }
  return unique(parts).join('. ');
}

/** "Line 1J, ch 0-40" becomes "Line 1J ch 0-40". */
function tidyPlace(text: string): string {
  return text.replace(/,\s+/g, ' ').replace(/\s+/g, ' ').trim();
}

function pipePhrase(record: LogRecord): string {
  const id = tidyPlace(record.fields.pipeId ?? '').replace(/\s+to\s+/gi, '-');
  const bedding = tidyPlace(record.fields.bedding ?? '');
  return [id, record.fields.dn ?? '', record.fields.grade ?? '', bedding].map((part) => clean(part)).filter(Boolean).join(', ');
}

function pitTags(diary: LogRecord[], photoMeta: Record<string, PhotoMeta>): string[] {
  const pits = new Set<string>();
  const lines = new Set<string>();
  const book = matchBook();
  const add = (tag: string) => {
    const text = tag.trim();
    if (!text) return;
    const trench = /^trench\s+(.+)$/i.exec(text);
    if (trench) {
      for (const id of trench[1].split(/[–—-]/)) if (id.trim()) pits.add(id.trim());
      return;
    }
    const pit = /^pit\s+(.+)$/i.exec(text);
    if (pit) {
      pits.add(pit[1].trim());
      return;
    }
    const line = /^line\s+(.+)$/i.exec(text);
    if (line) {
      lines.add(`line ${line[1].trim()}`);
      return;
    }
    pits.add(text);
  };
  for (const record of diary) {
    for (const id of record.photoIds) {
      const { match } = placeForPhoto(photoMeta[id], book.structures, book.pipes);
      if (match) add(diaryTag(match));
    }
    for (const id of record.work?.structureIds ?? []) add(`pit ${id}`);
    for (const id of record.work?.lineIds ?? []) add(`line ${id}`);
    for (const pin of record.pins ?? []) {
      if (pin.structureId) add(`pit ${pin.structureId}`);
      if (pin.lineId) add(`line ${pin.lineId}`);
    }
  }
  return [...[...pits].sort((a, b) => a.localeCompare(b)), ...[...lines].sort((a, b) => a.localeCompare(b))];
}

function issueLines(diary: LogRecord[], others: { id: LogId; record: LogRecord }[]): string[] {
  const lines: string[] = [];
  for (const record of diary) {
    for (const text of splitLines(record.fields.delays ?? '')) lines.push(text);
    for (const text of splitLines(record.fields.hazards ?? '')) lines.push(`Hazard: ${text}`);
  }
  for (const item of others) {
    const config = logById(item.id);
    if (!config) continue;
    if (item.id === 'traffic') {
      const defects = fieldText(config, item.record, 'defects');
      if (defects || item.record.notes.trim()) lines.push(clean(['Traffic', defects, item.record.notes].filter(Boolean).join(': ')));
    }
    if (item.id === 'dewatering' && (item.record.fields.withinLimits === 'no' || (item.record.fields.action ?? '').trim())) {
      lines.push(clean(`Water: ${[fieldText(config, item.record, 'location'), fieldText(config, item.record, 'action'), item.record.notes].filter(Boolean).join(', ')}`));
    }
    if (item.id === 'compaction' && item.record.fields.result === 'fail') {
      lines.push(clean(`Compaction fail: ${[fieldText(config, item.record, 'lot'), fieldText(config, item.record, 'location'), fieldText(config, item.record, 'ratio')].filter(Boolean).join(', ')}`));
    }
    if (item.id === 'ass' && (item.record.fields.verification === 'fail' || item.record.fields.verification === 'retreated')) {
      lines.push(clean(`Lime: ${[fieldText(config, item.record, 'batch'), fieldText(config, item.record, 'verification')].filter(Boolean).join(', ')}`));
    }
  }
  return unique(lines.filter(Boolean));
}

function deliveryLines(record: LogRecord): string[] {
  const typed = (record.deliveryLines ?? []).map((line) => clean(line.text)).filter(Boolean);
  if (typed.length > 0) return typed;
  return splitLines(record.fields.deliveries ?? '');
}

function shotsFor(
  diary: LogRecord[],
  others: { id: LogId; record: LogRecord }[],
  photoMeta: Record<string, PhotoMeta>,
  includeCosting: boolean,
): ExportShot[] {
  const shots: ExportShot[] = [];
  const seen = new Set<string>();
  const add = (id: string, slot: ShotSlot, record: LogRecord, source: string) => {
    if (!id || seen.has(id)) return;
    if (slot === 'costing' && !includeCosting) return;
    seen.add(id);
    const meta = photoMeta[id];
    if (meta?.kind === 'costing' && !includeCosting) return;
    shots.push({
      id,
      slot: meta?.kind === 'costing' && slot !== 'prestart' ? 'costing' : slot,
      caption: captionFor(meta, record, id),
      time: meta?.takenAt ? formatStampClock(meta.takenAt) : 'Time not recorded',
      feature: featureFor(meta),
      source,
    });
  };
  for (const record of diary) {
    for (const id of record.photoIds) add(id, 'photo', record, '');
    for (const id of record.prestartPhotoIds ?? []) add(id, 'prestart', record, 'Prestart');
    for (const id of record.costingPhotoIds ?? []) add(id, 'costing', record, 'Daily costing diary');
  }
  for (const item of others) {
    const config = logById(item.id);
    const source = config?.title ?? item.id;
    const slot: ShotSlot = item.id === 'prestart' ? 'prestart' : 'other';
    for (const id of item.record.photoIds) add(id, slot, item.record, source);
    for (const id of item.record.prestartPhotoIds ?? []) add(id, 'prestart', item.record, 'Prestart');
    for (const id of item.record.costingPhotoIds ?? []) add(id, 'costing', item.record, 'Daily costing diary');
  }
  return shots.sort((a, b) => slotRank(a.slot) - slotRank(b.slot) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
}

function captionFor(meta: PhotoMeta | undefined, record: LogRecord, id: string): string {
  const fromMeta = photoCaption(meta);
  if (fromMeta) return fromMeta;
  const pin = (record.pins ?? []).find((item) => item.photoId === id);
  if (!pin) return '';
  const bag = pin as unknown as Record<string, unknown>;
  for (const key of CAPTION_KEYS) {
    const value = bag[key];
    if (typeof value === 'string' && value.trim()) return stripMoney(value);
  }
  return '';
}

function featureFor(meta: PhotoMeta | undefined): string {
  if (!meta?.fix || meta.geoSource === 'none') return '';
  const book = matchBook();
  const { match } = placeForPhoto(meta, book.structures, book.pipes);
  return match ? chipText(match) : '';
}

function alsoLines(others: { id: LogId; record: LogRecord }[]): string[] {
  const lines: string[] = [];
  for (const item of others) {
    if (item.id === 'pipe') continue;
    if (item.id === 'traffic' && ((item.record.fields.defects ?? '').trim() || item.record.notes.trim())) continue;
    if (item.id === 'dewatering' && item.record.fields.withinLimits === 'no') continue;
    if (item.id === 'compaction' && item.record.fields.result === 'fail') continue;
    if (item.id === 'ass' && (item.record.fields.verification === 'fail' || item.record.fields.verification === 'retreated')) continue;
    const line = shortRecord(item.id, item.record);
    if (line) lines.push(line);
  }
  return lines;
}

function shortRecord(id: LogId, record: LogRecord): string {
  const config = logById(id);
  if (!config) return '';
  if (MONEY_KEY.test(config.title)) return '';
  if (id === 'prestart') {
    const done = config.ticks.filter((tick) => record.ticks[tick.id]).length;
    const notes = clean(record.notes);
    const bits = [done > 0 ? `${done} of ${config.ticks.length} checked` : '', notes].filter(Boolean);
    return bits.length ? `Prestart, ${bits.join(', ')}` : '';
  }
  if (id === 'compaction') {
    const ratio = fieldText(config, record, 'ratio');
    const target = fieldText(config, record, 'target');
    const bits = [fieldText(config, record, 'lot'), fieldText(config, record, 'location'), ratio && target ? `${ratio}, target ${target}` : ratio, fieldText(config, record, 'result')].filter(Boolean);
    return bits.length ? `Compaction, ${bits.join(', ')}` : '';
  }
  const parts: string[] = [];
  for (const field of config.fields) {
    if (MONEY_KEY.test(field.key) || MONEY_KEY.test(field.label)) continue;
    if (id === 'traffic' && field.key === 'defects') continue;
    if (field.key === 'crew') continue;
    const text = fieldText(config, record, field.key);
    if (text) parts.push(text);
  }
  const notes = clean(record.notes);
  if (notes && id !== 'traffic') parts.push(notes);
  if (parts.length === 0 && record.photoIds.length === 0) return '';
  const title = id === 'dewatering' ? 'Water' : id === 'ass' ? 'Lime' : id === 'traffic' ? 'Traffic' : config.title;
  return parts.length ? `${title}, ${parts.join(', ')}` : title;
}

function fieldText(config: LogConfig, record: LogRecord, key: string): string {
  if (MONEY_KEY.test(key)) return '';
  const raw = (record.fields[key] ?? '').trim();
  if (!raw) return '';
  const field = config.fields.find((item) => item.key === key);
  if (field && (MONEY_KEY.test(field.key) || MONEY_KEY.test(field.label))) return '';
  const option = field?.options?.find((item) => item.value === raw);
  if (option && (option.value === '' || option.label === 'Not set')) return '';
  const text = clean(option ? option.label : raw);
  if (!text) return '';
  if (!field?.unit) return text;
  if (field.unit === '%') return `${text}%`;
  return `${text} ${field.unit}`;
}

function slotRank(slot: ShotSlot): number {
  if (slot === 'photo') return 0;
  if (slot === 'prestart') return 1;
  if (slot === 'costing') return 2;
  return 3;
}

function capNotes(notes: string, mode: ExportMode): string {
  if (mode !== 'week' || notes.length <= WEEK_NOTE_LIMIT) return notes;
  return `${notes.slice(0, WEEK_NOTE_LIMIT).trim()}…`;
}

function rowsOn(logs: LogsBag, id: LogId, projectId: string, date: string): LogRecord[] {
  return (logs[id] ?? [])
    .filter((record) => record.projectId === projectId && record.date === date)
    .sort((a, b) => a.id.localeCompare(b.id));
}

function splitLines(text: string): string[] {
  return text
    .split(/\n/)
    .map((line) => clean(line))
    .filter(Boolean);
}

function clean(text: string): string {
  return stripMoney(text);
}

function joinUnique(parts: string[]): string {
  return unique(parts.filter(Boolean)).join('; ');
}

function unique(parts: string[]): string[] {
  const seen = new Set<string>();
  const rows: string[] = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (!part || seen.has(key)) continue;
    seen.add(key);
    rows.push(part);
  }
  return rows;
}

function trimHours(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

function eachDate(from: string, to: string): string[] {
  const dates: string[] = [];
  let cursor = from;
  for (let guard = 0; guard < 14 && cursor <= to; guard += 1) {
    dates.push(cursor);
    cursor = addDaysIso(cursor, 1);
  }
  return dates;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function starts(bytes: Uint8Array, magic: number[]): boolean {
  if (bytes.length < magic.length) return false;
  return magic.every((byte, index) => bytes[index] === byte);
}
