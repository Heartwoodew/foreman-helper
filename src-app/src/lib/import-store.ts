import { chunkString, joinChunks } from './chunks.ts';
import { deleteImportChunks, loadImportChunks, saveImportChunks } from './cloud.ts';
import { parseTrimbleFile, summarise, type ImportSummary, type ImportedLine, type ImportedPoint, type ImportedText, type ParsedFile } from './trimble.ts';

export type SiteDataset = {
  id: string;
  name: string;
  projectId: string;
  importedAt: string;
  summary: ImportSummary;
  files: { name: string; kind: string; note: string }[];
  points: ImportedPoint[];
  lines: ImportedLine[];
  texts: ImportedText[];
  visible: boolean;
};

const KEY = 'ffh-imports-v1';

export function requestTrimbleImport(): void {
  try {
    sessionStorage.setItem('ffh-open-import', '1');
  } catch {
    // The map button still opens the importer when the map is already open.
  }
  if (window.location.hash.startsWith('#/project')) window.dispatchEvent(new Event('ffh-import'));
  else window.location.hash = '#/project';
}

export function buildDataset(name: string, projectId: string, files: { name: string; text: string }[]): SiteDataset {
  const parsed = files.map((file) => parseTrimbleFile(file.name, file.text));
  return datasetFromParsed(name, projectId, parsed);
}

export function datasetFromParsed(name: string, projectId: string, parsed: ParsedFile[]): SiteDataset {
  return {
    id: 'preview',
    name: name.trim() || 'Trimble import',
    projectId,
    importedAt: new Date().toISOString(),
    summary: summarise(parsed),
    files: parsed.map((file) => ({ name: file.name, kind: file.kind, note: file.note })),
    points: parsed.flatMap((file) => file.points),
    lines: parsed.flatMap((file) => file.lines),
    texts: parsed.flatMap((file) => file.texts),
    visible: true,
  };
}

export function loadLocalImports(): SiteDataset[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter(isDataset) : [];
  } catch {
    return [];
  }
}

export function saveLocalImports(datasets: SiteDataset[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(datasets));
  } catch {
    return;
  }
}

function isDataset(value: unknown): value is SiteDataset {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<SiteDataset>;
  return typeof row.id === 'string' && typeof row.name === 'string' && Array.isArray(row.points) && Array.isArray(row.lines);
}

export async function publishImport(uid: string | null, dataset: SiteDataset): Promise<'account' | 'device'> {
  const current = loadLocalImports().filter((item) => item.id !== dataset.id);
  saveLocalImports([dataset, ...current]);
  if (!uid) return 'device';
  try {
    const chunks = chunkString(JSON.stringify(dataset));
    await saveImportChunks(uid, dataset.id, { name: dataset.name, projectId: dataset.projectId, summary: dataset.summary }, chunks);
    return 'account';
  } catch {
    return 'device';
  }
}

export async function pullSharedImports(uid: string): Promise<SiteDataset[]> {
  const remote = await loadImportChunks(uid);
  const datasets: SiteDataset[] = [];
  for (const item of remote) {
    try {
      const parsed = JSON.parse(joinChunks(item.chunks)) as unknown;
      if (isDataset(parsed)) datasets.push(parsed);
    } catch {
      continue;
    }
  }
  if (datasets.length === 0) return loadLocalImports();
  const local = loadLocalImports();
  const byId = new Map<string, SiteDataset>();
  for (const item of datasets) byId.set(item.id, item);
  for (const item of local) if (!byId.has(item.id)) byId.set(item.id, item);
  const merged = [...byId.values()];
  saveLocalImports(merged);
  return merged;
}

export async function dropImport(uid: string | null, id: string): Promise<void> {
  saveLocalImports(loadLocalImports().filter((item) => item.id !== id));
  if (!uid) return;
  try {
    await deleteImportChunks(uid, id);
  } catch {
    return;
  }
}
