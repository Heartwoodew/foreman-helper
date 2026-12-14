import { distanceMetres, type PipeRow, type StructureRow, type SurveyBook, type SurveyLine } from './survey.ts';

export const UNKNOWN = 'Unknown';

const NETWORK: Record<SurveyLine['group'], string> = {
  stormwater: 'Stormwater',
  sewer: 'Sewer',
  water: 'Water main',
  esc: 'ESC',
  catchment: 'Catchments',
};

export type LineNode = {
  id: string;
  type: string;
  size: string;
  chainage: number | null;
  invert: number | null;
  invertOut: number | null;
  surface: number | null;
  existingSurface: number | null;
  designSurface: number | null;
  /** Cover to the design surface, only when both were read. */
  depth: number | null;
  e: number | null;
  n: number | null;
  source: string;
};

export type LineSegment = {
  id: string;
  from: string;
  to: string;
  diameter: number | null;
  material: string;
  grade: number | null;
  /** Length printed on the sheet. Coordinate distance is not substituted. */
  sheetLength: number | null;
  source: string;
};

export type LineConnection = {
  pit: string;
  otherLine: string;
  otherPit: string;
};

export type LineDetail = {
  id: string;
  name: string;
  network: string;
  sources: string[];
  nodes: LineNode[];
  segments: LineSegment[];
  connections: LineConnection[];
};

function depthOf(surface: number | null, invert: number | null): number | null {
  if (surface == null || invert == null) return null;
  return surface - invert;
}

/** Walk the pipe chain so pits are in upstream-to-downstream order. */
export function orderLineNodes(nodes: StructureRow[], segments: PipeRow[]): StructureRow[] {
  const incoming = new Map<string, number>();
  const next = new Map<string, string>();
  for (const segment of segments) {
    incoming.set(segment.to, (incoming.get(segment.to) ?? 0) + 1);
    if (!next.has(segment.from)) next.set(segment.from, segment.to);
  }
  const starts = nodes
    .filter((node) => !incoming.get(node.id))
    .slice()
    .sort((a, b) => (a.chainage ?? Number.POSITIVE_INFINITY) - (b.chainage ?? Number.POSITIVE_INFINITY) || a.id.localeCompare(b.id));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const ordered: StructureRow[] = [];
  const seen = new Set<string>();
  function walk(id: string) {
    let current = id;
    while (current && !seen.has(current)) {
      seen.add(current);
      const row = byId.get(current);
      if (row) ordered.push(row);
      current = next.get(current) ?? '';
    }
  }
  for (const start of starts) walk(start.id);
  for (const node of nodes) {
    if (!seen.has(node.id)) ordered.push(node);
  }
  return ordered;
}

export function describeLine(survey: SurveyBook, lineId: string): LineDetail | null {
  const line = survey.lines.find((item) => item.id === lineId);
  if (!line) return null;
  const rawNodes = survey.structures.filter((row) => row.line === lineId);
  const rawSegments = survey.pipes.filter((pipe) => pipe.line === lineId);
  const ordered = orderLineNodes(rawNodes, rawSegments);
  const nodes: LineNode[] = ordered.map((row) => ({
    id: row.id,
    type: row.type.trim(),
    size: row.size.trim(),
    chainage: row.chainage,
    invert: row.invert,
    invertOut: row.invertOut ?? null,
    surface: row.surface,
    existingSurface: row.existingSurface ?? null,
    designSurface: row.designSurface ?? null,
    depth: depthOf(row.designSurface ?? row.surface, row.invert),
    e: row.e,
    n: row.n,
    source: row.source.trim(),
  }));
  const segments: LineSegment[] = rawSegments.map((pipe) => ({
    id: pipe.id,
    from: pipe.from,
    to: pipe.to,
    diameter: pipe.diameter,
    material: pipe.material.trim(),
    grade: pipe.grade,
    sheetLength: pipe.length != null && pipe.length > 0 ? pipe.length : null,
    source: pipe.source.trim(),
  }));
  const onLine = new Set(nodes.map((node) => node.id));
  const connections: LineConnection[] = [];
  for (const pipe of survey.pipes) {
    if (pipe.line === lineId) continue;
    const pit = onLine.has(pipe.from) ? pipe.from : onLine.has(pipe.to) ? pipe.to : '';
    if (!pit) continue;
    connections.push({ pit, otherLine: pipe.line, otherPit: pit === pipe.from ? pipe.to : pipe.from });
  }
  const sources = [...new Set([...nodes.map((node) => node.source), ...segments.map((segment) => segment.source)].filter(Boolean))];
  return {
    id: line.id,
    name: line.name,
    network: NETWORK[line.group],
    sources,
    nodes,
    segments,
    connections,
  };
}

/** Cumulative distance from setout coordinates. Missing coordinates stay null. */
export function profileStations(nodes: LineNode[]): { id: string; distance: number | null; invert: number | null; surface: number | null }[] {
  const stations: { id: string; distance: number | null; invert: number | null; surface: number | null }[] = [];
  let distance = 0;
  let haveDistance = false;
  let previous: LineNode | null = null;
  for (const node of nodes) {
    if (previous?.e != null && previous.n != null && node.e != null && node.n != null) {
      distance += distanceMetres({ e: previous.e, n: previous.n }, { e: node.e, n: node.n });
      haveDistance = true;
      stations.push({ id: node.id, distance, invert: node.invert, surface: node.surface });
    } else if (!previous) {
      stations.push({ id: node.id, distance: node.e != null && node.n != null ? 0 : null, invert: node.invert, surface: node.surface });
      if (node.e != null && node.n != null) haveDistance = true;
    } else {
      stations.push({ id: node.id, distance: null, invert: node.invert, surface: node.surface });
    }
    previous = node;
  }
  if (!haveDistance) return stations.map((station) => ({ ...station, distance: null }));
  return stations;
}
