import { initialDeliveries, rosterKey, withAttendanceFields } from './dayroll.ts';
import type { DayAttendance, DeliveryLine, LogRecord } from './state.ts';

export type FormKind = 'prestart' | 'costing';

export type FormPerson = {
  name: string;
  hours: string;
  notes: string;
};

/** What a form photo actually showed. Empty strings mean the form did not say. */
export type FormExtract = {
  date: string;
  weather: string;
  start: string;
  finish: string;
  crew: FormPerson[];
  plant: FormPerson[];
  deliveries: string[];
  work: string;
  area: string;
  hazards: string;
  delays: string;
  visitors: string;
  notes: string;
};

export type RosterHit = {
  id: string;
  name: string;
  kind: 'crew' | 'plant';
};

/** Fields the user has changed in this editing session. A blank field is not protected. */
export type FormGuard = {
  date: boolean;
  notes: boolean;
  fields: Set<string>;
  attendanceIds: Set<string>;
  /** Roster keys the user removed, so a later photo does not put them back. */
  removedKeys: Set<string>;
  deliveries: boolean;
};

export type FormChange = {
  id: string;
  label: string;
};

export type FormSnapshot = Pick<LogRecord, 'date' | 'notes' | 'fields' | 'attendance' | 'deliveryLines'>;

export type FormFill = {
  record: LogRecord;
  changes: FormChange[];
  previous: FormSnapshot;
};

export function emptyGuard(): FormGuard {
  return { date: false, notes: false, fields: new Set(), attendanceIds: new Set(), removedKeys: new Set(), deliveries: false };
}

