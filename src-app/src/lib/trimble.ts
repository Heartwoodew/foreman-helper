import { looksLikeMga, mgaToLocal, toMga } from './mga.ts';

export type GridKind = 'mga' | 'local';

export type ImportedPoint = {
  name: string;
  /** Arcos local metres. */
  e: number;
  n: number;
  z: number | null;
  code: string;
  mgaE: number;
  mgaN: number;
  layer: string;
};

export type ImportedVertex = { e: number; n: number; z: number | null };

export type ImportedLine = {
  layer: string;
  kind: 'line' | 'polyline' | 'arc' | 'pipe' | 'breakline' | 'alignment';
  points: ImportedVertex[];
};

export type ImportedText = { layer: string; e: number; n: number; text: string };

export type ParsedFile = {
  name: string;
  kind: 'csv' | 'txt' | 'dxf' | 'xml' | 'jxl' | 'cal' | 'other';
  note: string;
  points: ImportedPoint[];
  lines: ImportedLine[];
  texts: ImportedText[];
  surfaces: number;
  pipes: number;
};

export type ImportSummary = {
  points: number;
  lines: number;
  pipes: number;
  surfaces: number;
  texts: number;
};

export function summarise(files: ParsedFile[]): ImportSummary {
  return {
    points: files.reduce((sum, file) => sum + file.points.length, 0),
    lines: files.reduce((sum, file) => sum + file.lines.length, 0),
    pipes: files.reduce((sum, file) => sum + file.pipes + file.lines.filter((line) => line.kind === 'pipe').length, 0),
    surfaces: files.reduce((sum, file) => sum + file.surfaces, 0),
    texts: files.reduce((sum, file) => sum + file.texts.length, 0),
  };
}

export function parseTrimbleFile(name: string, text: string): ParsedFile {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'dxf') return parseDxf(name, text);
  if (ext === 'xml') return parseLandXml(name, text);
  if (ext === 'jxl') return parseJxl(name, text);
  if (ext === 'cal') return parseCal(name, text);
  if (ext === 'csv' || ext === 'txt' || ext === 'asc') return parsePointList(name, text, ext === 'txt' ? 'txt' : 'csv');
  if (text.includes('SECTION') && text.includes('ENTITIES')) return parseDxf(name, text);
  if (text.includes('<LandXML') || text.includes('<Surface')) return parseLandXml(name, text);
  if (text.includes('<Point') && (text.includes('<Grid') || text.includes('<North'))) return parseJxl(name, text);
  return parsePointList(name, text, 'txt');
}

function empty(name: string, kind: ParsedFile['kind'], note: string): ParsedFile {
  return { name, kind, note, points: [], lines: [], texts: [], surfaces: 0, pipes: 0 };
}

function asPoint(name: string, e: number, n: number, z: number | null, code: string, layer: string): ImportedPoint | null {
  if (!Number.isFinite(e) || !Number.isFinite(n)) return null;
  const local = looksLikeMga(e, n) ? mgaToLocal(e, n) : { e, n };
  const mga = toMga(local.e, local.n);
  return { name: name || 'P', e: local.e, n: local.n, z, code, mgaE: mga.e, mgaN: mga.n, layer };
}

function asVertex(e: number, n: number, z: number | null): ImportedVertex | null {
  const point = asPoint('', e, n, z, '', '');
  if (!point) return null;
  return { e: point.e, n: point.n, z: point.z };
}

