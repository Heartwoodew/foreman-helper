import { logById, type LogConfig } from '../content/logs.ts';
import { toCsv } from './csv.ts';
import { addDaysIso, formatLogDate, weekEndIso, weekStartIso } from './dates.ts';
import { collectGallery, photoSummaryLine, photosToCsv } from './gallery.ts';
import { chipText, diaryPhotoLine, matchBook, placeForPhoto, tagsForPhotos } from './photolocate.ts';
import { cleanPhotoNote } from './photonote.ts';
import { projectFileSlug, projectLabel, type Project } from './projects.ts';
import { LOG_IDS, type LogId, type LogRecord, type PhotoMeta } from './state.ts';

/**
 * Builds a plain-text draft for the phone's mail app.
 * Nothing in this module sends email. Callers only open a mailto link or the share sheet.
 */

export const MAILTO_LIMIT = 1800;
export const IOS_MAILTO_LIMIT = 1500;

const ATTACH_NOTE = 'The full records are attached. Check them, then send this yourself.';
const PASTE_NOTE = 'The full log is copied. Paste it into this draft if it is missing, then send it yourself.';

export type MailFile = { name: string; text: string; type: string };

export type ComposedMail = {
  to: string;
  subject: string;
  preview: string;
  files: MailFile[];
  attachCsv: boolean;
  textName: string;
};

export type Outgoing =
  | { action: 'mailto'; url: string; download: MailFile[] }
  | { action: 'share'; title: string; text: string; files: MailFile[]; download: MailFile[] }
  | { action: 'copy-mailto'; url: string; copyText: string; download: MailFile[] };

type LogsBag = Partial<Record<LogId, LogRecord[]>>;

type Section = { title: string; lines: string[] };

const SECTION_TITLES = [
  'Diary notes',
  'Photos',
  'Weather',
  'People and plant',
  'Levels',
  'Lime',
  'Pipes',
  'Tests',
  'Issues and defects',
] as const;

const COUNT_LABELS: Record<LogId, string> = {
  diary: 'Diary',
  prestart: 'Prestart',
  dewatering: 'Water tests',
  ass: 'Lime',
  pipe: 'Pipes',
  compaction: 'Compaction tests',
  traffic: 'Traffic inspections',
};

export function emailOrBlank(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 120) return '';
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(trimmed)) return '';
  return trimmed;
}

export function isIosClient(input: { userAgent: string; platform?: string; maxTouchPoints?: number }): boolean {
  return /iPad|iPhone|iPod/.test(input.userAgent) || (input.platform === 'MacIntel' && (input.maxTouchPoints ?? 0) > 1);
}

export function mailtoHref(to: string, subject: string, body: string): string {
  const params = new URLSearchParams();
  params.set('subject', subject);
  params.set('body', body);
  return `mailto:${to}?${params.toString().replace(/\+/g, '%20')}`;
}

export function recordsToCsv(config: LogConfig, records: LogRecord[]): string {
  const diary = config.id === 'diary';
  const headers = ['Date', ...config.fields.map((field) => field.label), ...config.ticks.map((tick) => tick.text), 'Notes', 'Photo count', ...(diary ? ['Prestart record', 'Daily costing diary'] : [])];
  const rows = records.map((record) => [
    record.date,
    ...config.fields.map((field) => record.fields[field.key] ?? ''),
    ...config.ticks.map((tick) => (record.ticks[tick.id] ? 'yes' : 'no')),
    record.notes,
    record.photoIds.length,
    ...(diary ? [record.prestartPhotoIds?.length ? String(record.prestartPhotoIds.length) : 'missing', record.costingPhotoIds?.length ? String(record.costingPhotoIds.length) : 'missing'] : []),
  ]);
  return toCsv(headers, rows);
}

export function composeDaily(logs: LogsBag, project: Project, date: string, photoMeta: Record<string, PhotoMeta> = {}): ComposedMail {
  const sections = buildDay(logs, project.id, date, photoMeta);
  const when = formatLogDate(date);
  const label = projectLabel(project);
  const preview = formatEmail(headerBlock(project, when), summariseDay(label, when, sections), sectionsText(sections));
  return {
    to: emailOrBlank(project.reportTo),
    subject: `Daily log – ${label} – ${when}`,
    preview,
    files: mailFiles(logs, project, date, date, photoMeta),
    attachCsv: false,
    textName: fileName('daily-log', label, date, date, 'txt'),
  };
}

