import { locatedStructures } from './corrections.ts';
import { wgsToLocal } from './mga.ts';
import { surveyBook, type PipeRow, type StructureRow } from './survey.ts';
import type { PhotoFeatureRef, PhotoFix, PhotoMeta } from './state.ts';

/** Phone GPS on this job is about ±3–5 m when the file does not say. */
export const PHONE_ACCURACY_M = 4;

const CONE_HALF_DEG = 30;
const CONE_RANGE_M = 40;
const MAX_MATCH_M = 45;
const LINE_END_SLACK_M = 3;
const AT_PIT_M = 2.5;

export type PhotoMatch = {
  kind: 'pit' | 'line';
  distance: number;
  chainage?: number;
  pitId?: string;
  fromId?: string;
  toId?: string;
  lineId?: string;
  pipeId?: string;
  inFront: boolean;
  confidence: 'high' | 'medium' | 'low';
};

type Draft = Omit<PhotoMatch, 'confidence'> & { align: number };

export function photoFixFromReading(input: {
  latitude: number;
  longitude: number;
  altitude?: number | null;
  heading?: number | null;
  accuracy?: number | null;
}): PhotoFix {
  const local = wgsToLocal(input.latitude, input.longitude);
  const heading = normalHeading(input.heading);
  const altitude = finite(input.altitude);
  const accuracy = finite(input.accuracy);
  return {
    localE: local.e,
    localN: local.n,
    altitude: altitude ?? undefined,
    heading,
    accuracy: accuracy != null && accuracy >= 0 ? accuracy : undefined,
    choice: 'auto',
  };
}

/**
 * Nearest pits by distance, and pipe runs by perpendicular distance plus chainage.
 * A heading prefers features inside a 60° cone, out to about 40 m, over ones behind the camera.
 */
