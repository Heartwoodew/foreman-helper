import { bearingDeg, cameraAxes, wrapSigned, type ArNetwork, type ArPit, type ArRun, type CameraPose } from './arview.ts';
import type { VisionHit } from './arvision.ts';
import type { LogRecord } from './state.ts';
import type { StructureRow } from './survey.ts';

export const MATCH_RANGE_M = 10;
export const JUMP_METRES = 3;
export const JUMP_DEGREES = 15;
export const SUSTAIN_FRAMES = 3;

export type GroundFix = { e: number; n: number };

export type GroundSight = {
  kind: 'pit' | 'pipe';
  e: number;
  n: number;
  bearing?: number;
  confidence: number;
};

export type AlignCandidate = {
  kind: 'pit' | 'pipe';
  id: string;
  label: string;
  e: number;
  n: number;
  bearing?: number;
};

export type AlignSolution = {
  offsetE: number;
  offsetN: number;
  headingOffset: number;
  label: string;
  confidence: 'high' | 'fair' | 'low';
  residual: number;
  note: string;
};

export type AlignLock = AlignSolution & { at: number };

const INSTALLED = new Set(['laid', 'backfilled', 'tested']);

/** Pits with a field correction, and pits or lines marked laid, backfilled or tested. */
export function preferredTargets(structures: StructureRow[], logs: LogRecord[]): { pits: string[]; lines: string[] } {
  const pits = new Set<string>();
  const lines = new Set<string>();
  for (const row of structures) {
    if (row.correction) pits.add(row.id);
  }
  for (const log of logs) {
    const status = log.work?.status;
    if (!status || !INSTALLED.has(status)) continue;
    for (const id of log.work?.structureIds ?? []) pits.add(id);
    for (const id of log.work?.lineIds ?? []) lines.add(id);
  }
  return { pits: [...pits], lines: [...lines] };
}

/**
 * Where a screen pixel meets the ground, using the phone's current pose.
 * Returns null when the pixel looks above the horizon.
 */
export function groundAtPixel(
  x: number,
  y: number,
  width: number,
  height: number,
  pose: CameraPose,
  user: GroundFix,
  fovH: number,
  eye = 1.5,
): GroundFix | null {
  if (width < 2 || height < 2) return null;
  const focal = width / 2 / Math.tan(((fovH * Math.PI) / 180) / 2);
  const rightAmount = (x - width / 2) / focal;
  const upAmount = (height / 2 - y) / focal;
  const axes = cameraAxes(pose);
  const east = axes.right.x * rightAmount + axes.up.x * upAmount + axes.forward.x;
  const north = axes.right.y * rightAmount + axes.up.y * upAmount + axes.forward.y;
  const up = axes.right.z * rightAmount + axes.up.z * upAmount + axes.forward.z;
  if (up >= -0.02) return null;
  const distance = -eye / up;
  if (distance < 0.3 || distance > 40) return null;
  return { e: user.e + east * distance, n: user.n + north * distance };
}

export function sightsFromHits(
  hits: VisionHit[],
  viewWidth: number,
  viewHeight: number,
  frameWidth: number,
  frameHeight: number,
  pose: CameraPose,
  user: GroundFix,
  fovH: number,
): GroundSight[] {
  const sights: GroundSight[] = [];
  for (const hit of hits) {
    const x = (hit.x / frameWidth) * viewWidth;
    const y = (hit.y / frameHeight) * viewHeight;
    const ground = groundAtPixel(x, y, viewWidth, viewHeight, pose, user, fovH);
    if (!ground) continue;
    if (hit.kind === 'pipe' && hit.x2 != null && hit.y2 != null) {
      const end = groundAtPixel((hit.x2 / frameWidth) * viewWidth, (hit.y2 / frameHeight) * viewHeight, viewWidth, viewHeight, pose, user, fovH);
      if (!end) continue;
      const east = end.e - ground.e;
      const north = end.n - ground.n;
      if (Math.hypot(east, north) < 0.4) continue;
      sights.push({ kind: 'pipe', e: (ground.e + end.e) / 2, n: (ground.n + end.n) / 2, bearing: bearingDeg(east, north), confidence: hit.confidence });
    } else {
      sights.push({ kind: 'pit', e: ground.e, n: ground.n, confidence: hit.confidence });
    }
  }
  return sights;
}