export function parsePointList(name: string, text: string, kind: 'csv' | 'txt'): ParsedFile {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  const file = empty(name, kind, '');
  if (lines.length === 0) {
    file.note = 'Empty point file.';
    return file;
  }
  const split = (line: string) => (line.includes(',') || line.includes('\t') || line.includes(';') ? line.split(/[,;\t]/).map((cell) => cell.trim()) : line.split(/\s+/));
  const headerCells = split(lines[0]).map((cell) => cell.toLowerCase());
  const header = readHeader(headerCells);
  const body = header ? lines.slice(1) : lines;
  let order: 'ne' | 'en' = header?.order ?? 'ne';
  let grid: GridKind | null = null;
  if (!header) {
    const sample = body.map(split).find((cells) => numericPair(cells));
    if (sample) {
      const guessed = guessOrder(sample);
      order = guessed.order;
      grid = guessed.grid;
    }
  }
  for (const line of body) {
    const cells = split(line);
    const point = header ? pointFromHeader(cells, header) : pointFromOrder(cells, order);
    if (!point) continue;
    if (grid == null) grid = looksLikeMga(point.rawE, point.rawN) ? 'mga' : 'local';
    const made = asPoint(point.name, point.rawE, point.rawN, point.z, point.code, '');
    if (made) file.points.push(made);
  }
  const where = grid === 'mga' ? 'MGA2020 zone 56' : 'Arcos local';
  const sequence = order === 'ne' ? 'P,N,E,Z,Code' : 'P,E,N,Z,Code';
  file.note = `${file.points.length} points · ${sequence} · ${where}.`;
  return file;
}

type HeaderMap = { point: number; e: number; n: number; z: number; code: number; order: 'ne' | 'en' };

function readHeader(cells: string[]): HeaderMap | null {
  const index = (names: string[]) => cells.findIndex((cell) => names.includes(cell.replace(/[_\s]/g, '')));
  const e = index(['e', 'east', 'easting', 'x']);
  const n = index(['n', 'north', 'northing', 'y']);
  if (e < 0 || n < 0) return null;
  const point = index(['p', 'point', 'pt', 'name', 'id', 'number']);
  const z = index(['z', 'rl', 'elev', 'elevation', 'height', 'level']);
  const code = index(['code', 'desc', 'description', 'feature']);
  return { point, e, n, z, code, order: n < e ? 'ne' : 'en' };
}

function numericPair(cells: string[]): boolean {
  const nums = cells.map(Number).filter((value) => Number.isFinite(value));
  return nums.length >= 2;
}

function guessOrder(cells: string[]): { order: 'ne' | 'en'; grid: GridKind | null } {
  const nums = cells.map((cell) => Number(cell)).filter((value) => Number.isFinite(value));
  const pair = nums.slice(0, 2);
  if (pair.length < 2) return { order: 'ne', grid: null };
  const [first, second] = pair;
  const mgaFirst = first > 6_000_000 || (first > 100_000 && first < 900_000 && second > 6_000_000);
  const mgaSecond = second > 6_000_000;
  if (mgaFirst && !mgaSecond) return { order: 'ne', grid: 'mga' };
  if (mgaSecond && !mgaFirst) return { order: 'en', grid: 'mga' };
  if (first > 20_000 && second < 20_000) return { order: 'ne', grid: 'local' };
  if (second > 20_000 && first < 20_000) return { order: 'en', grid: 'local' };
  return { order: first >= second ? 'ne' : 'en', grid: null };
}

function pointFromHeader(cells: string[], header: HeaderMap): { name: string; rawE: number; rawN: number; z: number | null; code: string } | null {
  const rawE = Number(cells[header.e]);
  const rawN = Number(cells[header.n]);
  if (!Number.isFinite(rawE) || !Number.isFinite(rawN)) return null;
  const z = header.z >= 0 ? Number(cells[header.z]) : Number.NaN;
  return {
    name: header.point >= 0 ? cells[header.point] || '' : cells[0] || '',
    rawE,
    rawN,
    z: Number.isFinite(z) ? z : null,
    code: header.code >= 0 ? cells[header.code] || '' : '',
  };
}

