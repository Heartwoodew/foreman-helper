import { toCsv } from './csv.ts';

export const EXPIRY_WINDOW_DAYS = 30;

export const TRADES = [
  'Plumber',
  'Drainer',
  'Concreter',
  'Traffic control',
  'Plant hire',
  'Surveyor',
  'Haulage',
  'Electrician',
  'Other',
] as const;

export const JOB_STATUSES = ['quoted', 'booked', 'in progress', 'on hold', 'complete', 'invoiced'] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export type ExpiryState = 'none' | 'ok' | 'due' | 'expired';

export type ProgressNote = {
  id: string;
  date: string;
  text: string;
  photoIds: string[];
};

export type Contractor = {
  id: string;
  company: string;
  contactName: string;
  mobile: string;
  email: string;
  trade: string;
  abn: string;
  qbccLicence: string;
  qbccExpiry: string;
  liabilityExpiry: string;
  workcoverExpiry: string;
  tickets: string;
  hourlyRate: string;
  dayRate: string;
  plantRate: string;
  plant: string;
  rating: number;
  notes: string;
  photoIds: string[];
};

export type CrewShift = {
  id: string;
  crewId: string;
  date: string;
  hours: number;
};

export type Job = {
  id: string;
  name: string;
  address: string;
  scope: string;
  status: JobStatus;
  contractorIds: string[];
  crewIds: string[];
  startDate: string;
  dueDate: string;
  hours: number;
  cost: number;
  notes: string;
  progress: ProgressNote[];
  shifts: CrewShift[];
  photoIds: string[];
};

export function emptyContractor(): Contractor {
  return {
    id: '',
    company: '',
    contactName: '',
    mobile: '',
    email: '',
    trade: 'Plumber',
    abn: '',
    qbccLicence: '',
    qbccExpiry: '',
    liabilityExpiry: '',
    workcoverExpiry: '',
    tickets: '',
    hourlyRate: '',
    dayRate: '',
    plantRate: '',
    plant: '',
    rating: 0,
    notes: '',
    photoIds: [],
  };
}