export function candidatePool(network: ArNetwork, preferredPits: string[], preferredLines: string[]): AlignCandidate[] {
  const pitSet = new Set(preferredPits);
  const lineSet = new Set(preferredLines);
  const preferred = new Set<string>();
  for (const pit of network.pits) {
    if (pitSet.has(pit.id)) preferred.add(`pit:${pit.id}`);
  }
  for (const run of network.runs) {
    const fromPreferred = network.pits.some((pit) => pitSet.has(pit.id) && samePoint(pit, run.e1, run.n1));
    const toPreferred = network.pits.some((pit) => pitSet.has(pit.id) && samePoint(pit, run.e2, run.n2));
    if (fromPreferred || toPreferred || lineSet.has(run.line)) preferred.add(`pipe:${run.id}`);
  }
  const usePreferred = preferred.size > 0;
  const pool: AlignCandidate[] = [];
  for (const pit of network.pits) {
    if (usePreferred && !preferred.has(`pit:${pit.id}`)) continue;
    pool.push({ kind: 'pit', id: pit.id, label: pit.label, e: pit.e, n: pit.n });
  }
  for (const run of network.runs) {
    if (usePreferred && !preferred.has(`pipe:${run.id}`)) continue;
    pool.push(pipeCandidate(run));
  }
  return pool;
}

function samePoint(pit: ArPit, e: number, n: number): boolean {
  return Math.hypot(pit.e - e, pit.n - n) < 0.4;
}

function pipeCandidate(run: ArRun): AlignCandidate {
  const lead = run.label.split('·')[0]?.trim() ?? '';
  const words = lead.split(/\s+/).filter(Boolean).slice(0, 2);
  const short = words.length > 0 ? `${words.join(' ')} run` : 'pipe run';
  return {
    kind: 'pipe',
    id: run.id,
    label: short,
    e: (run.e1 + run.e2) / 2,
    n: (run.n1 + run.n2) / 2,
    bearing: bearingDeg(run.e2 - run.e1, run.n2 - run.n1),
  };
}

type Pair = { sight: GroundSight; target: AlignCandidate; gap: number };

export function matchSights(sights: GroundSight[], pool: AlignCandidate[]): Pair[] {
  const used = new Set<string>();
  const pairs: Pair[] = [];
  const ordered = sights.slice().sort((a, b) => b.confidence - a.confidence);
  for (const sight of ordered) {
    let best: AlignCandidate | null = null;
    let gap = MATCH_RANGE_M;
    for (const target of pool) {
      if (target.kind !== sight.kind) continue;
      if (used.has(`${target.kind}:${target.id}`)) continue;
      const distance = Math.hypot(target.e - sight.e, target.n - sight.n);
      const bearingGap = sight.kind === 'pipe' && sight.bearing != null && target.bearing != null ? Math.abs(wrapSigned(target.bearing - sight.bearing)) : 0;
      if (distance <= gap && bearingGap < 35) {
        gap = distance;
        best = target;
      }
    }
    if (!best) continue;
    used.add(`${best.kind}:${best.id}`);
    pairs.push({ sight, target: best, gap });
  }
  return pairs;
}

/**
 * Position offset and heading offset from pit matches and pipe direction.
 * One pit fixes position. A pipe run fixes heading. Two pits fix both.
 */
export function solveAlignment(pairs: Pair[]): AlignSolution | null {
  const pits = pairs.filter((pair) => pair.target.kind === 'pit');
  const pipes = pairs.filter((pair) => pair.target.kind === 'pipe' && pair.sight.bearing != null && pair.target.bearing != null);
  if (pits.length === 0 && pipes.length === 0) return null;
  let headingOffset = 0;
  if (pits.length >= 2) {
    const east = pits[1].sight.e - pits[0].sight.e;
    const north = pits[1].sight.n - pits[0].sight.n;
    const designEast = pits[1].target.e - pits[0].target.e;
    const designNorth = pits[1].target.n - pits[0].target.n;
    if (Math.hypot(east, north) > 0.8 && Math.hypot(designEast, designNorth) > 0.8) {
      headingOffset = wrapSigned(bearingDeg(designEast, designNorth) - bearingDeg(east, north));
    }
  } else if (pipes.length > 0) {
    headingOffset = wrapSigned((pipes[0].target.bearing as number) - (pipes[0].sight.bearing as number));
  }
  let offsetE = 0;
  let offsetN = 0;
  if (pits.length > 0) {
    const anchor = pits[0];
    offsetE = anchor.target.e - anchor.sight.e;
    offsetN = anchor.target.n - anchor.sight.n;
  }
  const residual = pits.reduce((sum, pair) => sum + Math.hypot(pair.target.e - (pair.sight.e + offsetE), pair.target.n - (pair.sight.n + offsetN)), 0) / Math.max(1, pits.length);
  const confidence = score(pits.length, pipes.length, residual, pairs);
  const names = [pits[0] ? pits[0].target.label : '', pipes[0] ? pipes[0].target.label : ''].filter(Boolean);
  return {
    offsetE,
    offsetN,
    headingOffset,
    label: names.join(' + '),
    confidence,
    residual,
    note: confidenceNote(confidence, pits.length, pipes.length, residual),
  };
}

