export type PickPoint = { e: number; n: number };

export type WorkPick =
  | { kind: 'pit'; id: string; distance: number }
  | { kind: 'pipe'; id: string; distance: number; from: string; to: string };

/** Screen-pixel slop turned into metres. Pipes get a fatter strip than pits. */
export function hitMetres(pixels: number, metresPerPx: number): number {
  return Math.max(pixels, 8) * Math.max(metresPerPx, 0.02);
}

export function segmentDistance(point: PickPoint, a: PickPoint, b: PickPoint): number {
  const dx = b.e - a.e;
  const dy = b.n - a.n;
  const len = dx * dx + dy * dy;
  if (len === 0) return Math.hypot(point.e - a.e, point.n - a.n);
  const t = Math.min(1, Math.max(0, ((point.e - a.e) * dx + (point.n - a.n) * dy) / len));
  return Math.hypot(point.e - (a.e + t * dx), point.n - (a.n + t * dy));
}

export function nearestWorkTarget(
  point: PickPoint,
  pits: { id: string; e: number; n: number }[],
  pipes: { id: string; from: string; to: string; a: PickPoint; b: PickPoint }[],
  pitSlop: number,
  pipeSlop: number,
): WorkPick | null {
  let bestPit: WorkPick | null = null;
  for (const pit of pits) {
    const distance = Math.hypot(pit.e - point.e, pit.n - point.n);
    if (distance <= pitSlop && (!bestPit || distance < bestPit.distance)) bestPit = { kind: 'pit', id: pit.id, distance };
  }
  let bestPipe: WorkPick | null = null;
  for (const pipe of pipes) {
    const distance = segmentDistance(point, pipe.a, pipe.b);
    if (distance <= pipeSlop && (!bestPipe || distance < bestPipe.distance)) {
      bestPipe = { kind: 'pipe', id: pipe.id, distance, from: pipe.from, to: pipe.to };
    }
  }
  if (bestPit && bestPipe) return bestPit.distance <= bestPipe.distance ? bestPit : bestPipe;
  return bestPit ?? bestPipe;
}

export function pitWorkLabel(id: string): string {
  return `Pit ${id}`;
}

export function pipeWorkLabel(from: string, to: string): string {
  return `Pipe ${from} → ${to}`;
}
