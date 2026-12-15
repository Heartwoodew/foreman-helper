/**
 * Job 3D map: pits, pipes and planar surfaces from a stormwater book.
 *
 * Local metres are the Trimble site calibration. MGA is computed from that grid.
 * The scene is Y-up: X east, Y level, Z = −north. A job glTF uses that frame
 * after the usual Z-up export (X east, Y AHD, Z −north).
 *
 * Surfaces are the Delaunay TIN of the level points only. Nothing is added
 * between them, and vertical scale stays 1 until the foreman moves the slider.
 */

import { logById } from '../content/logs.ts';
import { toMga } from './mga.ts';
import type { LogId, LogRecord, PhotoMeta } from './state.ts';
import { distanceMetres, pitKind, statusLabel, type PipeRow, type StructureRow, type SurveyBook, type WorkStatus } from './survey.ts';

export const NOT_RECORDED = 'not recorded';

/** True scale. The slider runs from this up to 5. */
export const TRUE_SCALE = 1;
export const MAX_EXAGGERATION = 5;

export type MapLayers = {
  existing: boolean;
  design: boolean;
  imagery: boolean;
  photos: boolean;
  /** future_buildings and future_landscape. Off until the foreman asks. */
  finished: boolean;
  /** Draw those nodes see-through so pipes underneath stay visible. */
  finishedClear: boolean;
};

export const DEFAULT_LAYERS: MapLayers = {
  existing: true,
  design: true,
  imagery: true,
  photos: true,
  finished: false,
  finishedClear: true,
};

export type NodeKind = 'pit' | 'pipe' | 'existing' | 'design' | 'buildings' | 'landscape';

export type ClassifiedNode = { kind: NodeKind; id: string };

const NODE_KIND: Record<string, NodeKind> = {
  terrain_existing: 'existing',
  surface_design: 'design',
  future_buildings: 'buildings',
  future_landscape: 'landscape',
};

/** Blender node name to a pit, pipe, surface, or finished-project part. */
export function classifyNode(name: string): ClassifiedNode | null {
  const clean = name.replace(/\.\d+$/, '').trim();
  const key = clean.toLowerCase();
  const known = NODE_KIND[key];
  if (known) return { kind: known, id: clean };
  const pit = /^pit_(.+)$/i.exec(clean);
  if (pit) return { kind: 'pit', id: pit[1] };
  const line = /^line_(.+)$/i.exec(clean);
  if (line) return { kind: 'pipe', id: line[1] };
  return null;
}

export type InvertRole = 'in' | 'out' | 'il';

export type PitInvert = {
  role: InvertRole;
  il: number;
  pipeId: string;
  label: string;
};

export type PitLevels = {
  existing: number | null;
  design: number | null;
  /** Long-section surface, used as the design level when no design field was stored. */
  sheetSurface: number | null;
  lid: string;
  inverts: PitInvert[];
};

export type LevelPoint = { e: number; n: number; z: number };

export type TinMesh = {
  points: LevelPoint[];
  triangles: [number, number, number][];
};

export type GroundClass = 'above' | 'below' | 'unknown';

export type SceneFrame = {
  originE: number;
  originN: number;
  datum: number;
};

export type PitGraphic = {
  id: string;
  e: number;
  n: number;
  base: number;
  top: number;
  shape: 'box' | 'cylinder';
  w: number;
  d: number;
  radius: number;
  colour: number;
};

export type PipeRun = {
  e0: number;
  n0: number;
  z0: number;
  e1: number;
  n1: number;
  z1: number;
  kind: GroundClass;
};

export type PipeGraphic = {
  id: string;
  colour: number;
  radius: number;
  runs: PipeRun[];
};

export type JobGraphics = {
  frame: SceneFrame;
  flat: boolean;
  pits: PitGraphic[];
  pipes: PipeGraphic[];
  existing: TinMesh | null;
  design: TinMesh | null;
};

export type InfoRow = { label: string; value: string };

export type InfoPhoto = {
  id: string;
  note: string;
  logId: LogId;
  entryId: string;
  date: string;
};

export type InfoLog = {
  id: string;
  logId: LogId;
  title: string;
  date: string;
  status: string;
  notes: string;
};

export type FeatureInfo = {
  kind: 'pit' | 'pipe';
  id: string;
  title: string;
  rows: InfoRow[];
  photos: InfoPhoto[];
  logs: InfoLog[];
};

export type MapLog = { logId: LogId; record: LogRecord };

export type StatusMark = { id: string; kind: 'pit' | 'pipe'; status: WorkStatus | '' };

export type PhotoFit = {
  structures: { id: string; e: number; n: number }[];
  east: number;
  north: number;
  rotation: number;
  scale: number;
};

export type MapContext = {
  book: SurveyBook;
  structures: StructureRow[];
  logs: MapLog[];
  photoMeta: Record<string, PhotoMeta>;
  marks?: StatusMark[];
};

const STATUS_RANK: Record<string, number> = { '': 0, excavated: 1, laid: 2, backfilled: 3, tested: 4 };
const LAID_RANK = STATUS_RANK.laid;

export const STATUS_COLOUR: Record<string, number> = {
  '': 0xc2410c,
  excavated: 0xd97706,
  laid: 0x15803d,
  backfilled: 0x1d4ed8,
  tested: 0x0f766e,
};

type Bag = Record<string, unknown>;

function bagOf(value: object): Bag {
  return value as Bag;
}

function finite(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor + (value >= 0 ? 1e-8 : -1e-8)) / factor;
}

function shown(value: string | null | undefined): string {
  const clean = value?.trim() ?? '';
  return clean || NOT_RECORDED;
}

function levelText(value: number | null): string {
  if (value == null) return NOT_RECORDED;
  return `${value.toFixed(3)} m`;
}