export function composeWeekly(logs: LogsBag, project: Project, anyDayInWeek: string, photoMeta: Record<string, PhotoMeta> = {}): ComposedMail {
  const start = weekStartIso(anyDayInWeek);
  const end = weekEndIso(anyDayInWeek);
  const label = projectLabel(project);
  const range = `${formatLogDate(start)} to ${formatLogDate(end)}`;
  const days = eachDate(start, end).map((date) => ({ date, sections: buildDay(logs, project.id, date, photoMeta) }));
  const filled = days.filter((day) => day.sections.length > 0);
  const body = filled
    .map((day) => `${formatLogDate(day.date)}\n${sectionsText(day.sections)}`)
    .join('\n\n');
  const preview = formatEmail(headerBlock(project, range), summariseWeek(label, start, end, filled), body);
  return {
    to: emailOrBlank(project.reportTo),
    subject: `Weekly log – ${label} – ${range}`,
    preview,
    files: mailFiles(logs, project, start, end, photoMeta),
    attachCsv: false,
    textName: fileName('weekly-log', label, start, end, 'txt'),
  };
}

/** Every log on the project, from the first dated entry through today. The body stays short. */
export function composeComplete(logs: LogsBag, project: Project, today: string, photoMeta: Record<string, PhotoMeta> = {}): ComposedMail {
  const label = projectLabel(project);
  const span = logSpan(logs, project.id, today);
  const range = `${formatLogDate(span.from)} to ${formatLogDate(span.to)}`;
  const counts = LOG_IDS.map((id) => ({
    label: COUNT_LABELS[id],
    count: rows(logs, id).filter((record) => record.projectId === project.id && inRange(record.date, span.from, span.to)).length,
  })).filter((item) => item.count > 0);
  const total = counts.reduce((sum, item) => sum + item.count, 0);
  const summary =
    total === 0
      ? `${range}, ${label}. No logs on this project yet.`
      : `${range}, ${label}. ${total} ${total === 1 ? 'entry' : 'entries'}. ${counts.map((item) => `${item.label}: ${item.count}`).join('. ')}.`;
  const tail =
    total === 0
      ? 'Nothing to attach. Check the draft and send it yourself.'
      : 'The entries are attached as CSV when the phone can share files. Check the draft and send it yourself.';
  const preview = formatEmail(`${headerBlock(project, `Complete job log\n${range}`)}`, `${summary}\n\n${tail}`, '');
  return {
    to: emailOrBlank(project.reportTo),
    subject: `Complete job log – ${label} – ${range}`,
    preview,
    files: mailFiles(logs, project, span.from, span.to, photoMeta),
    attachCsv: total > 0,
    textName: fileName('complete-job-log', label, span.from, span.to, 'txt'),
  };
}

export function outgoingPlan(input: {
  to: string;
  subject: string;
  preview: string;
  files: MailFile[];
  attachCsv: boolean;
  ios: boolean;
  shareText: boolean;
  shareFiles: boolean;
  textName?: string;
}): Outgoing {
  const limit = input.ios ? IOS_MAILTO_LIMIT : MAILTO_LIMIT;
  const to = emailOrBlank(input.to);
  const preview = input.preview.trim();
  const previewFits = mailtoHref(to, input.subject, preview).length <= limit;
  const csv = input.attachCsv || !previewFits ? input.files : [];
  const textFile: MailFile[] = !previewFits
    ? [{ name: input.textName?.trim() || 'log.txt', text: `${preview}\n`, type: 'text/plain;charset=utf-8' }]
    : [];
  const bundle = [...csv, ...textFile];
  if (bundle.length > 0 && input.shareFiles) {
    const text = previewFits ? preview : clampBody(to, input.subject, shortBody(preview, ATTACH_NOTE), limit);
    return { action: 'share', title: input.subject, text, files: bundle, download: [] };
  }
  if (!previewFits && input.shareText) {
    return { action: 'share', title: input.subject, text: preview, files: [], download: csv };
  }
  if (!previewFits) {
    return {
      action: 'copy-mailto',
      url: mailtoHref(to, input.subject, clampBody(to, input.subject, shortBody(preview, PASTE_NOTE), limit)),
      copyText: preview,
      download: bundle,
    };
  }
  return { action: 'mailto', url: mailtoHref(to, input.subject, preview), download: csv };
}

function headerBlock(project: Project, lines: string): string {
  const label = projectLabel(project);
  const number = project.number.trim();
  const title = number ? `${label} (${number})` : label;
  return `${title}\n${lines}`;
}

