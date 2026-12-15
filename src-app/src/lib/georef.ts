import { FRAME_LOCAL } from './planframe.ts';
import { PLAN_SHEETS, MAP_SHEETS } from './mapprefs.ts';
import { diaryTag, placeForPhoto } from './photolocate.ts';
import { wgsToLocal } from './mga.ts';
import { LOT_9006_LOCAL_RING } from './cadastre.ts';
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

/** A GPS pin this far outside lot 9006 is flagged. It is not dragged onto the pipes. */
export const OFFSITE_M = 25;

export type MapPhotoPin = PhotoMapPin & { offsite: boolean; gps: boolean };

export function pinsForPhotos(
  photos: { id: string; meta: PhotoMeta | undefined }[],
  structures: StructureRow[],
  pipes: PipeRow[],
): MapPhotoPin[] {
  const pins: MapPhotoPin[] = [];
  for (const photo of photos) {
    const placed = placePhotoPin(photo.meta, structures, pipes);
    if (!placed) continue;
    pins.push({ id: photo.id, photoId: photo.id, ...placed });
  }
  return pins;
}

/**
 * GPS photos stay on their lat/lon through the site calibration. They are not moved by a plan fit.
 * A pin with no lat/lon that is tagged to a pit or trench sits on that fitted feature.
 * A point more than 25 m outside the lot is flagged and left where the GPS put it.
 */
export function placePhotoPin(
  meta: PhotoMeta | undefined,
  structures: StructureRow[],
  pipes: PipeRow[],
): { e: number; n: number; tag: string; offsite: boolean; gps: boolean } | null {
  if (!meta || meta.geoSource === 'none') return null;
  const gps = gpsLocal(meta);
  const stored = storedLocal(meta);
  const point = gps ?? stored;
  if (!point) return null;
  const fix = gps
    ? { localE: gps.e, localN: gps.n, choice: meta.fix?.choice ?? 'auto', accuracy: meta.fix?.accuracy, heading: meta.fix?.heading, confirmed: meta.fix?.confirmed }
    : (meta.fix ?? { localE: point.e, localN: point.n, choice: 'auto' as const });
  const { match } = placeForPhoto({ ...meta, fix }, structures, pipes);
  if (gps) {
    const near = match != null && match.distance <= 20;
    return { e: gps.e, n: gps.n, tag: near && match ? diaryTag(match) : '', offsite: outsideLot(gps.e, gps.n), gps: true };
  }
  if (match?.kind === 'pit' && match.pitId) {
    const row = structures.find((item) => item.id === match.pitId);
    if (row?.e != null && row.n != null) return { e: row.e, n: row.n, tag: diaryTag(match), offsite: false, gps: false };
  }
  if (match?.kind === 'line' && match.fromId && match.toId) {
    const from = structures.find((item) => item.id === match.fromId);
    const to = structures.find((item) => item.id === match.toId);
    if (from?.e != null && from.n != null && to?.e != null && to.n != null) {
      return { e: (from.e + to.e) / 2, n: (from.n + to.n) / 2, tag: diaryTag(match), offsite: false, gps: false };
    }
  }
  return { ...point, tag: '', offsite: outsideLot(point.e, point.n), gps: false };
}

function gpsLocal(meta: PhotoMeta): { e: number; n: number } | null {
  if (meta.latitude == null || meta.longitude == null) return null;
  if (!Number.isFinite(meta.latitude) || !Number.isFinite(meta.longitude)) return null;
  return wgsToLocal(meta.latitude, meta.longitude);
}

function storedLocal(meta: PhotoMeta): { e: number; n: number } | null {
  if (!meta.fix || !Number.isFinite(meta.fix.localE) || !Number.isFinite(meta.fix.localN)) return null;
  return { e: meta.fix.localE, n: meta.fix.localN };
}

export function outsideLot(e: number, n: number, slack = OFFSITE_M): boolean {
  const ring = LOT_9006_LOCAL_RING.map(([east, north]) => ({ e: east, n: north }));
  if (insideRing(e, n, ring)) return false;
  let nearest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < ring.length - 1; index += 1) {
    nearest = Math.min(nearest, segmentDistance(e, n, ring[index]!, ring[index + 1]!));
  }
  return nearest > slack;
}

function insideRing(e: number, n: number, ring: { e: number; n: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i]!;
    const b = ring[j]!;
    const cross = a.n > n !== b.n > n && e < ((b.e - a.e) * (n - a.n)) / (b.n - a.n) + a.e;
    if (cross) inside = !inside;
  }
  return inside;
}

function segmentDistance(e: number, n: number, a: { e: number; n: number }, b: { e: number; n: number }): number {
  const dx = b.e - a.e;
  const dy = b.n - a.n;
  const length = dx * dx + dy * dy;
  if (length === 0) return Math.hypot(e - a.e, n - a.n);
  const t = Math.min(1, Math.max(0, ((e - a.e) * dx + (n - a.n) * dy) / length));
  return Math.hypot(e - (a.e + t * dx), n - (a.n + t * dy));
}
