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