function formatEmail(header: string, summary: string, rest: string): string {
  const chunks = [header.trim(), `Summary\n${summary.trim()}`];
  if (rest.trim()) chunks.push(rest.trim());
  return `${chunks.join('\n\n')}\n`;
}

function sectionsText(sections: Section[]): string {
  return sections.map((section) => `${section.title}\n${section.lines.join('\n')}`).join('\n\n');
}

function summariseDay(project: string, when: string, sections: Section[]): string {
  if (sections.length === 0) return `${when}, ${project}. No records for this day.`;
  return `${when}, ${project}. ${sentenceList(sections.map(sectionPhrase))} recorded.`;
}

function summariseWeek(project: string, start: string, end: string, days: { date: string; sections: Section[] }[]): string {
  const range = `${formatLogDate(start)} to ${formatLogDate(end)}`;
  if (days.length === 0) return `${range}, ${project}. No records this week.`;
  const merged = mergeSections(days.flatMap((day) => day.sections));
  const when = days.map((day) => formatLogDate(day.date)).join(', ');
  return `${range}, ${project}. Records on ${when}. ${sentenceList(merged.map(sectionPhrase))} recorded.`;
}

function sectionPhrase(section: Section): string {
  const count = section.lines.length;
  switch (section.title) {
    case 'Diary notes':
      return 'diary notes';
    case 'Photos':
      return count === 1 ? '1 photo' : `${count} photos`;
    case 'Weather':
      return 'weather';
    case 'People and plant':
      return 'people and plant';
    case 'Levels':
      return 'levels';
    case 'Lime':
      return count === 1 ? '1 lime entry' : `${count} lime entries`;
    case 'Pipes':
      return count === 1 ? '1 pipe' : `${count} pipes`;
    case 'Tests':
      return count === 1 ? '1 test' : `${count} tests`;
    case 'Issues and defects':
      return count === 1 ? '1 defect' : `${count} defects`;
    default:
      return section.title.toLowerCase();
  }
}

function sentenceList(parts: string[]): string {
  const clean = parts.filter(Boolean);
  if (clean.length === 0) return 'Nothing';
  const head = clean[0] ? clean[0].charAt(0).toUpperCase() + clean[0].slice(1) : '';
  if (clean.length === 1) return head;
  if (clean.length === 2) return `${head} and ${clean[1]}`;
  return `${head}, ${clean.slice(1, -1).join(', ')} and ${clean[clean.length - 1]}`;
}

function mergeSections(sections: Section[]): Section[] {
  const buckets = new Map<string, string[]>();
  for (const section of sections) {
    const list = buckets.get(section.title) ?? [];
    list.push(...section.lines);
    buckets.set(section.title, list);
  }
  return SECTION_TITLES.filter((title) => buckets.has(title)).map((title) => ({ title, lines: buckets.get(title) ?? [] }));
}

function buildDay(logs: LogsBag, projectId: string, date: string, photoMeta: Record<string, PhotoMeta> = {}): Section[] {
  const onDay = (id: LogId) =>
    rows(logs, id)
      .filter((record) => record.projectId === projectId && record.date === date)
      .sort((a, b) => a.id.localeCompare(b.id));
  const buckets = new Map<string, string[]>();
  const add = (title: string, line: string) => {
    const text = line.trim();
    if (!text) return;
    const list = buckets.get(title) ?? [];
    list.push(text);
    buckets.set(title, list);
  };

  for (const record of onDay('diary')) addDiary(add, record, photoMeta);
  for (const record of onDay('prestart')) addPrestart(add, record, photoMeta);
  for (const record of onDay('dewatering')) addWater(add, record, photoMeta);
  for (const record of onDay('ass')) addLime(add, record, photoMeta);
  for (const record of onDay('pipe')) addPipe(add, record, photoMeta);
  for (const record of onDay('compaction')) addCompaction(add, record, photoMeta);
  for (const record of onDay('traffic')) addTraffic(add, record, photoMeta);
  for (const photo of collectGallery(logs, photoMeta, projectId).filter((item) => item.date === date)) {
    add('Photos', photoSummaryLine(photo));
  }

  return SECTION_TITLES.filter((title) => buckets.has(title)).map((title) => ({ title, lines: buckets.get(title) ?? [] }));
}

