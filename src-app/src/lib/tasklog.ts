import { GREENBANK_PROJECT_ID } from './projects.ts';
import {
  TEVIOT_BASE,
  TEVIOT_CALIBRATION,
  TEVIOT_CONTROL,
  type SiteBase,
  type SiteCalibration,
  type SiteControl,
  type SiteJob,
} from './sitecal.ts';

export type ParsedTaskLog = {
  calibration: SiteCalibration | null;
  base: SiteBase | null;
  control: SiteControl[];
  horizontalResidual: number | null;
  verticalResidual: number | null;
  sourceFile: string;
  gnss: string;
  when: string;
};

const KEY = 'ffh-trimble-cal-v1';

export const TEVIOT_SITE_JOB: SiteJob = {
  projectId: GREENBANK_PROJECT_ID,
  calibration: TEVIOT_CALIBRATION,
  base: TEVIOT_BASE,
  horizontalResidual: 0.007,
  verticalResidual: 0.003,
  sourceFile: '261120 Coles Everleigh Trimble SCS900 files.dc',
  gnss: 'RTK Fixed',
  when: '25/11/2026 6:16:12 AM',
  control: TEVIOT_CONTROL,
};

type Row = { group: string; field: string; value: string };

export function parseDms(raw: string): number | null {
  const text = raw.trim();
  if (!text || text === '---') return null;
  const match = text.match(/(-?)\s*(\d+)\s*°\s*(\d+)\s*'\s*([0-9.]+)\s*"\s*([NSEW])?/i);
  if (!match) return null;
  const magnitude = Number(match[2]) + Number(match[3]) / 60 + Number(match[4]) / 3600;
  if (!Number.isFinite(magnitude)) return null;
  const hem = (match[5] ?? '').toUpperCase();
  const negative = match[1] === '-' || hem === 'S' || hem === 'W';
  return negative ? -magnitude : magnitude;
}

function parseNumber(raw: string): number | null {
  const text = raw.trim();
  if (!text || text === '---') return null;
  const value = Number(text.replace(/\s*m$/, '').replace(/,/g, ''));
  return Number.isFinite(value) ? value : null;
}

function rowsOf(text: string): Row[] {
  const rows: Row[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const group = parts[0]?.trim() ?? '';
    const field = parts[1]?.trim() ?? '';
    const value = parts.slice(2).join('\t').trim();
    if (!group || !field) continue;
    rows.push({ group, field, value });
  }
  return rows;
}

/** The DC block repeats labels. Keep the last copy of that group, in file order. */
function ordered(rows: Row[], group: string): Row[] {
  const matching = rows.filter((row) => row.group === group);
  let start = 0;
  const first = matching[0]?.field;
  for (let index = 1; index < matching.length; index += 1) {
    if (matching[index]?.field === first) start = index;
  }
  return matching.slice(start);
}

function readDc(rows: Row[]): SiteCalibration | null {
  const orderedRows = ordered(rows, 'DC File Information');
  if (orderedRows.length === 0) return null;
  const projection = takeSection(orderedRows, 'Projection', 'Horizontal adjustment');
  const horizontal = takeSection(orderedRows, 'Horizontal adjustment', 'Vertical adjustment');
  const vertical = takeSection(orderedRows, 'Vertical adjustment', '');
  const originLat = parseDms(field(projection, 'Origin lat') ?? '');
  const originLon = parseDms(field(projection, 'Origin long') ?? '');
  const falseN = parseNumber(field(projection, 'Origin north') ?? '');
  const falseE = parseNumber(field(projection, 'Origin east') ?? '');
  const k0 = parseNumber(field(projection, 'Scale factor') ?? '');
  if (originLat == null || originLon == null || falseN == null || falseE == null || k0 == null) return null;
  const rotation = parseDms(field(horizontal, 'Rotation about origin') ?? '') ?? 0;
  return {
    name: 'Imported site',
    ellipsoidA: parseNumber(field(orderedRows, "Earth's Radius") ?? '') ?? 6_378_137,
    invF: parseNumber(field(orderedRows, 'Flattening') ?? '') ?? 298.2572229329,
    originLatDeg: originLat,
    originLonDeg: originLon,
    falseN,
    falseE,
    k0,
    hOriginN: parseNumber(field(horizontal, 'Origin north') ?? '') ?? falseN,
    hOriginE: parseNumber(field(horizontal, 'Origin east') ?? '') ?? falseE,
    translateN: parseNumber(field(horizontal, 'Transformation north') ?? '') ?? 0,
    translateE: parseNumber(field(horizontal, 'Transformation east') ?? '') ?? 0,
    rotationRad: (rotation * Math.PI) / 180,
    hScale: parseNumber(field(horizontal, 'Scale factor') ?? '') ?? 1,
    vOriginN: parseNumber(field(vertical, 'Origin north') ?? '') ?? falseN,
    vOriginE: parseNumber(field(vertical, 'Origin east') ?? '') ?? falseE,
    vConst: parseNumber(field(vertical, 'Const adjustment') ?? '') ?? 0,
    slopeNppm: parseNumber(field(vertical, 'Slope north (ppm)') ?? '') ?? 0,
    slopeEppm: parseNumber(field(vertical, 'Slope east (ppm)') ?? '') ?? 0,
  };
}

function field(rows: Row[], name: string): string | undefined {
  return rows.find((row) => row.field === name)?.value;
}

function takeSection(rows: Row[], startField: string, endField: string): Row[] {
  const start = rows.findIndex((row) => row.field === startField);
  if (start < 0) return [];
  const rest = rows.slice(start + 1);
  if (!endField) return rest;
  const end = rest.findIndex((row) => row.field === endField);
  return end < 0 ? rest : rest.slice(0, end);
}

function readControl(rows: Row[]): { control: SiteControl[]; horizontalResidual: number | null; verticalResidual: number | null; sourceFile: string; gnss: string; when: string } {
  const block = ordered(rows, 'Project Calibration');
  const control: SiteControl[] = [];
  let current: Partial<SiteControl> | null = null;
  let horizontalResidual: number | null = null;
  let verticalResidual: number | null = null;
  let sourceFile = '';
  let gnss = '';
  let when = '';
  const date = field(block, 'Date');
  const time = field(block, 'Time');
  if (date && time) when = `${date} ${time}`;
  for (const row of block) {
    if (row.field === 'Point name') {
      if (current?.id) control.push(finishControl(current));
      current = { id: row.value };
      continue;
    }
    if (!current) {
      if (row.field === 'Overall horizontal residual') horizontalResidual = parseNumber(row.value);
      if (row.field === 'Overall vertical residual') verticalResidual = parseNumber(row.value);
      if (row.field === 'Stored file name') sourceFile = row.value;
      if (row.field === 'GNSS type used') gnss = row.value;
      continue;
    }
    if (row.field === 'Latitude') current.latitude = parseDms(row.value) ?? undefined;
    if (row.field === 'Longitude') current.longitude = parseDms(row.value) ?? undefined;
    if (row.field === 'Height') current.ellipsoid = parseNumber(row.value) ?? undefined;
    if (row.field === 'Easting') current.e = parseNumber(row.value) ?? undefined;
    if (row.field === 'Northing') current.n = parseNumber(row.value) ?? undefined;
    if (row.field === 'Elevation') current.rl = parseNumber(row.value) ?? undefined;
    if (row.field === 'Calibration horizontal residual') current.hResidual = parseNumber(row.value) ?? undefined;
    if (row.field === 'Calibration vertical residual') current.vResidual = parseNumber(row.value) ?? undefined;
    if (row.field === 'Overall horizontal residual') {
      if (current.id) control.push(finishControl(current));
      current = null;
      horizontalResidual = parseNumber(row.value);
    }
  }
  if (current?.id) control.push(finishControl(current));
  for (const row of block) {
    if (row.field === 'Overall horizontal residual') horizontalResidual = parseNumber(row.value);
    if (row.field === 'Overall vertical residual') verticalResidual = parseNumber(row.value);
    if (row.field === 'Stored file name') sourceFile = row.value;
    if (row.field === 'GNSS type used') gnss = row.value;
  }
  return { control: control.filter((point) => point.latitude != null && point.e != null), horizontalResidual, verticalResidual, sourceFile, gnss, when };
}

function finishControl(point: Partial<SiteControl>): SiteControl {
  return {
    id: point.id ?? 'point',
    latitude: point.latitude ?? 0,
    longitude: point.longitude ?? 0,
    ellipsoid: point.ellipsoid ?? 0,
    e: point.e ?? 0,
    n: point.n ?? 0,
    rl: point.rl ?? 0,
    hResidual: point.hResidual ?? 0,
    vResidual: point.vResidual ?? 0,
  };
}

function readBase(rows: Row[]): SiteBase | null {
  const setups = splitGroup(rows, 'Rover Setup');
  const antennas = splitGroup(rows, 'Antenna Height');
  const statics = splitGroup(rows, 'Static Mode Settings');
  let base: SiteBase | null = null;
  for (const setup of setups) {
    const name = field(setup, 'Base name') ?? '';
    if (!name || name === '---') continue;
    const latitude = parseDms(field(setup, 'Base latitude') ?? '');
    const longitude = parseDms(field(setup, 'Base longitude') ?? '');
    const height = parseNumber(field(setup, 'Base height') ?? '');
    if (latitude == null || longitude == null || height == null) continue;
    base = {
      name,
      latitude,
      longitude,
      height,
      radioChannel: field(setup, 'Radio channel') ?? '',
      radioMode: field(setup, 'Radio wireless mode') ?? '',
      antennaHeight: parseNumber(field(setup, 'Antenna height') ?? '') ?? 2,
      antennaNote: 'bottom of quick release',
    };
  }
  const quick = [...antennas].reverse().find((block) => field(block, 'Using Quick Release') === 'Yes');
  const method = [...statics].reverse().find((block) => (field(block, 'Measure method') ?? '').toLowerCase().includes('quick release'));
  if (base && (quick || method)) base = { ...base, antennaNote: 'bottom of quick release' };
  const height = [...antennas].reverse().map((block) => parseNumber(field(block, 'Antenna height') ?? '')).find((value) => value != null);
  if (base && height != null) base = { ...base, antennaHeight: height };
  return base;
}

function splitGroup(rows: Row[], group: string): Row[][] {
  const blocks: Row[][] = [];
  let current: Row[] = [];
  let open = false;
  for (const row of rows) {
    if (row.group === group) {
      if (!open) current = [];
      open = true;
      current.push(row);
    } else if (open) {
      blocks.push(current);
      open = false;
    }
  }
  if (open) blocks.push(current);
  return blocks;
}

export function parseTaskLog(text: string): ParsedTaskLog {
  const rows = rowsOf(text);
  const calibration = readDc(rows);
  const points = readControl(rows);
  const base = readBase(rows);
  if (calibration && base) calibration.name = base.name;
  return {
    calibration,
    base,
    control: points.control,
    horizontalResidual: points.horizontalResidual,
    verticalResidual: points.verticalResidual,
    sourceFile: points.sourceFile,
    gnss: points.gnss,
    when: points.when,
  };
}

export function jobFromLog(text: string, projectId: string): SiteJob | null {
  const parsed = parseTaskLog(text);
  if (!parsed.calibration || !parsed.base) return null;
  return {
    projectId,
    calibration: parsed.calibration,
    base: parsed.base,
    horizontalResidual: parsed.horizontalResidual ?? 0,
    verticalResidual: parsed.verticalResidual ?? 0,
    sourceFile: parsed.sourceFile,
    gnss: parsed.gnss,
    when: parsed.when,
    control: parsed.control,
  };
}

type Store = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void };