function coordText(value: number | null): string {
  if (value == null) return NOT_RECORDED;
  return value.toFixed(3);
}

export function formatGrade(grade: number | null): string {
  if (grade == null || !Number.isFinite(grade)) return NOT_RECORDED;
  return `${Number(grade.toFixed(3))}%`;
}

export function formatLength(length: number | null): string {
  if (length == null || !(length > 0)) return NOT_RECORDED;
  return `${length.toFixed(3)} m`;
}

/** Obvert is the invert plus the internal diameter. The nominated diameter is used when no bore is stored. */
export function internalDiameterMetres(pipe: PipeRow): number | null {
  const bag = bagOf(pipe);
  const mm = finite(bag.internalDiameter ?? bag.internal ?? bag.bore) ?? (pipe.diameter != null && pipe.diameter > 0 ? pipe.diameter : null);
  if (mm == null || mm <= 0) return null;
  return mm / 1000;
}

export function obvertLevel(il: number | null, internalM: number | null): number | null {
  if (il == null || internalM == null) return null;
  return il + internalM;
}

export function groundRelation(obvert: number | null, existing: number | null): string {
  if (obvert == null || existing == null) return NOT_RECORDED;
  const diff = roundTo(obvert - existing, 2);
  if (diff === 0) return 'level with existing ground';
  const mag = Math.abs(diff).toFixed(2);
  return diff > 0 ? `+${mag} m above ground` : `${mag} m below ground`;
}

export function coverToDesign(obvert: number | null, design: number | null): string {
  if (obvert == null || design == null) return NOT_RECORDED;
  const cover = roundTo(design - obvert, 2);
  if (cover >= 0) return `${cover.toFixed(2)} m`;
  return `${Math.abs(cover).toFixed(2)} m above the design surface`;
}

function invertRole(value: string): InvertRole {
  const role = value.toLowerCase();
  if (role === 'in' || role === 'inlet') return 'in';
  if (role === 'out' || role === 'outlet') return 'out';
  return 'il';
}

function readInvertEntry(value: unknown): PitInvert | null {
  if (!value || typeof value !== 'object') return null;
  const row = bagOf(value);
  const il = finite(row.il ?? row.invert ?? row.level ?? row.rl);
  if (il == null) return null;
  return {
    role: invertRole(text(row.role ?? row.kind)),
    il,
    pipeId: text(row.pipe ?? row.pipeId ?? row.line ?? row.lineId),
    label: text(row.label),
  };
}

export function readPitLevels(row: StructureRow): PitLevels {
  const bag = bagOf(row);
  const levels = bag.levels && typeof bag.levels === 'object' ? bagOf(bag.levels as object) : {};
  const existing = finite(bag.existing ?? bag.existingSurface ?? bag.surfaceExisting ?? levels.existing ?? levels.existingSurface);
  const design = finite(bag.design ?? bag.designSurface ?? bag.surfaceDesign ?? levels.design ?? levels.designSurface);
  const lid = text(bag.lid ?? bag.lidClass ?? bag.grateClass ?? bag.grate ?? bag.class);
  const inverts: PitInvert[] = [];
  for (const list of [bag.inverts, bag.ils, levels.inverts, levels.ils]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const parsed = readInvertEntry(item);
      if (parsed) inverts.push(parsed);
    }
  }
  if (inverts.length === 0) {
    const ilIn = finite(bag.ilIn ?? bag.invertIn ?? levels.ilIn);
    const ilOut = finite(bag.ilOut ?? bag.invertOut ?? levels.ilOut);
    if (ilIn != null) inverts.push({ role: 'in', il: ilIn, pipeId: '', label: '' });
    if (ilOut != null) inverts.push({ role: 'out', il: ilOut, pipeId: '', label: '' });
    if (row.invert != null && !inverts.some((item) => item.il === row.invert)) {
      const role: InvertRole = ilOut != null && ilIn == null ? 'in' : ilIn != null && ilOut == null ? 'out' : 'il';
      inverts.push({ role, il: row.invert, pipeId: '', label: '' });
    }
  }
  return { existing, design, sheetSurface: row.surface, lid, inverts };
}

export function designLevel(levels: PitLevels): number | null {
  return levels.design ?? levels.sheetSurface;
}

export function readSurfacePoints(book: SurveyBook): { e: number; n: number; existing: number | null; design: number | null }[] {
  const bag = bagOf(book);
  const points: { e: number; n: number; existing: number | null; design: number | null }[] = [];
  for (const list of [bag.surfacePoints, bag.surfaces]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const row = bagOf(item);
      const e = finite(row.e ?? row.easting);
      const n = finite(row.n ?? row.northing);
      if (e == null || n == null) continue;
      let existing = finite(row.existing ?? row.existingSurface);
      let design = finite(row.design ?? row.designSurface);
      const z = finite(row.z ?? row.rl ?? row.level);
      const which = text(row.surface ?? row.kind ?? row.layer).toLowerCase();
      if (z != null && existing == null && design == null) {
        if (which === 'design') design = z;
        else existing = z;
      }
      if (existing == null && design == null) continue;
      points.push({ e, n, existing, design });
    }
  }
  return points;
}

