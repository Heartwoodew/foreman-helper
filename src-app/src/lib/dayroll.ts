import { formatLogDate } from './dates.ts';
import { stripMoney } from './photonote.ts';
import type { RosterName } from './projects.ts';
import type { DayAttendance, DeliveryLine, HourEntry, LogRecord } from './state.ts';

export function rosterKey(kind: DayAttendance['kind'], name: string): string {
  return `${kind}:${name.trim().toLowerCase()}`;
}

/** A log that already lists people or machines is left as it was saved. */
export function needsCrewPrefill(record: LogRecord): boolean {
  if (record.attendance) return false;
  if ((record.fields.crew ?? '').trim() || (record.fields.plant ?? '').trim()) return false;
  return true;
}

export function previousDiary(logs: readonly LogRecord[], projectId: string, date: string): LogRecord | undefined {
  return logs
    .filter((record) => record.projectId === projectId && record.date < date)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))[0];
}

export function namesFromText(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((part) => part.trim().replace(/\s+\d+(\.\d+)?\s*h\b.*$/i, '').trim())
    .filter((part) => part.length > 0 && !/^\d+(\.\d+)?\s*h\b/i.test(part));
}

export function suggestAttendance(input: {
  crew: readonly { id: string; name: string }[];
  roster: readonly RosterName[];
  excluded: readonly string[];
  previous?: LogRecord;
}): DayAttendance[] {
  const excluded = new Set(input.excluded.map((item) => item.toLowerCase()));
  const rows = new Map<string, DayAttendance>();
  function add(name: string, kind: DayAttendance['kind'], id?: string) {
    const clean = name.trim();
    if (!clean) return;
    const key = rosterKey(kind, clean);
    if (excluded.has(key) || rows.has(key)) return;
    rows.set(key, { id: id || key, name: clean, kind, onSite: true, hours: '', notes: '' });
  }
  for (const member of input.crew) add(member.name, 'crew', member.id);
  for (const entry of input.roster) add(entry.name, entry.kind, entry.id);
  const previous = input.previous;
  if (previous?.attendance) {
    for (const row of previous.attendance) {
      if (row.onSite) add(row.name, row.kind, row.id);
    }
  } else if (previous) {
    for (const name of namesFromText(previous.fields.crew ?? '')) add(name, 'crew');
    for (const name of namesFromText(previous.fields.plant ?? '')) add(name, 'plant');
  }
  return [...rows.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

function attendanceLine(row: DayAttendance): string {
  return [row.name, row.hours.trim() ? `${row.hours.trim()} h` : '', row.notes.trim()].filter(Boolean).join(' · ');
}

function countsForTheDay(row: DayAttendance): boolean {
  return row.onSite && row.predicted !== true;
}

/** Ticked, confirmed names are what the diary text, the email draft, and the hours tally use. */
export function withAttendanceFields(record: LogRecord): LogRecord {
  const attendance = record.attendance ?? [];
  const crew = attendance.filter((row) => row.kind === 'crew' && countsForTheDay(row)).map(attendanceLine).join('\n');
  const plant = attendance.filter((row) => row.kind === 'plant' && countsForTheDay(row)).map(attendanceLine).join('\n');
  const deliveries = (record.deliveryLines ?? []).map((line) => line.text.trim()).filter(Boolean).join('\n');
  return { ...record, fields: { ...record.fields, crew, plant, deliveries } };
}

export function diaryHourId(recordId: string, personId: string): string {
  return `diary:${recordId}:${personId}`;
}

export function hoursWithAttendance(hours: readonly HourEntry[], record: LogRecord): HourEntry[] {
  const prefix = `diary:${record.id}:`;
  const kept = hours.filter((entry) => !entry.id.startsWith(prefix));
  const added: HourEntry[] = [];
  for (const row of record.attendance ?? []) {
    if (!countsForTheDay(row)) continue;
    const value = Number(row.hours);
    if (!Number.isFinite(value) || value <= 0) continue;
    added.push({
      id: diaryHourId(record.id, row.id),
      date: record.date,
      name: row.name,
      kind: row.kind,
      hours: Math.min(value, 24),
      notes: row.notes.trim(),
    });
  }
  return [...added, ...kept];
}

function weekdayIndex(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1)).getUTCDay();
}

function isWeekday(iso: string): boolean {
  const day = weekdayIndex(iso);
  return day !== 0 && day !== 6;
}

/** A suggestion is not part of the day until it is confirmed. */
export function confirmAttendance(rows: readonly DayAttendance[]): DayAttendance[] {
  return rows.map((row) => {
    if (!row.predicted) return row;
    const { predicted: _predicted, ...rest } = row;
    return rest;
  });
}