export function emptyJob(): Job {
  return {
    id: '',
    name: '',
    address: '',
    scope: '',
    status: 'quoted',
    contractorIds: [],
    crewIds: [],
    startDate: '',
    dueDate: '',
    hours: 0,
    cost: 0,
    notes: '',
    progress: [],
    shifts: [],
    photoIds: [],
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function ids(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.length > 0);
}

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function addIsoDays(iso: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** A blank date is not an alert. Today through 30 days is due. Earlier dates are expired. */
export function expiryStatus(isoDate: string, todayIso: string, withinDays = EXPIRY_WINDOW_DAYS): ExpiryState {
  const date = isoDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return 'none';
  if (date < todayIso) return 'expired';
  if (date <= addIsoDays(todayIso, withinDays)) return 'due';
  return 'ok';
}

export function contractorAlerts(contractor: Contractor, todayIso: string): { field: string; status: 'due' | 'expired' }[] {
  const fields: [string, string][] = [
    ['QBCC licence', contractor.qbccExpiry],
    ['Public liability', contractor.liabilityExpiry],
    ['WorkCover', contractor.workcoverExpiry],
  ];
  const alerts: { field: string; status: 'due' | 'expired' }[] = [];
  for (const [field, value] of fields) {
    const status = expiryStatus(value, todayIso);
    if (status === 'due' || status === 'expired') alerts.push({ field, status });
  }
  return alerts;
}

export function contractorNeedsCheck(contractor: Contractor, todayIso: string): boolean {
  return contractorAlerts(contractor, todayIso).length > 0;
}

export function expiryAlertCount(contractors: readonly Contractor[], todayIso: string): number {
  return contractors.filter((contractor) => contractorNeedsCheck(contractor, todayIso)).length;
}

export function normaliseContractor(raw: unknown): Contractor | null {
  const row = asRecord(raw);
  if (typeof row.id !== 'string' || !row.id) return null;
  const base = emptyContractor();
  const rating = Math.round(finite(row.rating));
  return {
    ...base,
    id: row.id,
    company: text(row.company),
    contactName: text(row.contactName),
    mobile: text(row.mobile),
    email: text(row.email),
    trade: text(row.trade) || base.trade,
    abn: text(row.abn),
    qbccLicence: text(row.qbccLicence),
    qbccExpiry: text(row.qbccExpiry),
    liabilityExpiry: text(row.liabilityExpiry),
    workcoverExpiry: text(row.workcoverExpiry),
    tickets: text(row.tickets),
    hourlyRate: text(row.hourlyRate),
    dayRate: text(row.dayRate),
    plantRate: text(row.plantRate),
    plant: text(row.plant),
    rating: Math.min(5, Math.max(0, rating)),
    notes: text(row.notes),
    photoIds: ids(row.photoIds),
  };
}

function normaliseNote(raw: unknown): ProgressNote | null {
  const row = asRecord(raw);
  if (typeof row.id !== 'string' || !row.id) return null;
  return { id: row.id, date: text(row.date), text: text(row.text), photoIds: ids(row.photoIds) };
}

export function normaliseJob(raw: unknown): Job | null {
  const row = asRecord(raw);
  if (typeof row.id !== 'string' || !row.id) return null;
  const status = JOB_STATUSES.find((item) => item === row.status) ?? 'quoted';
  return {
    ...emptyJob(),
    id: row.id,
    name: text(row.name),
    address: text(row.address),
    scope: text(row.scope),
    status,
    contractorIds: ids(row.contractorIds),
    crewIds: ids(row.crewIds),
    startDate: text(row.startDate),
    dueDate: text(row.dueDate),
    hours: finite(row.hours),
    cost: finite(row.cost),
    notes: text(row.notes),
    progress: Array.isArray(row.progress) ? row.progress.map(normaliseNote).filter((note): note is ProgressNote => note !== null) : [],
    shifts: Array.isArray(row.shifts)
      ? row.shifts
          .map((item) => {
            const shift = asRecord(item);
            if (typeof shift.id !== 'string' || !shift.id || typeof shift.crewId !== 'string') return null;
            return { id: shift.id, crewId: shift.crewId, date: text(shift.date), hours: finite(shift.hours) };
          })
          .filter((item): item is CrewShift => item !== null)
      : [],
    photoIds: ids(row.photoIds),
  };
}

export function normaliseContractors(value: unknown): Contractor[] {
  if (!Array.isArray(value)) return [];
  return value.map(normaliseContractor).filter((item): item is Contractor => item !== null);
}

export function normaliseJobs(value: unknown): Job[] {
  if (!Array.isArray(value)) return [];
  return value.map(normaliseJob).filter((item): item is Job => item !== null);
}

function haystack(parts: string[]): string {
  return parts.join(' ').toLowerCase();
}

export function filterContractors(contractors: readonly Contractor[], query: string): Contractor[] {
  const term = query.trim().toLowerCase();
  if (!term) return [...contractors];
  return contractors.filter((contractor) =>
    haystack([
      contractor.company,
      contractor.contactName,
      contractor.mobile,
      contractor.email,
      contractor.trade,
      contractor.abn,
      contractor.qbccLicence,
      contractor.notes,
      contractor.plant,
    ]).includes(term),
  );
}

export function filterJobs(jobs: readonly Job[], contractors: readonly Contractor[], query: string, status: JobStatus | 'all'): Job[] {
  const term = query.trim().toLowerCase();
  return jobs.filter((job) => {
    if (status !== 'all' && job.status !== status) return false;
    if (!term) return true;
    const names = job.contractorIds.map((id) => contractors.find((contractor) => contractor.id === id)?.company ?? '');
    return haystack([job.name, job.address, job.scope, job.status, job.notes, ...names, ...job.progress.map((note) => note.text)]).includes(term);
  });
}

export function contractorsCsv(contractors: readonly Contractor[]): string {
  return toCsv(
    [
      'Company',
      'Contact',
      'Mobile',
      'Email',
      'Trade',
      'ABN',
      'QBCC licence',
      'QBCC expiry',
      'Public liability expiry',
      'WorkCover expiry',
      'Tickets',
      'Hourly rate',
      'Day rate',
      'Plant rate',
      'Plant and gear',
      'Rating',
      'Notes',
    ],
    contractors.map((contractor) => [
      contractor.company,
      contractor.contactName,
      contractor.mobile,
      contractor.email,
      contractor.trade,
      contractor.abn,
      contractor.qbccLicence,
      contractor.qbccExpiry,
      contractor.liabilityExpiry,
      contractor.workcoverExpiry,
      contractor.tickets,
      contractor.hourlyRate,
      contractor.dayRate,
      contractor.plantRate,
      contractor.plant,
      contractor.rating || '',
      contractor.notes,
    ]),
  );
}

export function jobsCsv(jobs: readonly Job[], contractors: readonly Contractor[]): string {
  return toCsv(
    ['Job', 'Address', 'Scope', 'Status', 'Contractors', 'Start', 'Due', 'Hours', 'Cost', 'Notes', 'Progress'],
    jobs.map((job) => [
      job.name,
      job.address,
      job.scope,
      job.status,
      job.contractorIds
        .map((id) => contractors.find((contractor) => contractor.id === id)?.company ?? '')
        .filter(Boolean)
        .join('; '),
      job.startDate,
      job.dueDate,
      job.hours,
      job.cost,
      job.notes,
      job.progress.map((note) => `${note.date} ${note.text}`).join(' | '),
    ]),
  );
}

export function directoryPhotoIds(contractors: readonly Contractor[], jobs: readonly Job[]): string[] {
  const ids = new Set<string>();
  for (const contractor of contractors) for (const id of contractor.photoIds) ids.add(id);
  for (const job of jobs) {
    for (const id of job.photoIds) ids.add(id);
    for (const note of job.progress) for (const id of note.photoIds) ids.add(id);
  }
  return [...ids];
}

function prefer(local: string, cloud: string): string {
  if (!local.trim()) return cloud;
  if (!cloud.trim()) return local;
  if (local.trim() === cloud.trim()) return cloud;
  if (local.includes(cloud)) return local;
  if (cloud.includes(local)) return cloud;
  return `${cloud}\n${local}`;
}

export function mergeContractors(local: readonly Contractor[], cloud: readonly Contractor[]): Contractor[] {
  const byId = new Map<string, Contractor>();
  for (const row of cloud) byId.set(row.id, row);
  for (const row of local) {
    const existing = byId.get(row.id);
    if (!existing) {
      byId.set(row.id, row);
      continue;
    }
    byId.set(row.id, {
      ...existing,
      company: prefer(row.company, existing.company),
      contactName: prefer(row.contactName, existing.contactName),
      mobile: row.mobile || existing.mobile,
      email: row.email || existing.email,
      trade: row.trade || existing.trade,
      abn: row.abn || existing.abn,
      qbccLicence: row.qbccLicence || existing.qbccLicence,
      qbccExpiry: row.qbccExpiry > existing.qbccExpiry ? row.qbccExpiry : existing.qbccExpiry,
      liabilityExpiry: row.liabilityExpiry > existing.liabilityExpiry ? row.liabilityExpiry : existing.liabilityExpiry,
      workcoverExpiry: row.workcoverExpiry > existing.workcoverExpiry ? row.workcoverExpiry : existing.workcoverExpiry,
      tickets: prefer(row.tickets, existing.tickets),
      hourlyRate: row.hourlyRate || existing.hourlyRate,
      dayRate: row.dayRate || existing.dayRate,
      plantRate: row.plantRate || existing.plantRate,
      plant: prefer(row.plant, existing.plant),
      rating: Math.max(row.rating, existing.rating),
      notes: prefer(row.notes, existing.notes),
      photoIds: [...new Set([...existing.photoIds, ...row.photoIds])],
    });
  }
  return [...byId.values()].sort((a, b) => a.company.localeCompare(b.company) || a.id.localeCompare(b.id));
}

function mergeShifts(local: readonly CrewShift[], cloud: readonly CrewShift[]): CrewShift[] {
  const byId = new Map<string, CrewShift>();
  for (const shift of cloud) byId.set(shift.id, shift);
  for (const shift of local) {
    const existing = byId.get(shift.id);
    byId.set(shift.id, existing ? { ...existing, hours: Math.max(existing.hours, shift.hours), date: shift.date || existing.date } : shift);
  }
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function mergeJobs(local: readonly Job[], cloud: readonly Job[]): Job[] {
  const byId = new Map<string, Job>();
  for (const row of cloud) byId.set(row.id, row);
  for (const row of local) {
    const existing = byId.get(row.id);
    if (!existing) {
      byId.set(row.id, row);
      continue;
    }
    const notes = new Map<string, ProgressNote>();
    for (const note of existing.progress) notes.set(note.id, note);
    for (const note of row.progress) {
      const prior = notes.get(note.id);
      notes.set(
        note.id,
        prior
          ? { ...prior, text: prefer(note.text, prior.text), date: note.date > prior.date ? note.date : prior.date, photoIds: [...new Set([...prior.photoIds, ...note.photoIds])] }
          : note,
      );
    }
    byId.set(row.id, {
      ...existing,
      name: prefer(row.name, existing.name),
      address: prefer(row.address, existing.address),
      scope: prefer(row.scope, existing.scope),
      status: row.status,
      contractorIds: [...new Set([...existing.contractorIds, ...row.contractorIds])],
      crewIds: [...new Set([...existing.crewIds, ...row.crewIds])],
      startDate: existing.startDate && row.startDate ? (row.startDate < existing.startDate ? row.startDate : existing.startDate) : row.startDate || existing.startDate,
      dueDate: row.dueDate > existing.dueDate ? row.dueDate : existing.dueDate,
      hours: Math.max(row.hours, existing.hours),
      cost: Math.max(row.cost, existing.cost),
      notes: prefer(row.notes, existing.notes),
      progress: [...notes.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
      shifts: mergeShifts(existing.shifts, row.shifts),
      photoIds: [...new Set([...existing.photoIds, ...row.photoIds])],
    });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
