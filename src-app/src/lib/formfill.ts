import { initialDeliveries, rosterKey, withAttendanceFields } from './dayroll.ts';
import type { DayAttendance, DeliveryLine, LogRecord } from './state.ts';

export type FormKind = 'prestart' | 'costing';

export type FormPerson = {
  name: string;
  hours: string;
  notes: string;
  /** Fleet or plant number, when the form showed one. */
  fleet?: string;
  /** Registration, when the form showed one. */
  rego?: string;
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
  /** Optional, when a plant list stores a fleet number separately from the name. */
  fleet?: string;
  /** Optional, when a plant list stores a registration separately from the name. */
  rego?: string;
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

/** Drop rates and dollar amounts. Crew never see prices, and those fields stay out of the log. */
export function withoutMoney(text: string): string {
  return text
    .replace(/\$\s*\d[\d,]*(?:\.\d+)?/g, '')
    .replace(/\b(?:aud|rate|price|cost|charge|pay)\b\s*:?\s*\$?\s*\d[\d,]*(?:\.\d+)?/gi, '')
    .replace(/\b\d[\d,]*(?:\.\d+)?\s*\/\s*(?:hr|hour|hours|day)\b/gi, '')
    .replace(/\s*\/\s*(?:hr|hour|hours|day)\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,./\-–]+|[\s,./\-–]+$/g, '')
    .trim();
}

function codeToken(value: string): string {
  const token = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (token.length < 3 || token.length > 10) return '';
  if (!/\d/.test(token)) return '';
  if (/^\d+t$/.test(token)) return '';
  return token;
}

/** Fleet numbers and registrations hidden in a written name, such as EX-12. */
export function codeTokens(value: string): string[] {
  const parts = value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const tokens = new Set<string>();
  for (const part of parts) {
    const token = codeToken(part);
    if (token) tokens.add(token);
  }
  for (let index = 0; index < parts.length - 1; index += 1) {
    const glued = codeToken(parts[index] + parts[index + 1]);
    if (glued) tokens.add(glued);
  }
  const whole = codeToken(parts.join(''));
  if (whole) tokens.add(whole);
  return [...tokens];
}

function machineName(written: string, type: string, fleet: string, rego: string): string {
  const label = withoutMoney(written || type);
  const extras = [fleet, rego].map((item) => item.trim()).filter((item) => item && !label.toLowerCase().includes(item.toLowerCase()));
  return [label, ...extras].join(' ').replace(/\s+/g, ' ').trim();
}

function people(value: unknown, machines = false): FormPerson[] {
  if (!Array.isArray(value)) return [];
  const rows: FormPerson[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const fleet = withoutMoney(clean(row.fleet));
    const rego = withoutMoney(clean(row.rego));
    const name = machines
      ? machineName(clean(row.name), clean(row.type), fleet, rego)
      : withoutMoney(clean(row.name));
    if (!name) continue;
    const notes = withoutMoney(clean(row.notes));
    rows.push({
      name,
      hours: clean(row.hours),
      notes,
      ...(fleet ? { fleet } : {}),
      ...(rego ? { rego } : {}),
    });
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
    plant: people(row.plant, true),
    deliveries: lines(row.deliveries).map(withoutMoney).filter(Boolean),
    work: withoutMoney(clean(row.work)),
    area: clean(row.area),
    hazards: withoutMoney(clean(row.hazards)),
    delays: withoutMoney(clean(row.delays)),
    visitors: withoutMoney(clean(row.visitors)),
    notes: withoutMoney(clean(row.notes)),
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

function editDistance(left: string, right: string): number {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const current = row[j];
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + cost);
      previous = current;
    }
  }
  return row[right.length] ?? 0;
}

function rosterCodes(entry: RosterHit): Set<string> {
  return new Set([...codeTokens(entry.name), ...codeTokens(entry.fleet ?? ''), ...codeTokens(entry.rego ?? '')]);
}