export function suggestPhoto(
  point: { e: number; n: number },
  heading: number | null | undefined,
  structures: StructureRow[],
  pipes: PipeRow[],
  accuracy?: number | null,
): PhotoMatch[] {
  const face = normalHeading(heading) ?? null;
  const byId = new Map(structures.map((row) => [row.id, row]));
  const drafts: Draft[] = [];

  for (const row of structures) {
    if (row.e == null || row.n == null) continue;
    const distance = Math.hypot(row.e - point.e, row.n - point.n);
    if (distance > MAX_MATCH_M) continue;
    const align = face == null ? 0 : angleBetween(bearingDeg(point.e, point.n, row.e, row.n), face);
    const inFront = face == null || distance <= 1.2 || (distance <= CONE_RANGE_M && align <= CONE_HALF_DEG);
    drafts.push({
      kind: 'pit',
      distance,
      pitId: row.id,
      lineId: row.line,
      inFront,
      align,
    });
  }

  for (const pipe of pipes) {
    const from = byId.get(pipe.from);
    const to = byId.get(pipe.to);
    if (from?.e == null || from.n == null || to?.e == null || to.n == null) continue;
    const hit = closestOnSegment(point, { e: from.e, n: from.n }, { e: to.e, n: to.n });
    if (!hit || hit.distance > MAX_MATCH_M) continue;
    const inFront = face == null || segmentInFront(point, { e: from.e, n: from.n }, { e: to.e, n: to.n }, face);
    drafts.push({
      kind: 'line',
      distance: hit.distance,
      chainage: hit.chainage,
      fromId: pipe.from,
      toId: pipe.to,
      lineId: pipe.line,
      pipeId: pipe.id,
      inFront,
      align: lineAlign(face, { e: from.e, n: from.n }, { e: to.e, n: to.n }),
    });
  }

  drafts.sort((a, b) => {
    const front = Number(!a.inFront) - Number(!b.inFront);
    if (front !== 0) return front;
    if (Math.abs(a.distance - b.distance) > 0.4) return a.distance - b.distance;
    return a.align - b.align;
  });

  const unique: Draft[] = [];
  const seen = new Set<string>();
  for (const item of drafts) {
    const key = item.kind === 'pit' ? `pit:${item.pitId}` : `line:${item.fromId}:${item.toId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  return unique.slice(0, 3).map((item, index, list) => ({
    kind: item.kind,
    distance: item.distance,
    chainage: item.chainage,
    pitId: item.pitId,
    fromId: item.fromId,
    toId: item.toId,
    lineId: item.lineId,
    pipeId: item.pipeId,
    inFront: item.inFront,
    confidence: confidenceOf(item, list[index + 1], accuracy, face),
  }));
}

export function chipText(match: PhotoMatch): string {
  const dist = `≈${Math.round(match.distance)} m`;
  if (match.kind === 'pit') {
    const verb = match.distance <= AT_PIT_M ? 'At pit' : 'Near pit';
    return `${verb} ${match.pitId} (${dist})`;
  }
  const chainage = Math.round(match.chainage ?? 0);
  return `Near ${match.fromId} → ${match.toId} (${dist}, ch ${chainage} m)`;
}

export function diaryTag(match: PhotoMatch): string {
  if (match.kind === 'line' && match.fromId && match.toId) return `trench ${match.fromId}–${match.toId}`;
  return `pit ${match.pitId}`;
}

/** "Photos: trench 1/1J–2/1J (3), pit 2/1J (1)" */
export function diaryPhotoLine(tags: string[]): string {
  if (tags.length === 0) return '';
  const counts = new Map<string, number>();
  for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const parts = [...counts.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    const trench = Number(!a[0].startsWith('trench')) - Number(!b[0].startsWith('trench'));
    if (trench !== 0) return trench;
    return a[0].localeCompare(b[0]);
  });
  return `Photos: ${parts.map(([tag, count]) => `${tag} (${count})`).join(', ')}`;
}

export function featureRefOf(match: PhotoMatch): PhotoFeatureRef {
  return {
    kind: match.kind,
    pitId: match.pitId,
    fromId: match.fromId,
    toId: match.toId,
    lineId: match.lineId,
    pipeId: match.pipeId,
  };
}

export function sameFeature(match: PhotoMatch, ref: PhotoFeatureRef): boolean {
  if (match.kind !== ref.kind) return false;
  if (ref.kind === 'pit') return match.pitId === ref.pitId;
  return match.fromId === ref.fromId && match.toId === ref.toId;
}

export function placeForPhoto(
  meta: PhotoMeta | undefined,
  structures: StructureRow[],
  pipes: PipeRow[],
): { match: PhotoMatch | null; alternatives: PhotoMatch[] } {
  const fix = meta?.fix;
  if (!fix || meta.geoSource === 'none') return { match: null, alternatives: [] };
  const point = { e: fix.localE, n: fix.localN };
  const ranked = suggestPhoto(point, fix.heading, structures, pipes, fix.accuracy);
  if (fix.choice === 'cleared') return { match: null, alternatives: ranked };
  if (fix.choice === 'confirmed' && fix.confirmed) {
    const confirmed = ranked.find((item) => sameFeature(item, fix.confirmed as PhotoFeatureRef)) ?? featureAt(fix.confirmed, point, structures, pipes, fix.accuracy);
    const alternatives = ranked.filter((item) => !confirmed || !sameFeature(item, featureRefOf(confirmed))).slice(0, 2);
    return { match: confirmed, alternatives };
  }
  return { match: ranked[0] ?? null, alternatives: ranked.slice(1, 3) };
}

export function fixSourceLabel(meta: PhotoMeta): string {
  if (!meta.fix || meta.geoSource === 'none') return '';
  const source = meta.geoSource === 'exif' ? 'EXIF GPS' : 'Phone GPS';
  const accuracy = meta.fix.accuracy;
  const band = accuracy != null ? `±${accuracy < 10 ? accuracy.toFixed(accuracy < 1 ? 1 : 0) : Math.round(accuracy)} m` : `about ±${PHONE_ACCURACY_M} m`;
  return `${source}, ${band}`;
}

let bookCache: { structures: StructureRow[]; pipes: PipeRow[] } | null = null;

/** Corrected stormwater book, without survey-cell edits. */
export function matchBook(): { structures: StructureRow[]; pipes: PipeRow[] } {
  if (!bookCache) {
    const book = surveyBook();
    bookCache = { structures: locatedStructures(book.structures), pipes: book.pipes };
  }
  return bookCache;
}

export function tagsForPhotos(ids: string[], photoMeta: Record<string, PhotoMeta> | undefined): string[] {
  if (!photoMeta) return [];
  const book = matchBook();
  const tags: string[] = [];
  for (const id of ids) {
    const { match } = placeForPhoto(photoMeta[id], book.structures, book.pipes);
    if (match) tags.push(diaryTag(match));
  }
  return tags;
}

function featureAt(
  ref: PhotoFeatureRef,
  point: { e: number; n: number },
  structures: StructureRow[],
  pipes: PipeRow[],
  accuracy?: number | null,
): PhotoMatch | null {
  if (ref.kind === 'pit' && ref.pitId) {
    const row = structures.find((item) => item.id === ref.pitId);
    if (row?.e == null || row.n == null) return null;
    const distance = Math.hypot(row.e - point.e, row.n - point.n);
    return {
      kind: 'pit',
      distance,
      pitId: row.id,
      lineId: row.line,
      inFront: true,
      confidence: confidenceOf({ distance, inFront: true }, undefined, accuracy, null),
    };
  }
  const pipe = pipes.find((item) => item.from === ref.fromId && item.to === ref.toId) ?? pipes.find((item) => item.id === ref.pipeId);
  if (!pipe) return null;
  const from = structures.find((item) => item.id === pipe.from);
  const to = structures.find((item) => item.id === pipe.to);
  if (from?.e == null || from.n == null || to?.e == null || to.n == null) return null;
  const hit = closestOnSegment(point, { e: from.e, n: from.n }, { e: to.e, n: to.n });
  if (!hit) return null;
  return {
    kind: 'line',
    distance: hit.distance,
    chainage: hit.chainage,
    fromId: pipe.from,
    toId: pipe.to,
    lineId: pipe.line,
    pipeId: pipe.id,
    inFront: true,
    confidence: confidenceOf({ distance: hit.distance, inFront: true }, undefined, accuracy, null),
  };
}

function confidenceOf(
  item: { distance: number; inFront: boolean },
  next: { distance: number } | undefined,
  accuracy: number | null | undefined,
  heading: number | null,
): PhotoMatch['confidence'] {
  const sigma = accuracy != null && accuracy > 0 ? accuracy : PHONE_ACCURACY_M;
  const gap = next ? next.distance - item.distance : Math.max(sigma, 8);
  if (sigma > 15 || item.distance > 25) return 'low';
  const close = item.distance <= Math.max(sigma, 3);
  const clear = gap >= Math.max(3, sigma * 0.75);
  const forward = heading == null || item.inFront;
  if (forward && close && clear) return 'high';
  if (forward && item.distance <= Math.max(12, sigma * 2.5)) return 'medium';
  if (!forward && item.distance <= sigma) return 'medium';
  return item.distance <= 15 ? 'medium' : 'low';
}

function closestOnSegment(
  point: { e: number; n: number },
  a: { e: number; n: number },
  b: { e: number; n: number },
): { distance: number; chainage: number } | null {
  const dx = b.e - a.e;
  const dy = b.n - a.n;
  const len2 = dx * dx + dy * dy;
  const len = Math.sqrt(len2);
  if (len < 0.05) return null;
  const t = ((point.e - a.e) * dx + (point.n - a.n) * dy) / len2;
  const slack = LINE_END_SLACK_M / len;
  if (t < -slack || t > 1 + slack) return null;
  const clamped = Math.min(1, Math.max(0, t));
  const e = a.e + clamped * dx;
  const n = a.n + clamped * dy;
  return { distance: Math.hypot(point.e - e, point.n - n), chainage: clamped * len };
}

function segmentInFront(
  point: { e: number; n: number },
  a: { e: number; n: number },
  b: { e: number; n: number },
  heading: number,
): boolean {
  const len = Math.hypot(b.e - a.e, b.n - a.n);
  const steps = Math.max(1, Math.ceil(len));
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const target = { e: a.e + (b.e - a.e) * t, n: a.n + (b.n - a.n) * t };
    const distance = Math.hypot(target.e - point.e, target.n - point.n);
    if (distance < 0.8 || distance > CONE_RANGE_M) continue;
    if (angleBetween(bearingDeg(point.e, point.n, target.e, target.n), heading) <= CONE_HALF_DEG) return true;
  }
  return false;
}

function lineAlign(heading: number | null, a: { e: number; n: number }, b: { e: number; n: number }): number {
  if (heading == null) return 0;
  const forward = bearingDeg(a.e, a.n, b.e, b.n);
  const back = bearingDeg(b.e, b.n, a.e, a.n);
  return Math.min(angleBetween(heading, forward), angleBetween(heading, back));
}

function bearingDeg(fromE: number, fromN: number, toE: number, toN: number): number {
  const deg = (Math.atan2(toE - fromE, toN - fromN) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function angleBetween(a: number, b: number): number {
  const delta = Math.abs(a - b) % 360;
  return delta > 180 ? 360 - delta : delta;
}

function normalHeading(value: number | null | undefined): number | undefined {
  if (value == null || !Number.isFinite(value)) return undefined;
  return ((value % 360) + 360) % 360;
}

function finite(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