function pointFromOrder(cells: string[], order: 'ne' | 'en'): { name: string; rawE: number; rawN: number; z: number | null; code: string } | null {
  const name = cells[0] && !Number.isFinite(Number(cells[0])) ? cells[0] : cells[0] || '';
  const start = cells[0] && !Number.isFinite(Number(cells[0])) ? 1 : Number.isFinite(Number(cells[0])) ? 1 : 0;
  const a = Number(cells[start]);
  const b = Number(cells[start + 1]);
  const z = Number(cells[start + 2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const rawN = order === 'ne' ? a : b;
  const rawE = order === 'ne' ? b : a;
  const code = cells[start + 3] && !Number.isFinite(Number(cells[start + 3])) ? cells.slice(start + 3).join(' ') : cells[start + 3] || '';
  return { name, rawE, rawN, z: Number.isFinite(z) ? z : null, code };
}

export function parseDxf(name: string, text: string): ParsedFile {
  const file = empty(name, 'dxf', '');
  const pairs = dxfPairs(text);
  let inEntities = false;
  let entity = '';
  let layer = '0';
  const num = new Map<number, number>();
  const str = new Map<number, string>();
  const vertices: ImportedVertex[] = [];

  function flush() {
    if (!entity) return;
    const point = (x: number, y: number, z: number) => asVertex(num.get(x) ?? Number.NaN, num.get(y) ?? Number.NaN, num.has(z) ? (num.get(z) as number) : null);
    if (entity === 'POINT') {
      const vertex = point(10, 20, 30);
      if (vertex) {
        const made = asPoint(str.get(1) || layer, vertex.e, vertex.n, vertex.z, layer, layer);
        if (made) file.points.push(made);
      }
    } else if (entity === 'LINE') {
      const a = point(10, 20, 30);
      const b = point(11, 21, 31);
      if (a && b) file.lines.push({ layer, kind: 'line', points: [a, b] });
    } else if (entity === 'LWPOLYLINE' || entity === 'POLYLINE') {
      if (vertices.length > 1) file.lines.push({ layer, kind: 'polyline', points: vertices.splice(0) });
    } else if (entity === 'ARC') {
      const centre = point(10, 20, 30);
      const radius = num.get(40);
      const start = num.get(50);
      const end = num.get(51);
      if (centre && radius != null && start != null && end != null) {
        file.lines.push({ layer, kind: 'arc', points: arcPoints(centre, radius, start, end) });
      }
    } else if (entity === 'TEXT' || entity === 'MTEXT') {
      const vertex = point(10, 20, 30);
      const label = (str.get(1) || '').replace(/\\P/g, ' ');
      if (vertex && label) file.texts.push({ layer, e: vertex.e, n: vertex.n, text: label });
    }
    entity = '';
    num.clear();
    str.clear();
  }

  for (let index = 0; index < pairs.length; index += 1) {
    const [codeRaw, value] = pairs[index];
    const code = Number(codeRaw);
    if (code === 0 && value === 'SECTION') {
      const next = pairs[index + 1];
      inEntities = next?.[0] === '2' && next[1] === 'ENTITIES';
      continue;
    }
    if (code === 0 && value === 'ENDSEC') {
      if (inEntities) flush();
      inEntities = false;
    }
    if (!inEntities) continue;
    if (code === 0) {
      if (entity === 'POLYLINE' && value === 'VERTEX') {
        const vertex = asVertex(num.get(10) ?? Number.NaN, num.get(20) ?? Number.NaN, num.has(30) ? (num.get(30) as number) : null);
        if (vertex) vertices.push(vertex);
        num.clear();
        continue;
      }
      if (value === 'SEQEND') {
        flush();
        continue;
      }
      flush();
      entity = value;
      layer = '0';
      continue;
    }
    if (code === 8) layer = value || '0';
    if (code === 10 || code === 11 || code === 20 || code === 21 || code === 30 || code === 31 || code === 40 || code === 50 || code === 51) {
      if ((entity === 'LWPOLYLINE' || entity === 'POLYLINE') && code === 10) {
        const y = pairs.slice(index + 1).find((pair) => Number(pair[0]) === 20);
        const z = pairs.slice(index + 1).find((pair) => Number(pair[0]) === 30);
        const vertex = asVertex(Number(value), y ? Number(y[1]) : Number.NaN, z ? Number(z[1]) : null);
        if (vertex) vertices.push(vertex);
      }
      num.set(code, Number(value));
    }
    if (code === 1) str.set(1, value);
  }
  flush();
  const layers = new Set([...file.lines.map((line) => line.layer), ...file.points.map((point) => point.layer)]);
  file.note = `${file.points.length} points, ${file.lines.length} lines, ${file.texts.length} text, ${layers.size} layers.`;
  return file;
}

function dxfPairs(text: string): [string, string][] {
  const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const pairs: [string, string][] = [];
  for (let index = 0; index + 1 < rows.length; index += 2) pairs.push([rows[index].trim(), rows[index + 1].trim()]);
  return pairs;
}

function arcPoints(centre: ImportedVertex, radius: number, startDeg: number, endDeg: number): ImportedVertex[] {
  let sweep = endDeg - startDeg;
  if (sweep <= 0) sweep += 360;
  const steps = Math.max(8, Math.round(sweep / 15));
  const points: ImportedVertex[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const angle = ((startDeg + (sweep * step) / steps) * Math.PI) / 180;
    const vertex = asVertex(centre.e + radius * Math.cos(angle), centre.n + radius * Math.sin(angle), centre.z);
    if (vertex) points.push(vertex);
  }
  return points;
}

export function parseLandXml(name: string, text: string): ParsedFile {
  const file = empty(name, 'xml', '');
  file.surfaces = (text.match(/<Surface\b/gi) ?? []).length;
  const pipeTags = text.match(/<Pipe\b/gi) ?? [];
  file.pipes = pipeTags.length;
  for (const block of innerBlocks(text, 'P')) {
    const nums = block.inner.trim().split(/[\s,]+/).map(Number).filter((value) => Number.isFinite(value));
    if (nums.length < 2) continue;
    const made = horizontalPoint(block.attrs, nums);
    if (made) file.points.push(made);
  }
  for (const tag of ['Start', 'End', 'Center']) {
    for (const block of innerBlocks(text, tag)) {
      const nums = block.inner.trim().split(/[\s,]+/).map(Number).filter((value) => Number.isFinite(value));
      if (nums.length < 2) continue;
      const made = horizontalPoint('', nums);
      if (made) file.points.push(made);
    }
  }
  const lines = pairLines(text, 'Line');
  file.lines.push(...lines);
  for (const block of attrBlocks(text, 'Pipe')) {
    const nameAttr = attr(block, 'name') || 'Pipe';
    const start = namedPoint(text, attr(block, 'refStart') || '');
    const end = namedPoint(text, attr(block, 'refEnd') || '');
    if (start && end) file.lines.push({ layer: nameAttr, kind: 'pipe', points: [start, end] });
  }
  for (const block of innerBlocks(text, 'Breakline')) {
    const nums = [...block.inner.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0]));
    const vertices: ImportedVertex[] = [];
    for (let index = 0; index + 1 < nums.length; index += 3) {
      const vertex = asVertex(nums[index + 1], nums[index], nums[index + 2]);
      if (vertex) vertices.push(vertex);
    }
    if (vertices.length > 1) file.lines.push({ layer: 'breakline', kind: 'breakline', points: vertices });
  }
  for (const block of attrBlocks(text, 'Alignment')) {
    file.lines.push({ layer: attr(block, 'name') || 'Alignment', kind: 'alignment', points: [] });
  }
  file.note = `${file.points.length} points, ${file.lines.length} lines, ${file.pipes} pipes, ${file.surfaces} surfaces.`;
  return file;
}