function browserStore(): Store | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function readStoredJob(projectId: string, store: Store | null = browserStore()): SiteJob | null {
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, SiteJob>;
    const job = parsed[projectId];
    if (!job || job.calibration?.k0 == null || !job.base?.name) return null;
    return job;
  } catch {
    return null;
  }
}

export function writeStoredJob(job: SiteJob, store: Store | null = browserStore()): void {
  if (!store) return;
  try {
    const current = store.getItem(KEY);
    const parsed = current ? (JSON.parse(current) as Record<string, SiteJob>) : {};
    parsed[job.projectId] = job;
    store.setItem(KEY, JSON.stringify(parsed));
  } catch {
    return;
  }
}

export function jobForProject(projectId: string, store: Store | null = browserStore()): SiteJob {
  return readStoredJob(projectId, store) ?? (projectId === GREENBANK_PROJECT_ID ? TEVIOT_SITE_JOB : { ...TEVIOT_SITE_JOB, projectId });
}

export function baseSummary(job: SiteJob): string[] {
  const lines = [
    `Base ${job.base.name}`,
    job.base.radioChannel ? `Radio ${job.base.radioChannel}` : '',
    job.base.radioMode,
    `Calibration H ${job.horizontalResidual.toFixed(3)} m, V ${job.verticalResidual.toFixed(3)} m`,
    job.when ? `Fixed ${job.when}` : '',
    `Antenna ${job.base.antennaHeight.toFixed(3)} m, ${job.base.antennaNote}`,
  ];
  return lines.filter(Boolean);
}
