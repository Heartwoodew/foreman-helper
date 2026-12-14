import raw from '../../../data/teviot-stormwater.json' with { type: 'json' };
import type { LogRecord } from './state.ts';

export type WorkStatus = 'excavated' | 'laid' | 'backfilled' | 'tested';

export type WorkBox = { e: number; n: number; w: number; h: number };

export type LogWork = {
  lineIds: string[];
  structureIds: string[];
  status: WorkStatus | '';
  box: WorkBox | null;
};

export type PhotoPin = {
  photoId: string;
  structureId?: string;
  lineId?: string;
  e?: number;
  n?: number;
};

export type StructureRow = {
  id: string;
  line: string;
  type: string;
  size: string;
  e: number | null;
  n: number | null;
  /** Design surface when both levels were read. Cover is measured to this. */
  surface: number | null;
  existingSurface?: number | null;
  designSurface?: number | null;
  invert: number | null;
  /** Invert leaving the pit, when the sheet shows a different out level. */
  invertOut?: number | null;
  chainage: number | null;
  source: string;
  verified: boolean;
  /** Set when a field correction is drawn instead of the surveyed setout. The book value is unchanged. */
  correction?: { note: string; surveyE: number; surveyN: number };
  /** Set when an accepted GPS fit is drawn instead of the surveyed setout. The book value is unchanged. */
  planFit?: { note: string };
};

export type PipeRow = {
  id: string;
  line: string;
  from: string;
  to: string;
  diameter: number | null;
  material: string;
  grade: number | null;
  length: number | null;
  source: string;
  verified: boolean;
};

export type SurveyLine = {
  id: string;
  name: string;
  group: 'stormwater' | 'sewer' | 'water' | 'esc' | 'catchment';
  covered: boolean;
};

export type SurveyBook = {
  projectNumber: string;
  site: string;
  note: string;
  structures: StructureRow[];
  pipes: PipeRow[];
  lines: SurveyLine[];
  features: { id: string; name: string; layer: string; note: string }[];
  catchments: string[];
};

export type CellEdits = Record<string, Record<string, string>>;

export type SurveyEdits = { structures: CellEdits; pipes: CellEdits };

export const EMPTY_EDITS: SurveyEdits = { structures: {}, pipes: {} };

export const WORK_STATUSES: { id: WorkStatus; label: string; score: number }[] = [
  { id: 'excavated', label: 'Excavated', score: 0.25 },
  { id: 'laid', label: 'Laid', score: 0.5 },
  { id: 'backfilled', label: 'Backfilled', score: 0.75 },
  { id: 'tested', label: 'Tested', score: 1 },
];

const book = raw as SurveyBook;

export function surveyBook(): SurveyBook {
  return book;
}

export function emptyWork(): LogWork {
  return { lineIds: [], structureIds: [], status: '', box: null };
}

