import { FRAME_LOCAL } from './planframe.ts';
import { PLAN_SHEETS, MAP_SHEETS } from './mapprefs.ts';
import { diaryTag, placeForPhoto } from './photolocate.ts';
import { wgsToLocal } from './mga.ts';
import { locatedStructures } from './corrections.ts';
import { surveyBook, type PipeRow, type StructureRow } from './survey.ts';
import type { PhotoMeta } from './state.ts';

const FRAME = `local grid E ${FRAME_LOCAL.minE}–${FRAME_LOCAL.maxE}, N ${FRAME_LOCAL.minN}–${FRAME_LOCAL.maxN}`;

export type PlacedLayer = {
  id: string;
  label: string;
  placed: boolean;
  anchor: string;
  rotationDeg: number;
  scale: number;
  note: string;
};

export type PlacedPipe = {
  id: string;
  line: string;
  from: string;
  to: string;
  diameter: number | null;
  material: string;
  grade: number | null;
  length: number | null;
  source: string;
  fromE: number;
  fromN: number;
  toE: number;
  toN: number;
  gridMetres: number;
};

export type MissingPipe = { id: string; line: string; reason: string };

export type PhotoMapPin = { id: string; e: number; n: number; photoId: string; tag: string };

/** Every plan sheet and backdrop, and whether it sits on the Trimble local grid. */
export function teviotLayers(): PlacedLayer[] {
  const shared = {
    anchor: FRAME,
    rotationDeg: 0,
    scale: 1,
  };
  const layers: PlacedLayer[] = [
    {
      id: 'site-topdown',
      label: 'Site top-down',
      placed: true,
      ...shared,
      note: 'North-up render on the shared frame. Grid rotation is 0.',
    },
    {
      id: 'site-cutfill',
      label: 'Cut and fill',
      placed: true,
      ...shared,
      note: 'Same frame as the top-down render.',
    },
    {
      id: 'earthworks-bands',
      label: 'Earthworks bands',
      placed: true,
      ...shared,
      note: 'Rectified onto the shared frame.',
    },
    {
      id: 'satellite',
      label: 'Aerial photo',
      placed: true,
      anchor: 'Trimble site calibration. WGS84 goes through that grid, not a plain MGA offset.',
      rotationDeg: 0,
      scale: 1,
      note: 'Esri imagery is WGS84. The Trimble fix converts through the same grid.',
    },
    {
      id: 'site-boundary',
      label: 'Lot 9006 boundary',
      placed: true,
      anchor: 'DCDB lot 9006 on SP351253, local metres',
      rotationDeg: 0,
      scale: 1,
      note: 'Cadastral ring. Not fitted from the old photo corners.',
    },
  ];
  for (const sheet of PLAN_SHEETS) {
    const onMap = MAP_SHEETS.some((item) => item.id === sheet.id);
    if (sheet.rectified && onMap) {
      layers.push({
        id: sheet.id,
        label: sheet.label,
        placed: true,
        ...shared,
        note: sheet.badge ? `Rectified onto the shared frame. Sheet tolerance ${sheet.badge}.` : 'Rectified onto the shared frame.',
      });
    } else {
      layers.push({
        id: sheet.id,
        label: sheet.label,
        placed: false,
        anchor: '',
        rotationDeg: 0,
        scale: 1,
        note: 'No rectified image and no control points, so it is not drawn against the rover.',
      });
    }
  }
  return layers;
}

export function registeredSheetIds(): string[] {
  return teviotLayers().filter((layer) => layer.placed && layer.anchor === FRAME).map((layer) => layer.id);
}

/**
 * Pipe runs whose two ends already have coordinates. Nothing is invented:
 * a blank easting or northing stays off the map.
 */
export function orientPipes(structures: StructureRow[], pipes: PipeRow[]): { placed: PlacedPipe[]; missing: MissingPipe[] } {
  const byId = new Map(structures.map((row) => [row.id, row]));
  const placed: PlacedPipe[] = [];
  const missing: MissingPipe[] = [];
  for (const pipe of pipes) {
    const from = byId.get(pipe.from);
    const to = byId.get(pipe.to);
    if (!from || !to) {
      missing.push({ id: pipe.id, line: pipe.line, reason: 'An end pit is not in the book.' });
      continue;
    }
    if (from.e == null || from.n == null || to.e == null || to.n == null) {
      const blank = [from, to].filter((row) => row.e == null || row.n == null).map((row) => row.id);
      missing.push({ id: pipe.id, line: pipe.line, reason: `No coordinates for ${blank.join(' and ')}.` });
      continue;
    }
    placed.push({
      id: pipe.id,
      line: pipe.line,
      from: pipe.from,
      to: pipe.to,
      diameter: pipe.diameter,
      material: pipe.material,
      grade: pipe.grade,
      length: pipe.length,
      source: pipe.source,
      fromE: from.e,
      fromN: from.n,
      toE: to.e,
      toN: to.n,
      gridMetres: Math.hypot(to.e - from.e, to.n - from.n),
    });
  }
  return { placed, missing };
}

/** Greenbank book with field corrections applied. The stormwater JSON is not rewritten. */
export function orientedTeviot(): { layers: PlacedLayer[]; placed: PlacedPipe[]; missing: MissingPipe[] } {
  const book = surveyBook();
  const structures = locatedStructures(book.structures);
  const pipes = orientPipes(structures, book.pipes);
  return { layers: teviotLayers(), ...pipes };
}

export function pinsForPhotos(
  photos: { id: string; meta: PhotoMeta | undefined }[],
  structures: StructureRow[],
  pipes: PipeRow[],
): PhotoMapPin[] {
  const pins: PhotoMapPin[] = [];
  for (const photo of photos) {
    const meta = photo.meta;
    if (!meta || meta.geoSource === 'none') continue;
    const local = photoLocal(meta);
    if (!local) continue;
    const { match } = placeForPhoto({ ...meta, fix: meta.fix ?? { localE: local.e, localN: local.n, choice: 'auto' } }, structures, pipes);
    pins.push({
      id: photo.id,
      photoId: photo.id,
      e: local.e,
      n: local.n,
      tag: match ? diaryTag(match) : '',
    });
  }
  return pins;
}

function photoLocal(meta: PhotoMeta): { e: number; n: number } | null {
  if (meta.fix && Number.isFinite(meta.fix.localE) && Number.isFinite(meta.fix.localN)) {
    return { e: meta.fix.localE, n: meta.fix.localN };
  }
  if (meta.latitude == null || meta.longitude == null) return null;
  if (!Number.isFinite(meta.latitude) || !Number.isFinite(meta.longitude)) return null;
  return wgsToLocal(meta.latitude, meta.longitude);
}
