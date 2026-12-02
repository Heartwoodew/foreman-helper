import { toCsv } from './csv.ts';
import { expiryStatus, type CrewShift, type Job } from './contractors.ts';
import type { HourEntry } from './state.ts';

export const CREW_ROLES = ['Operator', 'Labourer', 'Pipe layer', 'Leading hand', 'Truck driver', 'Spotter', 'Supervisor', 'Other'] as const;

export const EMPLOYMENT_TYPES = ['Full-time', 'Casual', 'Labour hire'] as const;

export const TICKET_KINDS = [
  'White card',
  'HR truck',
  'MR truck',
  'HC truck',
  'Excavator VOC',
  'Skid steer VOC',
  'Roller VOC',
  'Traffic control',
  'TMI',
  'Confined space',
  'First aid',
  'Working at heights',
  'ASS awareness',
  'Asbestos awareness',
  'Other',
] as const;

export type CrewTicket = {
  id: string;
  kind: string;
  number: string;
  expiry: string;
};

export type CrewMember = {
  id: string;
  name: string;
  role: string;
  mobile: string;
  email: string;
  emergencyName: string;
  emergencyPhone: string;
  startDate: string;
  employment: string;
  payRate: string;
  tickets: CrewTicket[];
  medical: string;
  photoIds: string[];
};