function addDiary(add: (title: string, line: string) => void, record: LogRecord, photoMeta?: Record<string, PhotoMeta>): void {
  const config = logById('diary');
  if (!config) return;
  const notes = [record.notes.trim(), prefixed('Deliveries', shown(config, record, 'deliveries')), photoNote(record, photoMeta), documentNote(record)].filter(Boolean);
  if (notes.length > 0) add('Diary notes', notes.join('\n'));
  const weather = shown(config, record, 'weather');
  if (weather) add('Weather', weather);
  const crew = shown(config, record, 'crew');
  if (crew) add('People and plant', `Crew: ${crew}`);
  const plant = shown(config, record, 'plant');
  if (plant) add('People and plant', `Plant: ${plant}`);
  const visitors = shown(config, record, 'visitors');
  if (visitors) add('People and plant', `Visitors: ${visitors}`);
  const chainage = shown(config, record, 'chainage');
  if (chainage) add('Levels', `Chainage or area: ${chainage}`);
  const delays = shown(config, record, 'delays');
  if (delays) add('Issues and defects', `Delays: ${delays}`);
}

function addPrestart(add: (title: string, line: string) => void, record: LogRecord, photoMeta?: Record<string, PhotoMeta>): void {
  const config = logById('prestart');
  if (!config) return;
  const crew = shown(config, record, 'crew');
  const done = config.ticks.filter((tick) => record.ticks[tick.id]).length;
  if (!crew && done === 0 && !record.notes.trim() && record.photoIds.length === 0) return;
  add('People and plant', joinParts([`Prestart: ${done} of ${config.ticks.length} checked`, crew, photoNote(record, photoMeta)]));
  if (record.notes.trim()) add('Issues and defects', `Prestart: ${record.notes.trim()}`);
}

function addWater(add: (title: string, line: string) => void, record: LogRecord, photoMeta?: Record<string, PhotoMeta>): void {
  const config = logById('dewatering');
  if (!config) return;
  const ph = shown(config, record, 'ph');
  const oxygen = shown(config, record, 'oxygen');
  const limits = shown(config, record, 'withinLimits');
  const line = joinParts([
    shown(config, record, 'time'),
    shown(config, record, 'location'),
    ph ? `pH ${ph}` : '',
    shown(config, record, 'turbidity'),
    oxygen ? `DO ${oxygen}` : '',
    shown(config, record, 'flow'),
    limits ? `Within limits: ${limits}` : '',
    photoNote(record, photoMeta),
  ]);
  if (line || record.notes.trim()) add('Tests', withNotes(line || 'Water test', record.notes));
  if (record.fields.withinLimits === 'no' || (record.fields.action ?? '').trim()) {
    add('Issues and defects', joinParts(['Water test outside the plan', shown(config, record, 'time'), shown(config, record, 'location'), shown(config, record, 'action')]));
  }
}

function addLime(add: (title: string, line: string) => void, record: LogRecord, photoMeta?: Record<string, PhotoMeta>): void {
  const config = logById('ass');
  if (!config) return;
  const net = shown(config, record, 'netAcidity');
  const ph = shown(config, record, 'phkcl');
  const line = joinParts([
    shown(config, record, 'batch'),
    shown(config, record, 'location'),
    shown(config, record, 'volume'),
    shown(config, record, 'lime'),
    shown(config, record, 'product'),
    shown(config, record, 'verification'),
    net ? `net acidity ${net}` : '',
    ph ? `pHKCl ${ph}` : '',
    photoNote(record, photoMeta),
  ]);
  if (line || record.notes.trim()) add('Lime', withNotes(line || 'Lime', record.notes));
  if (record.fields.verification === 'fail' || record.fields.verification === 'retreated') {
    add('Issues and defects', joinParts(['Lime', shown(config, record, 'batch'), shown(config, record, 'verification')]));
  }
}