function horizontalPoint(id: string, nums: number[]): ImportedPoint | null {
  const [a, b, c] = nums;
  const order = guessOrder([String(a), String(b)]).order;
  const rawN = order === 'ne' ? a : b;
  const rawE = order === 'ne' ? b : a;
  return asPoint(id || '', rawE, rawN, Number.isFinite(c) ? c : null, '', 'surface');
}

function pairLines(text: string, tag: string): ImportedLine[] {
  const lines: ImportedLine[] = [];
  for (const block of innerBlocks(text, tag)) {
    const starts = innerBlocks(block.inner, 'Start');
    const ends = innerBlocks(block.inner, 'End');
    if (!starts[0] || !ends[0]) continue;
    const a = horizontalPoint('', starts[0].inner.split(/[\s,]+/).map(Number));
    const b = horizontalPoint('', ends[0].inner.split(/[\s,]+/).map(Number));
    if (a && b) lines.push({ layer: attr(block.attrs, 'name') || 'Line', kind: 'line', points: [{ e: a.e, n: a.n, z: a.z }, { e: b.e, n: b.n, z: b.z }] });
  }
  return lines;
}

function namedPoint(text: string, id: string): ImportedVertex | null {
  if (!id) return null;
  const match = new RegExp(`<(?:CgPoint|P)\\b[^>]*id=["']${id}["'][^>]*>([^<]+)<`, 'i').exec(text);
  if (!match) return null;
  const made = horizontalPoint(id, match[1].split(/[\s,]+/).map(Number));
  return made ? { e: made.e, n: made.n, z: made.z } : null;
}