function byCode(pool: readonly RosterHit[], codes: readonly string[]): RosterHit | null {
  if (codes.length === 0) return null;
  const hits = pool.filter((entry) => codes.some((code) => rosterCodes(entry).has(code)));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Use the saved spelling when one person or machine is the clear match.
 * Plant can match on a fleet number or registration as well as the name.
 * Two possible matches stay unmatched so the foreman can check the line.
 */
export function matchRoster(
  name: string,
  roster: readonly RosterHit[],
  kind: RosterHit['kind'],
  identity?: { fleet?: string; rego?: string },
): RosterHit | null {
  const pool = roster.filter((entry) => entry.kind === kind && norm(entry.name));
  if (kind === 'plant') {
    const fieldCodes = [...codeTokens(identity?.fleet ?? ''), ...codeTokens(identity?.rego ?? '')];
    const codes = fieldCodes.length > 0 ? fieldCodes : codeTokens(name);
    if (codes.length > 0) {
      const hit = byCode(pool, codes);
      if (hit) return hit;
      if (fieldCodes.length > 0) {
        const ambiguous = pool.filter((entry) => fieldCodes.some((code) => rosterCodes(entry).has(code)));
        if (ambiguous.length > 1) return null;
      }
    }
  }
  const needle = norm(name);
  if (!needle) return null;
  const exact = pool.filter((entry) => norm(entry.name) === needle);
  if (exact.length === 1) return exact[0];
  const parts = needle.split(' ');
  const first = parts[0] ?? '';
  if (first.length >= 3 && parts.length === 1) {
    const byFirst = pool.filter((entry) => norm(entry.name).split(' ')[0] === first);
    if (byFirst.length === 1) return byFirst[0];
  }
  const last = parts[parts.length - 1] ?? '';
  if (last.length >= 4 && parts.length > 1) {
    const byLast = pool.filter((entry) => {
      const rosterParts = norm(entry.name).split(' ');
      return rosterParts[rosterParts.length - 1] === last;
    });
    if (byLast.length === 1) return byLast[0];
  }
  if (needle.length >= 4) {
    const contains = pool.filter((entry) => {
      const rosterName = norm(entry.name);
      return rosterName.includes(needle) || needle.includes(rosterName);
    });
    if (contains.length === 1) return contains[0];
    if (contains.length > 1) return null;
  }
  if (needle.length < 5) return null;
  const limit = needle.length >= 8 ? 2 : 1;
  const close = pool.filter((entry) => {
    const rosterName = norm(entry.name);
    if (Math.abs(rosterName.length - needle.length) > limit) return false;
    return editDistance(rosterName, needle) <= limit;
  });
  return close.length === 1 ? close[0] : null;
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

type IncomingPerson = {
  row: DayAttendance;
  matched: boolean;
  fleet: string;
  rego: string;
};

function personRow(kind: DayAttendance['kind'], person: FormPerson, roster: readonly RosterHit[]): IncomingPerson {
  const match = matchRoster(person.name, roster, kind, { fleet: person.fleet, rego: person.rego });
  const written = kind === 'plant' ? machineName(person.name, '', person.fleet ?? '', person.rego ?? '') : person.name;
  const name = match?.name ?? written;
  return {
    matched: Boolean(match),
    fleet: person.fleet ?? '',
    rego: person.rego ?? '',
    row: {
      id: match?.id || rosterKey(kind, name),
      name,
      kind,
      onSite: true,
      hours: hoursText(person.hours),
      notes: person.notes.trim(),
    },
  };
}

function sameMachine(item: DayAttendance, fleet: string, rego: string): boolean {
  if (item.kind !== 'plant') return false;
  const codes = new Set(codeTokens(item.name));
  return [...codeTokens(fleet), ...codeTokens(rego)].some((code) => codes.has(code));
}

function findRow(rows: readonly DayAttendance[], incoming: IncomingPerson): DayAttendance | undefined {
  const key = rosterKey(incoming.row.kind, incoming.row.name);
  return rows.find(
    (item) => item.id === incoming.row.id || rosterKey(item.kind, item.name) === key || sameMachine(item, incoming.fleet, incoming.rego),
  );
}

function applyPeople(
  existing: readonly DayAttendance[],
  wanted: readonly FormPerson[],
  kind: DayAttendance['kind'],
  roster: readonly RosterHit[],
  guard: FormGuard,
  changes: FormChange[],
  fromPrestart: boolean,
): DayAttendance[] {
  const others = existing.filter((row) => row.kind !== kind).map((row) => ({ ...row }));
  const mine = existing.filter((row) => row.kind === kind).map((row) => ({ ...row }));
  const seen = new Set<string>();
  const incoming: IncomingPerson[] = [];
  for (const person of wanted) {
    const next = personRow(kind, person, roster);
    if (!next.row.name.trim() || guard.removedKeys.has(rosterKey(kind, next.row.name))) continue;
    const key = `${next.row.id}|${rosterKey(kind, next.row.name)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (fromPrestart) {
      next.row.fromPrestart = true;
      if (!next.matched) next.row.check = true;
    }
    incoming.push(next);
  }
  if (incoming.length === 0) return [...others, ...mine];
  // A prestart never replaces names the day already shows. A costing form can still
  // replace a predicted set, which has not been entered.
  const guarded = fromPrestart || mine.some((row) => guard.attendanceIds.has(row.id) || row.predicted !== true);
  if (!guarded) {
    for (const item of incoming) changes.push({ id: `person:${item.row.id}`, label: personLabel(item.row) });
    return [...others, ...incoming.map((item) => item.row)];
  }
  const rows = mine;
  for (const item of incoming) {
    const found = findRow(rows, item);
    if (!found) {
      rows.push(item.row);
      changes.push({ id: `person:${item.row.id}`, label: personLabel(item.row) });
      continue;
    }
    if (guard.attendanceIds.has(found.id)) continue;
    // An entered prestart row stays as the foreman left it, including blank hours.
    if (fromPrestart && found.predicted !== true) continue;
    let changed = false;
    if (found.predicted) {
      delete found.predicted;
      if (item.matched) {
        found.id = item.row.id;
        found.name = item.row.name;
      }
      if (fromPrestart) found.fromPrestart = true;
      changed = true;
    }
    if (!found.hours.trim() && item.row.hours) {
      found.hours = item.row.hours;
      changed = true;
    }
    if (!found.notes.trim() && item.row.notes) {
      found.notes = item.row.notes;
      changed = true;
    }
    if (changed) changes.push({ id: `person:${found.id}`, label: personLabel(found) });
  }
  return [...others, ...rows];
}

function personLabel(row: DayAttendance): string {
  const hours = row.hours.trim() ? `, ${row.hours.trim()} h` : '';
  const mark = row.check ? ' (check)' : row.fromPrestart ? ' (from prestart)' : '';
  return `${row.name}${hours}${mark}`;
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

export type FormFillOptions = {
  /** Tag crew and machines added from a prestart, and merge them into the day. */
  fromPrestart?: boolean;
};

/**
 * Copy a form into the empty parts of a diary day.
 * A field that already has text, or that the user changed in this session, stays as it is.
 * A costing form can replace a predicted crew. A prestart merges and skips names already on the day.
 * Nothing here writes a master crew or plant record, and prices are left out.
 */
export function applyFormExtract(
  record: LogRecord,
  extract: FormExtract,
  roster: readonly RosterHit[],
  guard: FormGuard,
  options?: FormFillOptions,
): FormFill {
  const fromPrestart = options?.fromPrestart === true;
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
    const attendance = applyPeople(
      applyPeople(record.attendance ?? [], extract.crew, 'crew', roster, guard, changes, fromPrestart),
      extract.plant,
      'plant',
      roster,
      guard,
      changes,
      fromPrestart,
    );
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