function addPipe(add: (title: string, line: string) => void, record: LogRecord, photoMeta?: Record<string, PhotoMeta>): void {
  const config = logById('pipe');
  if (!config) return;
  const id = shown(config, record, 'pipeId') || shown(config, record, 'lot') || 'Pipe';
  const from = shown(config, record, 'fromCh');
  const to = shown(config, record, 'toCh');
  const upstream = shown(config, record, 'usInvert');
  const downstream = shown(config, record, 'dsInvert');
  const grade = shown(config, record, 'grade');
  const levelBits = [id];
  if (from || to) levelBits.push(`chainage ${[from, to].filter(Boolean).join(' to ')}`);
  if (upstream || downstream) levelBits.push(`invert ${[upstream, downstream].filter(Boolean).join(' to ')}`);
  if (grade) levelBits.push(grade);
  if (levelBits.length > 1) add('Levels', levelBits.join(', '));
  const lot = shown(config, record, 'lot');
  const pipeId = shown(config, record, 'pipeId');
  const line = joinParts([
    pipeId || lot,
    shown(config, record, 'dn'),
    grade,
    shown(config, record, 'bedding'),
    shown(config, record, 'joint'),
    pipeId && lot ? `lot ${lot}` : '',
    photoNote(record, photoMeta),
  ]);
  if (!line && !record.notes.trim() && levelBits.length < 2) return;
  if (line || record.notes.trim()) add('Pipes', withNotes(line || id, record.notes));
}

function addCompaction(add: (title: string, line: string) => void, record: LogRecord, photoMeta?: Record<string, PhotoMeta>): void {
  const config = logById('compaction');
  if (!config) return;
  const ratio = shown(config, record, 'ratio');
  const target = shown(config, record, 'target');
  const moisture = shown(config, record, 'moisture');
  const line = joinParts([
    shown(config, record, 'lot'),
    shown(config, record, 'location'),
    shown(config, record, 'zone'),
    shown(config, record, 'method'),
    ratio,
    target ? `target ${target}` : '',
    moisture ? `moisture ${moisture}` : '',
    shown(config, record, 'fieldDry'),
    shown(config, record, 'mdd'),
    shown(config, record, 'result'),
    photoNote(record, photoMeta),
  ]);
  if (line || record.notes.trim()) add('Tests', withNotes(line || 'Compaction test', record.notes));
  if (record.fields.result === 'fail') {
    add('Issues and defects', joinParts(['Compaction fail', shown(config, record, 'lot'), shown(config, record, 'location'), ratio]));
  }
}

function addTraffic(add: (title: string, line: string) => void, record: LogRecord, photoMeta?: Record<string, PhotoMeta>): void {
  const config = logById('traffic');
  if (!config) return;
  const defects = shown(config, record, 'defects');
  const tgs = shown(config, record, 'tgs');
  const location = shown(config, record, 'location');
  const checked = config.ticks.filter((tick) => record.ticks[tick.id]).length;
  if (defects || record.notes.trim()) {
    add(
      'Issues and defects',
      joinParts(['Traffic', tgs ? `TGS ${tgs}` : '', location, defects, record.notes.trim(), photoNote(record, photoMeta)]),
    );
    return;
  }
  if (checked === 0 && !tgs && !location && record.photoIds.length === 0) return;
  add(
    'Tests',
    joinParts(['Traffic inspection', tgs ? `TGS ${tgs}` : '', location, `${checked} of ${config.ticks.length} checked`, photoNote(record, photoMeta)]),
  );
}

function shown(config: LogConfig, record: LogRecord, key: string): string {
  const raw = (record.fields[key] ?? '').trim();
  if (!raw) return '';
  const field = config.fields.find((item) => item.key === key);
  const option = field?.options?.find((item) => item.value === raw);
  if (option && (option.value === '' || option.label === 'Not set')) return '';
  const text = (option ? option.label : raw).trim();
  if (!text) return '';
  return field?.unit ? `${text} ${field.unit}` : text;
}

function documentNote(record: LogRecord): string {
  if (!Array.isArray(record.prestartPhotoIds) && !Array.isArray(record.costingPhotoIds)) return '';
  const line = (label: string, ids: string[] | undefined) => {
    if (!Array.isArray(ids)) return '';
    if (ids.length === 0) return `${label}: missing`;
    return ids.length === 1 ? `${label}: 1 photo` : `${label}: ${ids.length} photos`;
  };
  return [line('Prestart record', record.prestartPhotoIds), line('Daily costing diary', record.costingPhotoIds)].filter(Boolean).join('\n');
}

function photoNote(record: LogRecord, photoMeta?: Record<string, PhotoMeta>): string {
  if (record.photoIds.length === 0) return '';
  const tags = tagsForPhotos(record.photoIds, photoMeta);
  const summary = diaryPhotoLine(tags);
  const captions = photoCaptions(record, photoMeta);
  const count = summary
    ? record.photoIds.length - tags.length > 0
      ? `${summary}, other (${record.photoIds.length - tags.length})`
      : summary
    : record.photoIds.length === 1
      ? '1 photo'
      : `${record.photoIds.length} photos`;
  return captions ? `${count}\n${captions}` : count;
}