function num(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function applyCells<T extends { id: string }>(rows: T[], edits: CellEdits, numeric: (keyof T)[]): T[] {
  return rows.map((row) => {
    const patch = edits[row.id];
    if (!patch) return row;
    const next = { ...row, verified: true };
    for (const [key, value] of Object.entries(patch)) {
      if (numeric.includes(key as keyof T)) {
        (next as Record<string, unknown>)[key] = num(value);
      } else if (key in row) {
        (next as Record<string, unknown>)[key] = value;
      }
    }
    return next;
  });
}

export function applySurvey(edits: SurveyEdits | undefined): SurveyBook {
  const cells = edits ?? EMPTY_EDITS;
  return {
    ...book,
    structures: applyCells(book.structures, cells.structures, ['e', 'n', 'surface', 'existingSurface', 'designSurface', 'invert', 'invertOut', 'chainage']),
    pipes: applyCells(book.pipes, cells.pipes, ['diameter', 'grade', 'length']),
  };
}

export type PitKind = 'manhole' | 'inlet' | 'double' | 'grate' | 'headwall';

/** Field inlet is a grated box. Manholes are round. Existing outlets read as a headwall. */
export function pitKind(row: Pick<StructureRow, 'id' | 'type' | 'size'>): PitKind {
  const type = row.type.toLowerCase();
  const id = row.id.toUpperCase();
  if (type.includes('manhole') || row.size.includes('1050')) return 'manhole';
  if (type.includes('headwall') || type.includes('outlet')) return 'headwall';
  if (id.startsWith('EX') || type.includes('existing')) return 'headwall';
  if (type.includes('grate') || type.includes('downpipe')) return 'grate';
  if (type.includes('double')) return 'double';
  return 'inlet';
}

export function placedStructures(rows: StructureRow[]): StructureRow[] {
  return rows.filter((row) => row.e != null && row.n != null);
}

export function distanceMetres(a: { e: number; n: number }, b: { e: number; n: number }): number {
  return Math.hypot(a.e - b.e, a.n - b.n);
}

export function pipeLength(pipe: PipeRow, byId: Map<string, StructureRow>): number | null {
  if (pipe.length != null && pipe.length > 0) return pipe.length;
  const from = byId.get(pipe.from);
  const to = byId.get(pipe.to);
  if (from?.e == null || from.n == null || to?.e == null || to.n == null) return null;
  return distanceMetres({ e: from.e, n: from.n }, { e: to.e, n: to.n });
}

export type LineProgress = {
  id: string;
  name: string;
  covered: boolean;
  structures: number;
  length: number;
  status: WorkStatus | '';
};

export function lineProgress(survey: SurveyBook, logs: LogRecord[]): LineProgress[] {
  const byId = new Map(survey.structures.map((row) => [row.id, row]));
  const storm = survey.lines.filter((line) => line.group === 'stormwater');
  return storm.map((line) => {
    const structures = survey.structures.filter((row) => row.line === line.id).length;
    const length = survey.pipes
      .filter((pipe) => pipe.line === line.id)
      .reduce((sum, pipe) => sum + (pipeLength(pipe, byId) ?? 0), 0);
    const dated = logs
      .filter((record) => record.work?.lineIds.includes(line.id) && record.work.status)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    return {
      id: line.id,
      name: line.name,
      covered: line.covered,
      structures,
      length,
      status: dated[0]?.work?.status || '',
    };
  });
}

export function progressPercent(rows: LineProgress[]): number {
  if (rows.length === 0) return 0;
  const total = rows.reduce((sum, row) => {
    const found = WORK_STATUSES.find((item) => item.id === row.status);
    return sum + (found?.score ?? 0);
  }, 0);
  return Math.round((total / rows.length) * 100);
}

export function statusLabel(status: WorkStatus | ''): string {
  if (!status) return 'Not started';
  return WORK_STATUSES.find((item) => item.id === status)?.label ?? 'Not started';
}

export function formatMetres(value: number | null): string {
  if (value == null) return '—';
  return `${value.toFixed(value >= 100 ? 1 : 2)} m`;
}

export function logsForLine(logs: LogRecord[], lineId: string): LogRecord[] {
  return logs
    .filter((record) => record.work?.lineIds.includes(lineId) || record.pins?.some((pin) => pin.lineId === lineId))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function logsForStructure(logs: LogRecord[], structureId: string): LogRecord[] {
  return logs
    .filter((record) => record.work?.structureIds.includes(structureId) || record.pins?.some((pin) => pin.structureId === structureId))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
}

export type Bounds = { minE: number; minN: number; maxE: number; maxN: number };

export function tightBounds(rows: StructureRow[]): Bounds | null {
  const placed = placedStructures(rows);
  if (placed.length === 0) return null;
  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  for (const row of placed) {
    minE = Math.min(minE, row.e as number);
    maxE = Math.max(maxE, row.e as number);
    minN = Math.min(minN, row.n as number);
    maxN = Math.max(maxN, row.n as number);
  }
  return { minE, minN, maxE, maxN };
}

export function surveyBounds(rows: StructureRow[]): Bounds | null {
  const tight = tightBounds(rows);
  if (!tight) return null;
  const padE = Math.max(12, (tight.maxE - tight.minE) * 0.12);
  const padN = Math.max(12, (tight.maxN - tight.minN) * 0.18);
  return { minE: tight.minE - padE, minN: tight.minN - padN, maxE: tight.maxE + padE, maxN: tight.maxN + padN };
}

export function structuresInBox(rows: StructureRow[], box: WorkBox): StructureRow[] {
  return placedStructures(rows).filter((row) => {
    const e = row.e as number;
    const n = row.n as number;
    return e >= box.e && e <= box.e + box.w && n >= box.n && n <= box.n + box.h;
  });
}

export function boxAround(rows: StructureRow[], pad = 8): WorkBox | null {
  const bounds = surveyBounds(rows.map((row) => ({ ...row })));
  if (!bounds || rows.length === 0) return null;
  const placed = placedStructures(rows);
  if (placed.length === 0) return null;
  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  for (const row of placed) {
    minE = Math.min(minE, row.e as number);
    maxE = Math.max(maxE, row.e as number);
    minN = Math.min(minN, row.n as number);
    maxN = Math.max(maxN, row.n as number);
  }
  return { e: minE - pad, n: minN - pad, w: maxE - minE + pad * 2, h: maxN - minN + pad * 2 };
}

/** Two control points. Plan metres to latitude and longitude, and back. */
export type GeoControl = { e: number; n: number; latitude: number; longitude: number };

export function planFromGps(latitude: number, longitude: number, a: GeoControl, b: GeoControl): { e: number; n: number } | null {
  const de = b.e - a.e;
  const dn = b.n - a.n;
  const dLat = b.latitude - a.latitude;
  const dLon = b.longitude - a.longitude;
  const denom = dLat * dLat + dLon * dLon;
  if (denom < 1e-18) return null;
  const relLat = latitude - a.latitude;
  const relLon = longitude - a.longitude;
  const sRe = (de * dLat + dn * dLon) / denom;
  const sIm = (dn * dLat - de * dLon) / denom;
  return { e: a.e + sRe * relLat - sIm * relLon, n: a.n + sIm * relLat + sRe * relLon };
}