export function emptyExtract(): FormExtract {
  return {
    date: '',
    weather: '',
    start: '',
    finish: '',
    crew: [],
    plant: [],
    deliveries: [],
    work: '',
    area: '',
    hazards: '',
    delays: '',
    visitors: '',
    notes: '',
  };
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function people(value: unknown): FormPerson[] {
  if (!Array.isArray(value)) return [];
  const rows: FormPerson[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const name = clean(row.name);
    if (!name) continue;
    rows.push({ name, hours: clean(row.hours), notes: clean(row.notes) });
  }
  return rows;
}

function lines(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(clean).filter(Boolean);
  if (typeof value === 'string') return value.split('\n').map((line) => line.trim()).filter(Boolean);
  return [];
}

export function parseFormExtract(value: unknown): FormExtract {
  const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return {
    date: isoDate(clean(row.date)),
    weather: clean(row.weather),
    start: clock(clean(row.start)),
    finish: clock(clean(row.finish)),
    crew: people(row.crew),
    plant: people(row.plant),
    deliveries: lines(row.deliveries),
    work: clean(row.work),
    area: clean(row.area),
    hazards: clean(row.hazards),
    delays: clean(row.delays),
    visitors: clean(row.visitors),
    notes: clean(row.notes),
  };
}

/** Australian day-first dates and ISO dates. Anything else is left blank. */
export function isoDate(text: string): string {
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return realDate(iso[1], iso[2], iso[3]);
  const dmy = text.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (!dmy) return '';
  const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
  return realDate(year, dmy[2].padStart(2, '0'), dmy[1].padStart(2, '0'));
}

function realDate(year: string, month: string, day: string): string {
  const value = `${year}-${month}-${day}`;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return '';
  const back = parsed.toISOString().slice(0, 10);
  return back === value ? value : '';
}

export function clock(text: string): string {
  const match = text.match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) return '';
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return '';
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function minutes(token: string): number | null {
  const compact = token.match(/^(\d{3,4})$/);
  if (compact) {
    const digits = compact[1].padStart(4, '0');
    const hour = Number(digits.slice(0, 2));
    const minute = Number(digits.slice(2));
    if (hour > 23 || minute > 59) return null;
    return hour * 60 + minute;
  }
  const shown = clock(token.includes(':') || token.includes('.') ? token : '');
  if (!shown) return null;
  const [hour, minute] = shown.split(':').map(Number);
  return hour * 60 + minute;
}

/** A number of hours, or the gap in a start-finish range. Blank when it is not written. */
export function hoursText(text: string): string {
  const cleanText = text.trim();
  if (!cleanText) return '';
  const range = cleanText.match(/(\d{1,2}[:.]\d{2}|\d{3,4})\s*(?:-|–|to)\s*(\d{1,2}[:.]\d{2}|\d{3,4})/i);
  if (range) {
    const start = minutes(range[1].replace('.', ':'));
    const finish = minutes(range[2].replace('.', ':'));
    if (start != null && finish != null && finish > start) {
      const hours = (finish - start) / 60;
      return String(Math.round(hours * 100) / 100);
    }
  }
  const plain = cleanText.match(/(\d+(?:\.\d+)?)/);
  if (!plain) return '';
  const value = Number(plain[1]);
  if (!Number.isFinite(value) || value <= 0 || value > 24) return '';
  return String(value);
}

function norm(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Use the roster spelling when one person or machine is the clear match. */
export function matchRoster(name: string, roster: readonly RosterHit[], kind: RosterHit['kind']): RosterHit | null {
  const needle = norm(name);
  if (!needle) return null;
  const pool = roster.filter((entry) => entry.kind === kind && norm(entry.name));
  const exact = pool.filter((entry) => norm(entry.name) === needle);
  if (exact.length === 1) return exact[0];
  const first = needle.split(' ')[0] ?? '';
  if (first.length >= 3 && needle.split(' ').length === 1) {
    const byFirst = pool.filter((entry) => norm(entry.name).split(' ')[0] === first);
    if (byFirst.length === 1) return byFirst[0];
  }
  if (needle.length >= 4) {
    const contains = pool.filter((entry) => {
      const rosterName = norm(entry.name);
      return rosterName.includes(needle) || needle.includes(rosterName);
    });
    if (contains.length === 1) return contains[0];
  }
  return null;
}

function workLine(extract: FormExtract): string {
  const area = extract.area.trim();
  const work = extract.work.trim();
  if (area && work && area.toLowerCase() !== work.toLowerCase()) return `${area}. ${work}`;
  return area || work;
}

function snapshot(record: LogRecord): FormSnapshot {
  return {
    date: record.date,
    notes: record.notes,
    fields: { ...record.fields },
    attendance: record.attendance?.map((row) => ({ ...row })),
    deliveryLines: record.deliveryLines?.map((line) => ({ ...line })),
  };
}

function writeField(fields: Record<string, string>, key: string, value: string, guard: FormGuard, label: string, changes: FormChange[]): Record<string, string> {
  const next = value.trim();
  if (!next || guard.fields.has(key) || (fields[key] ?? '').trim()) return fields;
  changes.push({ id: `field:${key}`, label: `${label} ${next}` });
  return { ...fields, [key]: next };
}

function personRow(kind: DayAttendance['kind'], person: FormPerson, roster: readonly RosterHit[]): DayAttendance {
  const match = matchRoster(person.name, roster, kind);
  const name = match?.name ?? person.name;
  return {
    id: match?.id || rosterKey(kind, name),
    name,
    kind,
    onSite: true,
    hours: hoursText(person.hours),
    notes: person.notes.trim(),
  };
}

function applyPeople(
  existing: readonly DayAttendance[],
  wanted: readonly FormPerson[],
  kind: DayAttendance['kind'],
  roster: readonly RosterHit[],
  guard: FormGuard,
  changes: FormChange[],
): DayAttendance[] {
  const others = existing.filter((row) => row.kind !== kind).map((row) => ({ ...row }));
  const mine = existing.filter((row) => row.kind === kind).map((row) => ({ ...row }));
  const incoming = wanted
    .map((person) => personRow(kind, person, roster))
    .filter((row) => row.name.trim() && !guard.removedKeys.has(rosterKey(kind, row.name)));
  if (incoming.length === 0) return [...others, ...mine];
  const guarded = mine.some((row) => guard.attendanceIds.has(row.id) || row.predicted !== true);
  if (!guarded) {
    for (const row of incoming) changes.push({ id: `person:${row.id}`, label: personLabel(row) });
    return [...others, ...incoming];
  }
  const rows = mine;
  for (const row of incoming) {
    const found = rows.find((item) => rosterKey(item.kind, item.name) === rosterKey(kind, row.name));
    if (!found) {
      rows.push(row);
      changes.push({ id: `person:${row.id}`, label: personLabel(row) });
      continue;
    }
    if (guard.attendanceIds.has(found.id)) continue;
    let changed = false;
    if (!found.hours.trim() && row.hours) {
      found.hours = row.hours;
      changed = true;
    }
    if (!found.notes.trim() && row.notes) {
      found.notes = row.notes;
      changed = true;
    }
    if (changed) changes.push({ id: `person:${found.id}`, label: personLabel(found) });
  }
  return [...others, ...rows];
}

function personLabel(row: DayAttendance): string {
  const hours = row.hours.trim() ? `, ${row.hours.trim()} h` : '';
  return `${row.name}${hours}`;
}

function applyDeliveries(record: LogRecord, texts: readonly string[], guard: FormGuard, changes: FormChange[]): DeliveryLine[] | undefined {
  if (guard.deliveries || texts.length === 0) return record.deliveryLines;
  const existing = initialDeliveries(record).map((line) => ({ ...line }));
  const known = new Set(existing.map((line) => line.text.trim().toLowerCase()).filter(Boolean));
  const added: DeliveryLine[] = [];
  for (const text of texts) {
    if (known.has(text.toLowerCase())) continue;
    known.add(text.toLowerCase());
    added.push({ id: `form-${rosterKey('crew', text)}`, text });
    changes.push({ id: 'delivery', label: `Delivery ${text}` });
  }
  if (added.length === 0) return record.deliveryLines ?? existing;
  const kept = existing.filter((line) => line.text.trim());
  return [...kept, ...added];
}

/**
 * Copy a form into the empty parts of a diary day.
 * A field that already has text, or that the user changed in this session, stays as it is.
 * Predicted names are still a suggestion, so a form can replace that set.
 */
export function applyFormExtract(record: LogRecord, extract: FormExtract, roster: readonly RosterHit[], guard: FormGuard): FormFill {
  const previous = snapshot(record);
  const changes: FormChange[] = [];
  let next: LogRecord = { ...record, fields: { ...record.fields } };
  if (!guard.date && extract.date && extract.date !== record.date) {
    next = { ...next, date: extract.date };
    changes.push({ id: 'date', label: `Date ${extract.date}` });
  }
  let fields = next.fields;
  fields = writeField(fields, 'weather', extract.weather, guard, 'Weather', changes);
  fields = writeField(fields, 'start', extract.start, guard, 'Start', changes);
  fields = writeField(fields, 'finish', extract.finish, guard, 'Finish', changes);
  fields = writeField(fields, 'chainage', workLine(extract), guard, 'Work', changes);
  fields = writeField(fields, 'hazards', extract.hazards, guard, 'Hazards', changes);
  fields = writeField(fields, 'delays', extract.delays, guard, 'Delays', changes);
  fields = writeField(fields, 'visitors', extract.visitors, guard, 'Visitors', changes);
  next = { ...next, fields };
  const legacyText = !record.attendance && ((record.fields.crew ?? '').trim() || (record.fields.plant ?? '').trim());
  if (!legacyText) {
    const attendance = applyPeople(applyPeople(record.attendance ?? [], extract.crew, 'crew', roster, guard, changes), extract.plant, 'plant', roster, guard, changes);
    const peopleChanged = changes.some((change) => change.id.startsWith('person:'));
    if (peopleChanged || record.attendance) next = { ...next, attendance };
  }
  const deliveryLines = applyDeliveries(record, extract.deliveries, guard, changes);
  if (deliveryLines) next = { ...next, deliveryLines };
  if (!guard.notes && !record.notes.trim() && extract.notes.trim()) {
    next = { ...next, notes: extract.notes.trim() };
    changes.push({ id: 'notes', label: `Notes ${extract.notes.trim()}` });
  }
  if (changes.length === 0) return { record, changes, previous };
  return { record: next.attendance ? withAttendanceFields(next) : next, changes, previous };
}

/** Put the filled fields back. Photos added with the form stay on the day. */
export function undoFormFill(current: LogRecord, previous: FormSnapshot): LogRecord {
  const restored: LogRecord = {
    ...current,
    date: previous.date,
    notes: previous.notes,
    fields: { ...previous.fields },
    attendance: previous.attendance?.map((row) => ({ ...row })),
    deliveryLines: previous.deliveryLines?.map((line) => ({ ...line })),
  };
  return restored.attendance ? withAttendanceFields(restored) : restored;
}