function photoCaptions(record: LogRecord, photoMeta?: Record<string, PhotoMeta>): string {
  if (!photoMeta) return '';
  const book = matchBook();
  const lines: string[] = [];
  for (const id of record.photoIds) {
    const note = cleanPhotoNote(photoMeta[id]?.note ?? '');
    if (!note) continue;
    const { match } = placeForPhoto(photoMeta[id], book.structures, book.pipes);
    lines.push(`${match ? chipText(match) : 'Photo'}: ${note}`);
  }
  return lines.join('\n');
}

function prefixed(label: string, value: string): string {
  return value ? `${label}: ${value}` : '';
}

function joinParts(parts: string[]): string {
  return parts.map((part) => part.trim()).filter(Boolean).join(' · ');
}

function withNotes(line: string, notes: string): string {
  const extra = notes.trim();
  if (!line && extra) return extra;
  if (!extra) return line;
  return `${line} — ${extra}`;
}

function rows(logs: LogsBag, id: LogId): LogRecord[] {
  const list = logs[id];
  return Array.isArray(list) ? list : [];
}

function inRange(date: string, from: string, to: string): boolean {
  return isIsoDate(date) && date >= from && date <= to;
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function eachDate(from: string, to: string): string[] {
  const dates: string[] = [];
  let cursor = from;
  for (let guard = 0; guard < 370 && cursor <= to; guard += 1) {
    dates.push(cursor);
    cursor = addDaysIso(cursor, 1);
  }
  return dates;
}

function logSpan(logs: LogsBag, projectId: string, today: string): { from: string; to: string } {
  const dates: string[] = [];
  for (const id of LOG_IDS) {
    for (const record of rows(logs, id)) {
      if (record.projectId === projectId && isIsoDate(record.date)) dates.push(record.date);
    }
  }
  if (dates.length === 0) return { from: today, to: today };
  dates.sort();
  const first = dates[0] ?? today;
  const last = dates[dates.length - 1] ?? today;
  const end = today > last ? today : last;
  return { from: first, to: isIsoDate(end) ? end : today };
}

function mailFiles(logs: LogsBag, project: Project, from: string, to: string, photoMeta: Record<string, PhotoMeta>): MailFile[] {
  const files = csvFiles(logs, project, from, to);
  const photos = collectGallery(logs, photoMeta, project.id).filter((photo) => inRange(photo.date, from, to));
  if (photos.length === 0) return files;
  files.push({
    name: fileName('photos', projectLabel(project), from, to, 'csv'),
    text: photosToCsv(photos),
    type: 'text/csv;charset=utf-8',
  });
  return files;
}

function csvFiles(logs: LogsBag, project: Project, from: string, to: string): MailFile[] {
  const label = projectLabel(project);
  const files: MailFile[] = [];
  for (const id of LOG_IDS) {
    const config = logById(id);
    if (!config) continue;
    const records = rows(logs, id)
      .filter((record) => record.projectId === project.id && inRange(record.date, from, to))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    if (records.length === 0) continue;
    files.push({
      name: fileName(config.id, label, from, to, 'csv'),
      text: recordsToCsv(config, records),
      type: 'text/csv;charset=utf-8',
    });
  }
  return files;
}

function fileName(prefix: string, label: string, from: string, to: string, extension: string): string {
  const span = from === to ? from : `${from}-to-${to}`;
  return `${prefix}-${projectFileSlug(label)}-${span}.${extension}`;
}

function shortBody(preview: string, note: string): string {
  return `${extractSummary(preview)}\n\n${note}`.trim();
}

function extractSummary(preview: string): string {
  const lines = preview.split('\n');
  const start = lines.findIndex((line) => line.trim() === 'Summary');
  if (start < 0) return lines.slice(0, 12).join('\n').trim();
  const after = lines.slice(start + 1);
  const blank = after.findIndex((line) => line.trim() === '');
  const summary = (blank < 0 ? after : after.slice(0, blank)).join('\n').trim();
  const head = lines.slice(0, start).join('\n').trim();
  return `${head}\n\nSummary\n${summary}`.trim();
}

function clampBody(to: string, subject: string, body: string, limit: number): string {
  let next = body.trim();
  while (mailtoHref(to, subject, next).length > limit && next.length > 48) {
    next = next.slice(0, Math.floor(next.length * 0.75)).trim();
  }
  return next;
}