/** Notes, weather, photos, ticks, deliveries or marked work mean the day has started. */
export function hasRealDiaryEntry(record: LogRecord): boolean {
  if (record.notes.trim()) return true;
  if (record.photoIds.length > 0) return true;
  if ((record.prestartPhotoIds?.length ?? 0) > 0 || (record.costingPhotoIds?.length ?? 0) > 0) return true;
  if (Object.values(record.ticks).some(Boolean)) return true;
  if ((record.deliveryLines ?? []).some((line) => line.text.trim())) return true;
  const work = record.work;
  if (work && (work.status || work.lineIds.length > 0 || work.structureIds.length > 0 || work.box)) return true;
  for (const [key, value] of Object.entries(record.fields)) {
    if (key === 'crew' || key === 'plant' || key === 'deliveries') continue;
    if (value.trim()) return true;
  }
  return false;
}

/**
 * Predictions stay out of the hours tally until someone confirms them, edits a row,
 * or writes the first real part of the day. That first real entry confirms the set.
 */
export function settlePredictions(record: LogRecord): LogRecord {
  if (!record.attendance?.some((row) => row.predicted)) return record;
  if (!hasRealDiaryEntry(record)) return record;
  return withAttendanceFields({ ...record, attendance: confirmAttendance(record.attendance) });
}

/** Only today and later days with no crew or machines yet get a suggestion. */
export function shouldPredict(record: LogRecord, today: string): boolean {
  if (record.date < today) return false;
  return needsCrewPrefill(record);
}

/**
 * Names on site for most of the last five working days.
 * Recent days count more, and a matching weekday counts again.
 */
