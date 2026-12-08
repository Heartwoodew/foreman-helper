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

/** Ticked names are what the diary text, the email draft, and the hours tally use. */
export function withAttendanceFields(record: LogRecord): LogRecord {
  const attendance = record.attendance ?? [];
  const crew = attendance.filter((row) => row.kind === 'crew' && row.onSite).map(attendanceLine).join('\n');
  const plant = attendance.filter((row) => row.kind === 'plant' && row.onSite).map(attendanceLine).join('\n');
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
    if (!row.onSite) continue;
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