export function parseJxl(name: string, text: string): ParsedFile {
  const file = empty(name, 'jxl', '');
  const chunks = text.split(/<Point\b/i).slice(1);
  for (const chunk of chunks) {
    const block = chunk.split(/<\/Point>/i)[0] ?? chunk;
    const pointName = firstTag(block, 'Name') || attr(block, 'Name') || attr(block, 'ID') || '';
    const code = firstTag(block, 'Code') || attr(block, 'Code') || '';
    const north = Number(firstTag(block, 'North') || firstTag(block, 'Northing') || '');
    const east = Number(firstTag(block, 'East') || firstTag(block, 'Easting') || '');
    const elev = Number(firstTag(block, 'Elevation') || firstTag(block, 'Height') || '');
    const made = asPoint(pointName, east, north, Number.isFinite(elev) ? elev : null, code, 'jxl');
    if (made) file.points.push(made);
  }
  file.note = file.points.length ? `${file.points.length} Trimble job points.` : 'Trimble job file had no grid points in text form.';
  return file;
}

export function parseCal(name: string, text: string): ParsedFile {
  const file = empty(name, 'cal', '');
  const printable = [...text].filter((char) => char === '\n' || char === '\r' || (char >= ' ' && char <= '~')).length / Math.max(text.length, 1);
  if (printable < 0.85) {
    file.note = 'Trimble calibration file recognised. It is binary, so the point pairs stay in the file for Siteworks.';
    return file;
  }
  for (const line of text.split(/\r?\n/)) {
    const nums = line.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    if (nums.length < 4) continue;
    const made = asPoint('', nums[1], nums[0], nums[2] ?? null, 'CAL', 'calibration');
    if (made) file.points.push(made);
  }
  file.note = file.points.length
    ? `${file.points.length} calibration pairs read as text.`
    : 'Trimble calibration file recognised. No text coordinate pairs were found.';
  return file;
}

function innerBlocks(xml: string, tag: string): { attrs: string; inner: string }[] {
  const found: { attrs: string; inner: string }[] = [];
  const pattern = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, 'gi');
  for (const match of xml.matchAll(pattern)) found.push({ attrs: match[1] ?? '', inner: match[2] ?? '' });
  return found;
}

function attrBlocks(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'gi'))].map((match) => match[1] ?? '');
}

function attr(source: string, key: string): string {
  const match = new RegExp(`${key}\\s*=\\s*["']([^"']*)["']`, 'i').exec(source);
  return match?.[1] ?? '';
}

function firstTag(block: string, tag: string): string {
  const match = new RegExp(`<${tag}\\b[^>]*>([^<]*)<`, 'i').exec(block);
  return match?.[1]?.trim() ?? '';
}