export function predictAttendance(records: readonly LogRecord[], projectId: string, date: string): DayAttendance[] {
  const byDate = new Map<string, LogRecord>();
  const ranked = records
    .filter((record) => record.projectId === projectId && record.date < date && isWeekday(record.date))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  for (const record of ranked) {
    if (byDate.has(record.date)) continue;
    const present = (record.attendance ?? []).some((row) => row.onSite && row.predicted !== true);
    const legacy = !record.attendance && ((record.fields.crew ?? '').trim() || (record.fields.plant ?? '').trim());
    if (present || legacy) byDate.set(record.date, record);
    if (byDate.size === 5) break;
  }
  const days = [...byDate.values()];
  if (days.length === 0) return [];
  const targetWeekday = weekdayIndex(date);
  const weights = days.map((day, index) => {
    const recency = days.length - index;
    return weekdayIndex(day.date) === targetWeekday ? recency * 2 : recency;
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const scores = new Map<string, { row: DayAttendance; score: number }>();
  days.forEach((day, index) => {
    const rows = day.attendance?.length
      ? day.attendance.filter((row) => row.onSite && row.predicted !== true)
      : [
          ...namesFromText(day.fields.crew ?? '').map((name) => ({ name, kind: 'crew' as const })),
          ...namesFromText(day.fields.plant ?? '').map((name) => ({ name, kind: 'plant' as const })),
        ].map((row) => ({ id: rosterKey(row.kind, row.name), name: row.name, kind: row.kind, onSite: true, hours: '', notes: '' }));
    for (const row of rows) {
      const key = rosterKey(row.kind, row.name);
      const current = scores.get(key);
      if (current) current.score += weights[index];
      else scores.set(key, { row: { ...row, id: key, hours: '', notes: '' }, score: weights[index] });
    }
  });
  return [...scores.values()]
    .filter((item) => item.score * 2 >= total)
    .map((item) => ({ ...item.row, onSite: true, hours: '', notes: '', predicted: true }))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

const REPEAT_FIELDS = ['start', 'finish', 'chainage', 'hazards'] as const;

/** A saved crew, a note, a photo, or any other real field means this log is not empty. */
export function diaryHasEntries(record: LogRecord): boolean {
  if (record.attendance) return true;
  if (hasRealDiaryEntry(record)) return true;
  if ((record.fields.crew ?? '').trim() || (record.fields.plant ?? '').trim()) return true;
  return false;
}

function carryContent(record: LogRecord): boolean {
  const people = (record.attendance ?? []).some((row) => row.onSite && row.predicted !== true);
  const legacy = Boolean((record.fields.crew ?? '').trim() || (record.fields.plant ?? '').trim());
  const detail = REPEAT_FIELDS.some((key) => (record.fields[key] ?? '').trim());
  const work = record.work;
  const area = Boolean(work && (work.lineIds.length > 0 || work.structureIds.length > 0 || work.status || work.box));
  return people || legacy || detail || area;
}

/** Yesterday when it has something to copy, otherwise the most recent earlier log that does. */
export function carrySource(logs: readonly LogRecord[], projectId: string, date: string): LogRecord | undefined {
  return logs
    .filter((record) => record.projectId === projectId && record.date < date && carryContent(record))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))[0];
}

const HOUR = /^(\d+(?:\.\d+)?)\s*h\b/i;

function parseRosterLine(line: string, kind: DayAttendance['kind']): DayAttendance | null {
  const parts = line.split('·').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  let name = parts[0] ?? '';
  let hours = '';
  let notes = '';
  if (parts.length >= 2 && HOUR.test(parts[1] ?? '')) {
    hours = HOUR.exec(parts[1] ?? '')?.[1] ?? '';
    notes = parts.slice(2).join(' · ');
  } else if (parts.length >= 2) {
    notes = parts.slice(1).join(' · ');
  } else {
    const comma = name.match(/^(.*?)\s*,\s*(\d+(?:\.\d+)?)\s*h\b(?:\s*(.*))?$/i);
    if (comma) {
      name = comma[1]?.trim() ?? '';
      hours = comma[2] ?? '';
      notes = comma[3]?.trim() ?? '';
    }
  }
  name = name.replace(/,\s*$/, '').trim();
  if (!name || HOUR.test(name)) return null;
  return { id: rosterKey(kind, name), name, kind, onSite: true, hours, notes: stripMoney(notes) };
}

function carriedPeople(source: LogRecord): DayAttendance[] {
  const rows = new Map<string, DayAttendance>();
  function add(row: DayAttendance) {
    const key = rosterKey(row.kind, row.name);
    if (!row.name.trim() || rows.has(key)) return;
    rows.set(key, {
      id: row.id || key,
      name: row.name.trim(),
      kind: row.kind,
      onSite: true,
      hours: row.hours.trim(),
      notes: stripMoney(row.notes),
    });
  }
  if (source.attendance) {
    for (const row of source.attendance) {
      if (!row.onSite || row.predicted) continue;
      add(row);
    }
  } else {
    for (const line of (source.fields.crew ?? '').split('\n')) {
      const row = parseRosterLine(line, 'crew');
      if (row) add(row);
    }
    for (const line of (source.fields.plant ?? '').split('\n')) {
      const row = parseRosterLine(line, 'plant');
      if (row) add(row);
    }
  }
  return [...rows.values()];
}

/** `Copied from Mon 14 Dec, edit as needed` */
export function carryNote(iso: string): string {
  const full = formatLogDate(iso);
  const short = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? full.replace(/\s+\d{4}$/, '') : iso;
  return `Copied from ${short}, edit as needed`;
}

/**
 * A brand-new empty diary picks up yesterday's crew, machines, hours, work area
 * and the site details that repeat. Photos, photo notes, weather, delays, holds
 * and sign-offs stay on the old day. Money is stripped before the crew can see it.
 */
export function prefillNewDiary(record: LogRecord, history: readonly LogRecord[]): LogRecord {
  if (diaryHasEntries(record)) return record;
  const source = carrySource(history, record.projectId, record.date);
  if (!source) return record;
  const fields = { ...record.fields };
  for (const key of REPEAT_FIELDS) {
    const value = stripMoney(source.fields[key] ?? '');
    if (value) fields[key] = value;
  }
  const work = source.work;
  return withAttendanceFields({
    ...record,
    carriedFrom: source.date,
    attendance: carriedPeople(source),
    fields,
    deliveryLines: record.deliveryLines ?? [],
    work: {
      lineIds: [...(work?.lineIds ?? [])],
      structureIds: [...(work?.structureIds ?? [])],
      status: work?.status ?? '',
      box: work?.box ? { ...work.box } : null,
    },
  });
}

/** Drop the copied crew, machines, hours and repeating details. Photos and weather stay. */
export function clearCarriedDiary(record: LogRecord): LogRecord {
  if (!record.carriedFrom) return record;
  const fields = { ...record.fields };
  for (const key of [...REPEAT_FIELDS, 'crew', 'plant'] as const) delete fields[key];
  const { carriedFrom: _gone, ...rest } = record;
  return withAttendanceFields({
    ...rest,
    attendance: [],
    fields,
    work: { lineIds: [], structureIds: [], status: '', box: null },
  });
}

/** A new day starts with no deliveries. An older log keeps the text it already has. */
export function initialDeliveries(record: LogRecord): DeliveryLine[] {
  if (record.deliveryLines) return record.deliveryLines;
  const text = record.fields.deliveries?.trim() ?? '';
  if (!text) return [];
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => ({ id: `kept-${record.id}-${index}`, text: line }));
}