export function emptyCrewMember(): CrewMember {
  return {
    id: '',
    name: '',
    role: 'Labourer',
    mobile: '',
    email: '',
    emergencyName: '',
    emergencyPhone: '',
    startDate: '',
    employment: 'Full-time',
    payRate: '',
    tickets: [],
    medical: '',
    photoIds: [],
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function normaliseTicket(raw: unknown): CrewTicket | null {
  const row = asRecord(raw);
  if (typeof row.id !== 'string' || !row.id) return null;
  return { id: row.id, kind: text(row.kind) || 'Other', number: text(row.number), expiry: text(row.expiry) };
}

export function normaliseCrewMember(raw: unknown): CrewMember | null {
  const row = asRecord(raw);
  if (typeof row.id !== 'string' || !row.id) return null;
  const base = emptyCrewMember();
  return {
    ...base,
    id: row.id,
    name: text(row.name),
    role: text(row.role) || base.role,
    mobile: text(row.mobile),
    email: text(row.email),
    emergencyName: text(row.emergencyName),
    emergencyPhone: text(row.emergencyPhone),
    startDate: text(row.startDate),
    employment: text(row.employment) || base.employment,
    payRate: text(row.payRate),
    tickets: Array.isArray(row.tickets) ? row.tickets.map(normaliseTicket).filter((ticket): ticket is CrewTicket => ticket !== null) : [],
    medical: text(row.medical),
    photoIds: Array.isArray(row.photoIds) ? row.photoIds.filter((item): item is string => typeof item === 'string' && item.length > 0) : [],
  };
}

export function normaliseCrew(value: unknown): CrewMember[] {
  if (!Array.isArray(value)) return [];
  return value.map(normaliseCrewMember).filter((item): item is CrewMember => item !== null);
}

export function ticketAlerts(member: CrewMember, todayIso: string): { kind: string; status: 'due' | 'expired' }[] {
  const alerts: { kind: string; status: 'due' | 'expired' }[] = [];
  for (const ticket of member.tickets) {
    const status = expiryStatus(ticket.expiry, todayIso);
    if (status === 'due' || status === 'expired') alerts.push({ kind: ticket.kind || 'Ticket', status });
  }
  return alerts;
}

export function crewNeedsCheck(member: CrewMember, todayIso: string): boolean {
  return ticketAlerts(member, todayIso).length > 0;
}

export function crewAlertCount(crew: readonly CrewMember[], todayIso: string): number {
  return crew.filter((member) => crewNeedsCheck(member, todayIso)).length;
}

export function filterCrew(crew: readonly CrewMember[], query: string): CrewMember[] {
  const term = query.trim().toLowerCase();
  if (!term) return [...crew];
  return crew.filter((member) =>
    [member.name, member.role, member.mobile, member.email, member.employment, member.medical, ...member.tickets.map((ticket) => `${ticket.kind} ${ticket.number}`)]
      .join(' ')
      .toLowerCase()
      .includes(term),
  );
}

export function crewCsv(crew: readonly CrewMember[]): string {
  return toCsv(
    ['Name', 'Role', 'Mobile', 'Email', 'Emergency contact', 'Emergency phone', 'Start', 'Employment', 'Pay rate', 'Tickets', 'Medical and notes'],
    crew.map((member) => [
      member.name,
      member.role,
      member.mobile,
      member.email,
      member.emergencyName,
      member.emergencyPhone,
      member.startDate,
      member.employment,
      member.payRate,
      member.tickets.map((ticket) => `${ticket.kind} ${ticket.number} ${ticket.expiry}`.trim()).join('; '),
      member.medical,
    ]),
  );
}

export function crewPhotoIds(crew: readonly CrewMember[]): string[] {
  return [...new Set(crew.flatMap((member) => member.photoIds))];
}

function prefer(local: string, cloud: string): string {
  if (!local.trim()) return cloud;
  if (!cloud.trim()) return local;
  if (local.trim() === cloud.trim()) return cloud;
  if (local.includes(cloud)) return local;
  if (cloud.includes(local)) return cloud;
  return `${cloud}\n${local}`;
}

export function mergeCrew(local: readonly CrewMember[], cloud: readonly CrewMember[]): CrewMember[] {
  const byId = new Map<string, CrewMember>();
  for (const row of cloud) byId.set(row.id, row);
  for (const row of local) {
    const existing = byId.get(row.id);
    if (!existing) {
      byId.set(row.id, row);
      continue;
    }
    const tickets = new Map<string, CrewTicket>();
    for (const ticket of existing.tickets) tickets.set(ticket.id, ticket);
    for (const ticket of row.tickets) {
      const prior = tickets.get(ticket.id);
      tickets.set(
        ticket.id,
        prior
          ? {
              ...prior,
              kind: ticket.kind || prior.kind,
              number: ticket.number || prior.number,
              expiry: ticket.expiry > prior.expiry ? ticket.expiry : prior.expiry,
            }
          : ticket,
      );
    }
    byId.set(row.id, {
      ...existing,
      name: prefer(row.name, existing.name),
      role: row.role || existing.role,
      mobile: row.mobile || existing.mobile,
      email: row.email || existing.email,
      emergencyName: prefer(row.emergencyName, existing.emergencyName),
      emergencyPhone: row.emergencyPhone || existing.emergencyPhone,
      startDate: existing.startDate && row.startDate ? (row.startDate < existing.startDate ? row.startDate : existing.startDate) : row.startDate || existing.startDate,
      employment: row.employment || existing.employment,
      payRate: row.payRate || existing.payRate,
      tickets: [...tickets.values()],
      medical: prefer(row.medical, existing.medical),
      photoIds: [...new Set([...existing.photoIds, ...row.photoIds])],
    });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export function shiftHourId(shiftId: string): string {
  return `shift:${shiftId}`;
}

/** Replace this job's crew rows in the plant and crew hours tally. */
export function hoursWithJobShifts(hours: readonly HourEntry[], job: Job, crew: readonly { id: string; name: string }[], previous?: Job): HourEntry[] {
  const remove = new Set([...(previous?.shifts ?? []).map((shift) => shiftHourId(shift.id)), ...job.shifts.map((shift) => shiftHourId(shift.id))]);
  const kept = hours.filter((entry) => !remove.has(entry.id));
  const added: HourEntry[] = job.shifts
    .filter((shift) => shift.crewId && shift.date && shift.hours > 0)
    .map((shift) => ({
      id: shiftHourId(shift.id),
      date: shift.date,
      name: crew.find((member) => member.id === shift.crewId)?.name || 'Crew',
      kind: 'crew',
      hours: shift.hours,
      notes: job.name ? `Job: ${job.name}` : 'Job hours',
    }));
  return [...added, ...kept];
}

export type { CrewShift };