export function pipeEndIl(pipe: PipeRow, end: 'from' | 'to', pit: PitLevels | null): number | null {
  const bag = bagOf(pipe);
  const direct =
    end === 'from'
      ? finite(bag.ilFrom ?? bag.fromIl ?? bag.invertFrom ?? bag.upstreamIl)
      : finite(bag.ilTo ?? bag.toIl ?? bag.invertTo ?? bag.downstreamIl);
  if (direct != null) return direct;
  if (!pit) return null;
  const want: InvertRole = end === 'from' ? 'out' : 'in';
  const tagged = pit.inverts.filter((item) => item.pipeId === pipe.id || item.pipeId === pipe.line);
  const byPipe = tagged.find((item) => item.role === want) ?? tagged.find((item) => item.role === 'il');
  if (byPipe) return byPipe.il;
  const open = pit.inverts.filter((item) => !item.pipeId);
  const byRole = open.find((item) => item.role === want);
  if (byRole) return byRole.il;
  if (pit.inverts.length === 1) return pit.inverts[0].il;
  return null;
}

function dedupePoints(points: LevelPoint[]): LevelPoint[] {
  const seen = new Set<string>();
  const unique: LevelPoint[] = [];
  for (const point of points) {
    const key = `${point.e.toFixed(2)}:${point.n.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(point);
  }
  return unique;
}

function insideCircumcircle(pts: { x: number; y: number }[], index: number, tri: { a: number; b: number; c: number }): boolean {
  const a = pts[tri.a];
  const b = pts[tri.b];
  const c = pts[tri.c];
  const p = pts[index];
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return false;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  const radius = (x - a.x) ** 2 + (y - a.y) ** 2;
  return (p.x - x) ** 2 + (p.y - y) ** 2 <= radius + 1e-7;
}

/** 2D Delaunay. Heights are not used, so the TIN cannot grow extra relief. */
export function delaunay(points: { x: number; y: number }[]): [number, number, number][] {
  const count = points.length;
  if (count < 3) return [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  const span = Math.max(maxX - minX, maxY - minY, 1) * 20 + 10;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const pts = points.concat(
    { x: midX - span, y: midY - span },
    { x: midX + span, y: midY - span },
    { x: midX, y: midY + span * 2 },
  );
  type Tri = { a: number; b: number; c: number };
  let tris: Tri[] = [{ a: count, b: count + 1, c: count + 2 }];
  for (let index = 0; index < count; index += 1) {
    const bad: Tri[] = [];
    const keep: Tri[] = [];
    for (const tri of tris) {
      if (insideCircumcircle(pts, index, tri)) bad.push(tri);
      else keep.push(tri);
    }
    const uses = new Map<string, number>();
    const edges: [number, number][] = [];
    for (const tri of bad) {
      for (const edge of [
        [tri.a, tri.b],
        [tri.b, tri.c],
        [tri.c, tri.a],
      ] as [number, number][]) {
        edges.push(edge);
        const key = edge[0] < edge[1] ? `${edge[0]}:${edge[1]}` : `${edge[1]}:${edge[0]}`;
        uses.set(key, (uses.get(key) ?? 0) + 1);
      }
    }
    tris = keep;
    for (const [a, b] of edges) {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (uses.get(key) !== 1) continue;
      uses.set(key, 0);
      tris.push({ a, b, c: index });
    }
  }
  return tris.filter((tri) => tri.a < count && tri.b < count && tri.c < count).map((tri) => [tri.a, tri.b, tri.c]);
}

export function buildTin(points: LevelPoint[]): TinMesh | null {
  const unique = dedupePoints(points);
  if (unique.length < 3) return null;
  const triangles = delaunay(unique.map((point) => ({ x: point.e, y: point.n })));
  if (triangles.length === 0) return null;
  return { points: unique, triangles };
}

function barycentric(e: number, n: number, a: LevelPoint, b: LevelPoint, c: LevelPoint): [number, number, number] | null {
  const abx = b.e - a.e;
  const aby = b.n - a.n;
  const acx = c.e - a.e;
  const acy = c.n - a.n;
  const apx = e - a.e;
  const apy = n - a.n;
  const den = abx * acy - acx * aby;
  if (Math.abs(den) < 1e-9) return null;
  const v = (apx * acy - acx * apy) / den;
  const w = (abx * apy - apx * aby) / den;
  return [1 - v - w, v, w];
}

export function sampleTin(tin: TinMesh, e: number, n: number): number | null {
  for (const [ia, ib, ic] of tin.triangles) {
    const a = tin.points[ia];
    const b = tin.points[ib];
    const c = tin.points[ic];
    if (!a || !b || !c) continue;
    const weights = barycentric(e, n, a, b, c);
    if (!weights) continue;
    const [u, v, w] = weights;
    if (u < -1e-5 || v < -1e-5 || w < -1e-5) continue;
    return u * a.z + v * b.z + w * c.z;
  }
  return null;
}

export function runsFromSamples(samples: { t: number; kind: GroundClass }[]): { t0: number; t1: number; kind: GroundClass }[] {
  if (samples.length === 0) return [{ t0: 0, t1: 1, kind: 'unknown' }];
  const runs: { t0: number; t1: number; kind: GroundClass }[] = [];
  let t0 = 0;
  let kind = samples[0]?.kind ?? 'unknown';
  for (let index = 1; index < samples.length; index += 1) {
    const sample = samples[index];
    const previous = samples[index - 1];
    if (!sample || !previous || sample.kind === kind) continue;
    const cross = (previous.t + sample.t) / 2;
    runs.push({ t0, t1: cross, kind });
    t0 = cross;
    kind = sample.kind;
  }
  runs.push({ t0, t1: 1, kind });
  return runs;
}

export function pipeColour(status: WorkStatus | '', material: string): number {
  if (status) return STATUS_COLOUR[status] ?? STATUS_COLOUR[''];
  const name = material.toLowerCase();
  if (name.includes('rcp') || name.includes('concrete')) return 0x9ca3af;
  if (name.includes('pp') || name.includes('pvc')) return STATUS_COLOUR[''];
  return 0x78716c;
}

function pitColour(status: WorkStatus | ''): number {
  if (!status) return 0xb6aea4;
  return STATUS_COLOUR[status] ?? 0xb6aea4;
}

function footprint(row: StructureRow): { shape: 'box' | 'cylinder'; w: number; d: number; radius: number } {
  const match = /(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i.exec(row.size);
  const width = match ? Number(match[1]) / 1000 : 0.9;
  const depth = match ? Number(match[2]) / 1000 : 0.9;
  if (pitKind(row) === 'manhole') {
    const radius = Math.max(width, depth, 1.05) / 2;
    return { shape: 'cylinder', w: radius * 2, d: radius * 2, radius };
  }
  return { shape: 'box', w: width || 0.9, d: depth || 0.9, radius: Math.max(width, depth) / 2 };
}

function collectLevels(structures: StructureRow[], book: SurveyBook, kind: 'existing' | 'design'): LevelPoint[] {
  const points: LevelPoint[] = [];
  for (const row of structures) {
    if (row.e == null || row.n == null) continue;
    const levels = readPitLevels(row);
    const z = kind === 'existing' ? levels.existing : designLevel(levels);
    if (z == null) continue;
    points.push({ e: row.e, n: row.n, z });
  }
  for (const point of readSurfacePoints(book)) {
    const z = kind === 'existing' ? point.existing : point.design;
    if (z == null) continue;
    points.push({ e: point.e, n: point.n, z });
  }
  return points;
}

function hasAnyLevel(structures: StructureRow[], book: SurveyBook): boolean {
  if (readSurfacePoints(book).length > 0) return true;
  return structures.some((row) => {
    const levels = readPitLevels(row);
    return levels.existing != null || designLevel(levels) != null || levels.inverts.length > 0;
  });
}

function lowestInvert(levels: PitLevels): number | null {
  if (levels.inverts.length === 0) return null;
  return Math.min(...levels.inverts.map((item) => item.il));
}

export function toScene(e: number, n: number, rl: number, frame: SceneFrame): { x: number; y: number; z: number } {
  return { x: e - frame.originE, y: rl - frame.datum, z: -(n - frame.originN) };
}

export function buildGraphics(book: SurveyBook, structures: StructureRow[]): JobGraphics {
  const placed = structures.filter((row) => row.e != null && row.n != null);
  const originE = placed.length ? placed.reduce((sum, row) => sum + (row.e as number), 0) / placed.length : 0;
  const originN = placed.length ? placed.reduce((sum, row) => sum + (row.n as number), 0) / placed.length : 0;
  const flat = !hasAnyLevel(placed, book);
  const existing = buildTin(collectLevels(placed, book, 'existing'));
  const design = buildTin(collectLevels(placed, book, 'design'));
  const byId = new Map(placed.map((row) => [row.id, row]));
  const levelsById = new Map(placed.map((row) => [row.id, readPitLevels(row)]));
  const heights: number[] = [];
  const pits: PitGraphic[] = [];
  for (const row of placed) {
    const levels = levelsById.get(row.id) as PitLevels;
    const foot = footprint(row);
    const invert = lowestInvert(levels);
    const topLevel = designLevel(levels) ?? levels.existing;
    let base = invert;
    let top = topLevel;
    if (base == null && top != null) base = top - 1.2;
    if (top == null && base != null) top = base + 1.2;
    if (base == null || top == null) {
      base = 0;
      top = 1.2;
    }
    if (top < base + 0.15) top = base + 0.15;
    heights.push(base, top);
    pits.push({
      id: row.id,
      e: row.e as number,
      n: row.n as number,
      base,
      top,
      shape: foot.shape,
      w: foot.w,
      d: foot.d,
      radius: foot.radius,
      colour: pitColour(''),
    });
  }
  const pipes: PipeGraphic[] = [];
  for (const pipe of book.pipes) {
    const from = byId.get(pipe.from);
    const to = byId.get(pipe.to);
    if (!from || !to || from.e == null || from.n == null || to.e == null || to.n == null) continue;
    const fromLevels = levelsById.get(from.id) ?? null;
    const toLevels = levelsById.get(to.id) ?? null;
    const il0 = pipeEndIl(pipe, 'from', fromLevels);
    const il1 = pipeEndIl(pipe, 'to', toLevels);
    const diameter = internalDiameterMetres(pipe);
    const radius = diameter != null ? diameter / 2 : 0.075;
    const existing0 = fromLevels?.existing ?? null;
    const existing1 = toLevels?.existing ?? null;
    const samples: { t: number; kind: GroundClass }[] = [];
    const steps = 8;
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const e = (from.e as number) + ((to.e as number) - (from.e as number)) * t;
      const n = (from.n as number) + ((to.n as number) - (from.n as number)) * t;
      const il = il0 != null && il1 != null ? il0 + (il1 - il0) * t : null;
      const obvert = obvertLevel(il, diameter);
      const sampled = existing ? sampleTin(existing, e, n) : null;
      const ground = sampled != null ? sampled : existing0 != null && existing1 != null ? existing0 + (existing1 - existing0) * t : null;
      const kind: GroundClass = obvert == null || ground == null ? 'unknown' : obvert >= ground - 0.005 ? 'above' : 'below';
      samples.push({ t, kind });
    }
    const runs: PipeRun[] = [];
    for (const run of runsFromSamples(samples)) {
      const at = (t: number) => {
        const e = (from.e as number) + ((to.e as number) - (from.e as number)) * t;
        const n = (from.n as number) + ((to.n as number) - (from.n as number)) * t;
        const il = il0 != null && il1 != null ? il0 + (il1 - il0) * t : null;
        return { e, n, z: il == null ? null : il + radius };
      };
      const start = at(run.t0);
      const end = at(run.t1);
      const samePlace = Math.hypot(end.e - start.e, end.n - start.n) < 0.05 && start.z != null && end.z != null && Math.abs(end.z - start.z) < 0.02;
      if (samePlace) continue;
      if (start.z != null) heights.push(start.z);
      if (end.z != null) heights.push(end.z);
      runs.push({ e0: start.e, n0: start.n, z0: start.z ?? Number.NaN, e1: end.e, n1: end.n, z1: end.z ?? Number.NaN, kind: run.kind });
    }
    if (runs.length === 0) continue;
    pipes.push({ id: pipe.id, colour: pipeColour('', pipe.material), radius, runs });
  }
  for (const point of existing?.points ?? []) heights.push(point.z);
  for (const point of design?.points ?? []) heights.push(point.z);
  const datum = flat || heights.length === 0 ? 0 : Math.min(...heights);
  const pipesOnDatum = pipes.map((pipe) => ({
    ...pipe,
    runs: pipe.runs.map((run) => ({
      ...run,
      z0: Number.isFinite(run.z0) ? run.z0 : datum + pipe.radius,
      z1: Number.isFinite(run.z1) ? run.z1 : datum + pipe.radius,
    })),
  }));
  return { frame: { originE, originN, datum }, flat, pits, pipes: pipesOnDatum, existing, design };
}

/** Paint pit and pipe colours from the latest log or mark-work status. */
export function colourGraphics(graphics: JobGraphics, book: SurveyBook, structures: StructureRow[], logs: MapLog[], marks: StatusMark[] = []): JobGraphics {
  const pits = graphics.pits.map((pit) => {
    const row = structures.find((item) => item.id === pit.id);
    const status = row ? featureStatus('pit', row, null, logs, marks).status : '';
    return { ...pit, colour: pitColour(status) };
  });
  const pipes = graphics.pipes.map((pipe) => {
    const row = book.pipes.find((item) => item.id === pipe.id);
    const status = row ? featureStatus('pipe', null, row, logs, marks).status : '';
    return { ...pipe, colour: pipeColour(status, row?.material ?? '') };
  });
  return { ...graphics, pits, pipes };
}

function asStatus(value: string | undefined): WorkStatus | '' {
  if (value === 'excavated' || value === 'laid' || value === 'backfilled' || value === 'tested') return value;
  return '';
}

export function featureStatus(
  kind: 'pit' | 'pipe',
  pit: StructureRow | null,
  pipe: PipeRow | null,
  logs: MapLog[],
  marks: StatusMark[] = [],
): { status: WorkStatus | ''; laidDate: string } {
  const id = kind === 'pit' ? pit?.id ?? '' : pipe?.id ?? '';
  const lineId = kind === 'pit' ? pit?.line ?? '' : pipe?.line ?? '';
  const matched = logs.filter((entry) => {
    const work = entry.record.work;
    if (!work?.status) return false;
    if (kind === 'pit' && pit && work.structureIds.includes(pit.id)) return true;
    return work.lineIds.includes(lineId) || work.lineIds.includes(id);
  });
  const specific =
    kind === 'pit' && pit ? matched.filter((entry) => entry.record.work?.structureIds.includes(pit.id)) : matched;
  const chosen = specific.length > 0 ? specific : matched;
  const ordered = chosen.slice().sort((a, b) => b.record.date.localeCompare(a.record.date) || b.record.id.localeCompare(a.record.id));
  let status = asStatus(ordered[0]?.record.work?.status);
  const laid = chosen
    .filter((entry) => STATUS_RANK[asStatus(entry.record.work?.status)] >= LAID_RANK)
    .map((entry) => entry.record.date)
    .sort();
  const mark = marks.find((item) => item.kind === kind && (item.id === id || item.id === lineId));
  const markStatus = asStatus(mark?.status);
  if ((STATUS_RANK[markStatus] ?? 0) > (STATUS_RANK[status] ?? 0)) status = markStatus;
  return { status, laidDate: laid[0] ?? '' };
}

function photoNoteText(meta: PhotoMeta | undefined): string {
  if (!meta) return '';
  const bag = meta as PhotoMeta & Bag;
  for (const key of ['note', 'notes', 'caption', 'comment']) {
    const value = bag[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function recordPhotoIds(record: LogRecord): string[] {
  return [...(record.photoIds ?? []), ...(record.prestartPhotoIds ?? []), ...(record.costingPhotoIds ?? [])].filter(Boolean);
}

function logTouches(entry: MapLog, kind: 'pit' | 'pipe', pit: StructureRow | null, pipe: PipeRow | null, meta: PhotoMeta | undefined, photoId: string): boolean {
  const record = entry.record;
  const pin = (record.pins ?? []).find((item) => item.photoId === photoId);
  const fix = meta?.fix?.choice === 'cleared' ? undefined : meta?.fix?.confirmed;
  if (kind === 'pit' && pit) {
    if (pin?.structureId === pit.id || pin?.lineId === pit.line) return true;
    if (fix?.pitId === pit.id || fix?.lineId === pit.line) return true;
    if (record.work?.structureIds.includes(pit.id) || record.work?.lineIds.includes(pit.line)) return true;
    return false;
  }
  if (!pipe) return false;
  if (pin?.lineId === pipe.line || pin?.lineId === pipe.id) return true;
  if (fix?.pipeId === pipe.id || fix?.lineId === pipe.line || fix?.fromId === pipe.from || fix?.toId === pipe.to) return true;
  if (record.work?.lineIds.includes(pipe.line) || record.work?.lineIds.includes(pipe.id)) return true;
  return false;
}

export function linkedPhotos(kind: 'pit' | 'pipe', pit: StructureRow | null, pipe: PipeRow | null, ctx: MapContext): InfoPhoto[] {
  const photos: InfoPhoto[] = [];
  const seen = new Set<string>();
  for (const entry of ctx.logs) {
    for (const id of recordPhotoIds(entry.record)) {
      if (seen.has(id)) continue;
      const meta = ctx.photoMeta[id];
      if (!logTouches(entry, kind, pit, pipe, meta, id)) continue;
      seen.add(id);
      photos.push({
        id,
        note: shown(photoNoteText(meta)),
        logId: entry.logId,
        entryId: entry.record.id,
        date: entry.record.date,
      });
    }
  }
  return photos.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

function linkedLogs(kind: 'pit' | 'pipe', pit: StructureRow | null, pipe: PipeRow | null, ctx: MapContext): InfoLog[] {
  const rows: InfoLog[] = [];
  for (const entry of ctx.logs) {
    const record = entry.record;
    const pinHit =
      kind === 'pit' && pit
        ? (record.pins ?? []).some((pin) => pin.structureId === pit.id || pin.lineId === pit.line)
        : (record.pins ?? []).some((pin) => pin.lineId === pipe?.line || pin.lineId === pipe?.id);
    const workHit =
      kind === 'pit' && pit
        ? Boolean(record.work?.structureIds.includes(pit.id) || record.work?.lineIds.includes(pit.line))
        : Boolean(pipe && (record.work?.lineIds.includes(pipe.line) || record.work?.lineIds.includes(pipe.id)));
    if (!pinHit && !workHit) continue;
    rows.push({
      id: record.id,
      logId: entry.logId,
      title: logById(entry.logId)?.title ?? entry.logId,
      date: record.date,
      status: record.work?.status ? statusLabel(record.work.status) : NOT_RECORDED,
      notes: shown(record.notes),
    });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

function invertLabel(item: PitInvert): string {
  const role = item.role === 'in' ? 'IL in' : item.role === 'out' ? 'IL out' : 'Invert level';
  const pipe = item.pipeId ? ` · ${item.pipeId}` : '';
  const extra = item.label ? ` · ${item.label}` : '';
  return `${role}${pipe}${extra}`;
}

function depthText(surface: number | null, il: number, kind: 'design' | 'existing'): string {
  if (surface == null) return NOT_RECORDED;
  const depth = surface - il;
  if (depth >= -0.0005) return `${depth.toFixed(3)} m`;
  const name = kind === 'design' ? 'the design surface' : 'existing ground';
  return `invert is ${Math.abs(depth).toFixed(3)} m above ${name}`;
}

export function describePit(id: string, ctx: MapContext): FeatureInfo | null {
  const row = ctx.structures.find((item) => item.id === id);
  if (!row) return null;
  const levels = readPitLevels(row);
  const mga = row.e != null && row.n != null ? toMga(row.e, row.n) : null;
  const status = featureStatus('pit', row, null, ctx.logs, ctx.marks);
  const logs = linkedLogs('pit', row, null, ctx);
  const dates = [...new Set(logs.map((item) => item.date))].sort();
  const rows: InfoRow[] = [
    { label: 'Pit ID', value: row.id },
    { label: 'Type', value: shown(row.type) },
    { label: 'Size', value: shown(row.size) },
    { label: 'Lid / grate class', value: shown(levels.lid) },
    { label: 'Local easting', value: coordText(row.e) },
    { label: 'Local northing', value: coordText(row.n) },
    { label: 'MGA easting', value: mga ? coordText(mga.e) : NOT_RECORDED },
    { label: 'MGA northing', value: mga ? coordText(mga.n) : NOT_RECORDED },
    { label: 'Existing surface', value: levelText(levels.existing) },
    { label: 'Design surface', value: levelText(designLevel(levels)) },
  ];
  if (levels.inverts.length === 0) {
    rows.push({ label: 'Invert level', value: NOT_RECORDED }, { label: 'Depth to invert', value: NOT_RECORDED });
  } else {
    for (const item of levels.inverts) {
      rows.push({ label: invertLabel(item), value: levelText(item.il) });
      rows.push({ label: `Depth to invert, design surface · ${invertLabel(item)}`, value: depthText(designLevel(levels), item.il, 'design') });
      rows.push({ label: `Depth to invert, existing ground · ${invertLabel(item)}`, value: depthText(levels.existing, item.il, 'existing') });
    }
  }
  const links = ctx.book.pipes.filter((pipe) => pipe.from === row.id || pipe.to === row.id);
  if (links.length === 0) rows.push({ label: 'Connected lines', value: NOT_RECORDED });
  for (const pipe of links) {
    const other = pipe.from === row.id ? pipe.to : pipe.from;
    const detail = [pipe.diameter ? `${pipe.diameter} mm` : '', pipe.material.trim()].filter(Boolean).join(' ');
    rows.push({ label: 'Connected line', value: `${pipe.id} · ${row.id} to ${other} · ${detail || NOT_RECORDED}` });
  }
  rows.push(
    { label: 'Status', value: status.status ? statusLabel(status.status) : 'Not started' },
    { label: 'Drawing', value: shown(row.source) },
    { label: 'Dates worked', value: dates.length ? dates.join(', ') : NOT_RECORDED },
  );
  if (row.correction) {
    rows.push({
      label: 'Field correction',
      value: `${row.correction.note}. Sheet setout E ${row.correction.surveyE} N ${row.correction.surveyN}.`,
    });
  }
  return { kind: 'pit', id: row.id, title: row.id, rows, photos: linkedPhotos('pit', row, null, ctx), logs };
}

export function describePipe(id: string, ctx: MapContext): FeatureInfo | null {
  const pipe = ctx.book.pipes.find((item) => item.id === id);
  if (!pipe) return null;
  const from = ctx.structures.find((item) => item.id === pipe.from) ?? null;
  const to = ctx.structures.find((item) => item.id === pipe.to) ?? null;
  const fromLevels = from ? readPitLevels(from) : null;
  const toLevels = to ? readPitLevels(to) : null;
  const ilFrom = pipeEndIl(pipe, 'from', fromLevels);
  const ilTo = pipeEndIl(pipe, 'to', toLevels);
  const internal = internalDiameterMetres(pipe);
  const line = ctx.book.lines.find((item) => item.id === pipe.line);
  const status = featureStatus('pipe', null, pipe, ctx.logs, ctx.marks);
  const logs = linkedLogs('pipe', null, pipe, ctx);
  const plan =
    from?.e != null && from.n != null && to?.e != null && to.n != null
      ? distanceMetres({ e: from.e, n: from.n }, { e: to.e, n: to.n })
      : null;
  const endRows = (name: string, il: number | null, levels: PitLevels | null): InfoRow[] => {
    const obvert = obvertLevel(il, internal);
    const design = levels ? designLevel(levels) : null;
    return [
      { label: `IL at ${name}`, value: levelText(il) },
      { label: `Obvert at ${name}`, value: levelText(obvert) },
      { label: `Top of pipe vs existing ground at ${name}`, value: groundRelation(obvert, levels?.existing ?? null) },
      { label: `Cover to design surface at ${name}`, value: coverToDesign(obvert, design) },
    ];
  };
  const rows: InfoRow[] = [
    { label: 'Line ID', value: pipe.id },
    { label: 'Line', value: shown(line?.name || pipe.line) },
    { label: 'From', value: shown(pipe.from) },
    { label: 'To', value: shown(pipe.to) },
    { label: 'Diameter', value: pipe.diameter ? `${pipe.diameter} mm` : NOT_RECORDED },
    { label: 'Material', value: shown(pipe.material) },
    { label: 'Length', value: formatLength(pipe.length) },
    { label: 'Grade', value: formatGrade(pipe.grade) },
    { label: 'Plan distance', value: plan != null ? `${plan.toFixed(3)} m` : NOT_RECORDED },
    ...endRows(pipe.from || 'start', ilFrom, fromLevels),
    ...endRows(pipe.to || 'end', ilTo, toLevels),
    { label: 'Status', value: status.status ? statusLabel(status.status) : 'Not started' },
    { label: 'Laid date', value: shown(status.laidDate) },
    { label: 'Drawing', value: shown(pipe.source) },
  ];
  return { kind: 'pipe', id: pipe.id, title: pipe.id, rows, photos: linkedPhotos('pipe', null, pipe, ctx), logs };
}

export function infoValue(info: FeatureInfo, label: string): string {
  return info.rows.find((row) => row.label === label)?.value ?? '';
}

const MONEY_KEY = /price|cost|rate|charge|dollar|\$/i;

function extraNumber(value: unknown): number | null {
  return finite(value);
}

function extraText(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return '';
  const clean = value.trim();
  if (!clean || clean === '[]' || clean === '{}') return '';
  return clean;
}

function sameFigure(shown: string, next: string): boolean {
  const left = Number(shown.replace(/[^\d.-]/g, ''));
  const right = Number(next.replace(/[^\d.-]/g, ''));
  if (Number.isFinite(left) && Number.isFinite(right)) return Math.abs(left - right) < 0.02;
  return shown.trim().toLowerCase() === next.trim().toLowerCase();
}

function writeRow(rows: InfoRow[], label: string, value: string) {
  if (!value || value === NOT_RECORDED || MONEY_KEY.test(label)) return;
  const row = rows.find((item) => item.label === label);
  if (!row) {
    rows.push({ label, value });
    return;
  }
  if (row.value === NOT_RECORDED) {
    row.value = value;
    return;
  }
  if (sameFigure(row.value, value)) return;
  const modelLabel = `Model ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
  if (!MONEY_KEY.test(modelLabel) && !rows.some((item) => item.label === modelLabel)) rows.push({ label: modelLabel, value });
}

/** Fill blank book rows from a glTF node extra, and keep a model row when the two disagree. */
export function mergeModelRecord(info: FeatureInfo, extras: Record<string, unknown> | null | undefined): FeatureInfo {
  if (!extras) return info;
  const rows = info.rows.map((row) => ({ ...row }));
  if (info.kind === 'pit') {
    writeRow(rows, 'Type', extraText(extras.type));
    writeRow(rows, 'Size', extraText(extras.size));
    writeRow(rows, 'Existing surface', levelText(extraNumber(extras.existing_rl)));
    writeRow(rows, 'Design surface', levelText(extraNumber(extras.design_rl)));
    writeRow(rows, 'Local easting', extraNumber(extras.local_e) == null ? '' : extraNumber(extras.local_e)!.toFixed(3));
    writeRow(rows, 'Local northing', extraNumber(extras.local_n) == null ? '' : extraNumber(extras.local_n)!.toFixed(3));
    writeRow(rows, 'MGA easting', extraNumber(extras.mga2020_e) == null ? '' : extraNumber(extras.mga2020_e)!.toFixed(3));
    writeRow(rows, 'MGA northing', extraNumber(extras.mga2020_n) == null ? '' : extraNumber(extras.mga2020_n)!.toFixed(3));
    const ilIn = extraNumber(extras.il_in);
    const ilOut = extraNumber(extras.il_out);
    if (rows.some((row) => row.label === 'Invert level' && row.value === NOT_RECORDED)) {
      const index = rows.findIndex((row) => row.label === 'Invert level');
      const remove = rows.findIndex((row) => row.label === 'Depth to invert');
      if (remove > index) rows.splice(remove, 1);
      rows.splice(index, 1);
      if (ilIn != null) rows.splice(index, 0, { label: 'IL in', value: levelText(ilIn) });
      if (ilOut != null) rows.splice(index + (ilIn != null ? 1 : 0), 0, { label: 'IL out', value: levelText(ilOut) });
      if (ilIn == null && ilOut == null) rows.splice(index, 0, { label: 'Invert level', value: NOT_RECORDED });
    } else {
      const shownLevel = (level: number | null) =>
        level != null && rows.some((row) => (row.label.startsWith('IL') || row.label.startsWith('Invert')) && sameFigure(row.value, levelText(level)));
      if (ilIn != null && !shownLevel(ilIn)) writeRow(rows, 'IL in', levelText(ilIn));
      if (ilOut != null && !shownLevel(ilOut)) writeRow(rows, 'IL out', levelText(ilOut));
    }
    const above = extraNumber(extras.top_above_existing_m);
    if (above != null) writeRow(rows, 'Lid above existing ground', groundRelation(above, 0).replace('+0.00 m above ground', 'level with existing ground'));
  } else {
    const diameter = extraNumber(extras.diameter_mm);
    writeRow(rows, 'Diameter', diameter == null ? '' : `${diameter} mm`);
    writeRow(rows, 'Material', extraText(extras.material));
    const grade = extraNumber(extras.grade_pct);
    writeRow(rows, 'Grade', grade == null ? '' : formatGrade(grade));
    const drawn = extraNumber(extras.length_drawing_m);
    const run = extraNumber(extras.length_m);
    writeRow(rows, 'Length', drawn != null ? formatLength(drawn) : run != null ? formatLength(run) : '');
    writeRow(rows, 'IL at ' + extraText(extras.from), levelText(extraNumber(extras.il_us)));
    writeRow(rows, 'IL at ' + extraText(extras.to), levelText(extraNumber(extras.il_ds)));
    const proud = extraNumber(extras.obvert_max_above_existing_m);
    if (proud != null && rows.some((row) => row.label.startsWith('Top of pipe vs existing ground') && row.value === NOT_RECORDED)) {
      writeRow(rows, 'Highest above existing ground', groundRelation(proud, 0));
    }
    const cover = extraNumber(extras.min_cover_to_design_m);
    if (cover != null && rows.some((row) => row.label.startsWith('Cover to design surface') && row.value === NOT_RECORDED)) {
      writeRow(rows, 'Cover to design surface', coverToDesign(0, cover));
    }
  }
  const assumption = extraText(extras.assumed);
  if (assumption) writeRow(rows, 'Assumption', assumption);
  const note = extraText(extras.note);
  if (note) writeRow(rows, 'Model note', note);
  const source = extraText(extras.level_source) || extraText(extras.il_source);
  if (source) writeRow(rows, 'Level source', source);
  const position = extraText(extras.position_source);
  if (position) writeRow(rows, 'Position source', position);
  const lidNote = extraText(extras.lid_note);
  if (lidNote) writeRow(rows, 'Lid note', lidNote);
  const flag = extraText(extras.plan_flag);
  if (flag) writeRow(rows, 'Plan check', flag);
  return { ...info, rows };
}

export function jobModelUrl(book: SurveyBook, base: string): string | null {
  const bag = bagOf(book);
  let value = '';
  if (typeof bag.model === 'string') value = bag.model.trim();
  else if (bag.model && typeof bag.model === 'object') {
    const model = bagOf(bag.model as object);
    value = text(model.url ?? model.file ?? model.path);
  } else if (typeof bag.modelUrl === 'string') value = bag.modelUrl.trim();
  else if (typeof bag.glb === 'string') value = bag.glb.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const root = base.endsWith('/') ? base : `${base}/`;
  return `${root}${value.replace(/^\.\//, '')}`;
}

export function parsePhotoFit(value: unknown): PhotoFit | null {
  if (!value || typeof value !== 'object') return null;
  const bag = bagOf(value);
  const structures: { id: string; e: number; n: number }[] = [];
  const list = Array.isArray(bag.structures) ? bag.structures : Array.isArray(bag.pits) ? bag.pits : [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const row = bagOf(item);
    const id = text(row.id);
    const e = finite(row.e ?? row.easting);
    const n = finite(row.n ?? row.northing);
    if (!id || e == null || n == null) continue;
    structures.push({ id, e, n });
  }
  const east = finite(bag.east ?? bag.dx) ?? 0;
  const north = finite(bag.north ?? bag.dy) ?? 0;
  const rotation = finite(bag.rotation) ?? 0;
  const scale = finite(bag.scale);
  const scaled = scale != null && scale > 0 ? scale : 1;
  if (structures.length === 0 && east === 0 && north === 0 && rotation === 0 && scaled === 1) return null;
  return { structures, east, north, rotation, scale: scaled };
}

export function applyPhotoFit(structures: StructureRow[], fit: PhotoFit | null): StructureRow[] {
  if (!fit || fit.structures.length === 0) return structures;
  const byId = new Map(fit.structures.map((row) => [row.id, row]));
  return structures.map((row) => {
    const hit = byId.get(row.id);
    if (!hit) return row;
    return { ...row, e: hit.e, n: hit.n };
  });
}

const photoFitLoaders = import.meta.glob(['../../../data/*photo-fit*.json', '../../../data/*photo*georef*.json'], { import: 'default' });

export async function loadPhotoFit(): Promise<PhotoFit | null> {
  const keys = Object.keys(photoFitLoaders).sort();
  const load = keys[0] ? photoFitLoaders[keys[0]] : undefined;
  if (!load) return null;
  try {
    return parsePhotoFit(await load());
  } catch {
    return null;
  }
}