function score(pitCount: number, pipeCount: number, residual: number, pairs: Pair[]): 'high' | 'fair' | 'low' {
  const weak = pairs.some((pair) => pair.sight.confidence < 0.35);
  if (residual > 2.5) return 'low';
  if ((pitCount >= 2 || (pitCount >= 1 && pipeCount >= 1)) && residual < 1.6 && !weak) return 'high';
  if (pitCount >= 1 || pipeCount >= 1) return residual < 2 ? 'fair' : 'low';
  return 'low';
}

export function confidenceNote(confidence: 'high' | 'fair' | 'low', pits: number, pipes: number, residual: number): string {
  if (confidence === 'low') return 'Not clear enough to move the lines. Stand on a pit you know if it looks wrong.';
  const how = pits >= 2 ? 'Two pits agree' : pits >= 1 && pipes >= 1 ? 'A pit and a pipe run agree' : pits >= 1 ? 'One pit opening' : 'The pipe direction only';
  const trust = confidence === 'high' ? 'High' : 'Fair';
  const extra = pipes >= 1 && pits === 0 ? ' Heading only.' : '';
  return `${trust}. ${how}, within ${residual.toFixed(1)} m.${extra} Check it on a pit you can see.`;
}

export function proposeAlignment(sights: GroundSight[], pool: AlignCandidate[]): AlignSolution | null {
  const pairs = matchSights(sights, pool);
  if (pairs.length === 0) return null;
  const samples = ransacSamples(pairs);
  let best: AlignSolution | null = null;
  for (const sample of samples) {
    const solved = solveAlignment(sample);
    if (!solved || solved.confidence === 'low') continue;
    const inliers = countInliers(pairs, solved);
    const ranked = { ...solved, residual: inliers.residual };
    if (!best || inliers.count > countInliers(pairs, best).count || ranked.residual < best.residual) best = ranked;
  }
  return best ?? solveAlignment(pairs);
}

function ransacSamples(pairs: Pair[]): Pair[][] {
  const pits = pairs.filter((pair) => pair.target.kind === 'pit');
  const pipes = pairs.filter((pair) => pair.target.kind === 'pipe');
  const samples: Pair[][] = [pairs];
  if (pits.length >= 2) samples.push([pits[0], pits[1], ...pipes.slice(0, 1)]);
  if (pits.length >= 1 && pipes.length >= 1) samples.push([pits[0], pipes[0]]);
  if (pits[0]) samples.push([pits[0]]);
  if (pipes[0]) samples.push([pipes[0]]);
  return samples;
}

function countInliers(pairs: Pair[], solution: AlignSolution): { count: number; residual: number } {
  let count = 0;
  let residual = 0;
  for (const pair of pairs) {
    const movedE = pair.sight.e + solution.offsetE;
    const movedN = pair.sight.n + solution.offsetN;
    const gap = Math.hypot(pair.target.e - movedE, pair.target.n - movedN);
    const bearingGap = pair.sight.bearing != null && pair.target.bearing != null ? Math.abs(wrapSigned(pair.target.bearing - pair.sight.bearing - solution.headingOffset)) : 0;
    if (gap < 1.8 && bearingGap < 18) {
      count += 1;
      residual += gap;
    }
  }
  return { count, residual: count > 0 ? residual / count : solution.residual };
}

export type LockDecision = {
  lock: AlignLock | null;
  streak: number;
  held: string;
};

/** Apply a steady fix. A jump over 3 m or 15° waits until it repeats. */
export function updateLock(previous: AlignLock | null, next: AlignSolution | null, streak: number, now: number): LockDecision {
  if (!next || next.confidence === 'low') {
    return { lock: previous, streak: 0, held: next ? next.note : '' };
  }
  if (!previous) return { lock: { ...next, at: now }, streak: 0, held: '' };
  const jumpM = Math.hypot(next.offsetE - previous.offsetE, next.offsetN - previous.offsetN);
  const jumpDeg = Math.abs(wrapSigned(next.headingOffset - previous.headingOffset));
  if (jumpM > JUMP_METRES || jumpDeg > JUMP_DEGREES) {
    const seen = streak + 1;
    if (seen < SUSTAIN_FRAMES) {
      return { lock: previous, streak: seen, held: `Held. That jump is ${jumpM.toFixed(1)} m and ${jumpDeg.toFixed(0)}°. Waiting to see it again.` };
    }
    return { lock: { ...next, at: now }, streak: 0, held: '' };
  }
  const gain = 0.2;
  return {
    lock: {
      ...next,
      offsetE: previous.offsetE + (next.offsetE - previous.offsetE) * gain,
      offsetN: previous.offsetN + (next.offsetN - previous.offsetN) * gain,
      headingOffset: previous.headingOffset + wrapSigned(next.headingOffset - previous.headingOffset) * gain,
      at: previous.at,
    },
    streak: 0,
    held: '',
  };
}
