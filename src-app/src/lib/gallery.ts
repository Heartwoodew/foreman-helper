import { logById } from '../content/logs.ts';
import { toCsv } from './csv.ts';
import { cleanPhotoNote } from './photonote.ts';
import { chipText, matchBook, placeForPhoto } from './photolocate.ts';
import { formatStampClock, formatCoords, formatStampWhen } from './stamp.ts';
import { LOG_IDS, type LogId, type LogRecord, type PhotoKind, type PhotoMeta } from './state.ts';

export type GalleryPhoto = {
  id: string;
  displayId: string;
  date: string;
  takenAt: string | null;
  timeLabel: string;
  stampWhen: string;
  placeLabel: string;
  latitude?: number;
  longitude?: number;
  projectId: string;
  projectName: string;
  logId: LogId;
  entryId: string;
  entryLabel: string;
  kind: PhotoKind;
  area: string;
  stamped: boolean;
  /** Confirmed or suggested pit or line, when the photo has a position. */
  featureLabel: string;
  /** Field note kept on the photo. Prices are already removed. */
  note: string;
};

export type GalleryFilter = {
  from: string;
  to: string;
  area: string;
  kind: PhotoKind | 'all';
};

export const PHOTO_KINDS: { id: PhotoKind | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'prestart', label: 'Prestart' },
  { id: 'costing', label: 'Costing diary' },
  { id: 'work', label: 'Work' },
];

const SLOTS: { field: 'prestartPhotoIds' | 'costingPhotoIds' | 'photoIds'; kind: PhotoKind }[] = [
  { field: 'prestartPhotoIds', kind: 'prestart' },
  { field: 'costingPhotoIds', kind: 'costing' },
  { field: 'photoIds', kind: 'work' },
];

export function storedIds(photoMeta: Record<string, PhotoMeta>, ids: string[]): string[] {
  const blobs = new Set<string>();
  for (const id of ids) {
    if (!id) continue;
    blobs.add(id);
    const stamp = photoMeta[id]?.stampedId;
    if (stamp) blobs.add(stamp);
  }
  return [...blobs];
}

export function kindLabel(kind: PhotoKind): string {
  if (kind === 'prestart') return 'Prestart record';
  if (kind === 'costing') return 'Daily costing diary';
  return 'Work';
}

export function collectGallery(
  logs: Partial<Record<LogId, LogRecord[]>>,
  photoMeta: Record<string, PhotoMeta>,
  projectId: string,
): GalleryPhoto[] {
  const photos: GalleryPhoto[] = [];
  const seen = new Set<string>();
  for (const logId of LOG_IDS) {
    const config = logById(logId);
    for (const record of logs[logId] ?? []) {
      if (record.projectId !== projectId) continue;
      const entryLabel = config ? `${config.title} · ${config.summary(record)}` : logId;
      for (const slot of SLOTS) {
        for (const id of record[slot.field] ?? []) {
          if (!id || seen.has(id)) continue;
          seen.add(id);
          photos.push(toPhoto(id, record, logId, entryLabel, slot.kind, photoMeta[id]));
        }
      }
    }
  }
  return photos.sort(byNewest);
}

export function dayPhotos(photos: GalleryPhoto[], date: string): GalleryPhoto[] {
  return photos.filter((photo) => photo.date === date).sort(byNewest);
}

export function filterGallery(photos: GalleryPhoto[], filter: GalleryFilter): GalleryPhoto[] {
  return photos.filter((photo) => {
    if (filter.from && photo.date < filter.from) return false;
    if (filter.to && photo.date > filter.to) return false;
    if (filter.kind !== 'all' && photo.kind !== filter.kind) return false;
    if (filter.area && filter.area !== 'all' && photo.area !== filter.area) return false;
    return true;
  });
}

export type GalleryDay = { date: string; areas: { area: string; photos: GalleryPhoto[] }[] };

export function groupGallery(photos: GalleryPhoto[]): GalleryDay[] {
  const dates = [...new Set(photos.map((photo) => photo.date))].sort((a, b) => b.localeCompare(a));
  return dates.map((date) => {
    const onDay = photos.filter((photo) => photo.date === date);
    const names = [...new Set(onDay.map((photo) => photo.area))].sort(areaOrder);
    return {
      date,
      areas: names.map((area) => ({
        area,
        photos: onDay.filter((photo) => photo.area === area).sort(byNewest),
      })),
    };
  });
}

export function areaChoices(photos: GalleryPhoto[]): string[] {
  return [...new Set(photos.map((photo) => photo.area))].sort(areaOrder);
}

export function photoSummaryLine(photo: GalleryPhoto): string {
  return [kindLabel(photo.kind), photo.entryLabel, photo.area === 'No work area' ? '' : photo.area, photo.featureLabel, photo.note, photo.stampWhen, photo.placeLabel, photo.stamped ? 'stamped copy kept' : '']
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' · ');
}

export function photosToCsv(photos: GalleryPhoto[]): string {
  const headers = ['Date', 'Entry', 'Type', 'Work area or pit', 'Pit or line', 'Photo note', 'Time AEST', 'Latitude', 'Longitude', 'GPS', 'Stamp', 'Project'];
  const rows = [...photos].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((photo) => [
    photo.date,
    photo.entryLabel,
    kindLabel(photo.kind),
    photo.area === 'No work area' ? '' : photo.area,
    photo.featureLabel,
    photo.note,
    photo.stampWhen,
    photo.latitude != null ? String(photo.latitude) : '',
    photo.longitude != null ? String(photo.longitude) : '',
    photo.placeLabel,
    photo.stamped ? 'stamped copy kept' : '',
    photo.projectName,
  ]);
  return toCsv(headers, rows);
}

function toPhoto(id: string, record: LogRecord, logId: LogId, entryLabel: string, kind: PhotoKind, meta: PhotoMeta | undefined): GalleryPhoto {
  const pin = (record.pins ?? []).find((item) => item.photoId === id);
  const area = areaFor(record, pin, meta);
  const takenAt = meta?.takenAt ?? null;
  const latitude = meta?.latitude;
  const longitude = meta?.longitude;
  return {
    id,
    displayId: meta?.stampedId || id,
    date: record.date,
    takenAt,
    timeLabel: takenAt ? formatStampClock(takenAt) : 'Time not recorded',
    stampWhen: takenAt ? formatStampWhen(takenAt) : 'Time not recorded',
    placeLabel: latitude != null && longitude != null ? formatCoords(latitude, longitude) : 'No GPS',
    latitude,
    longitude,
    projectId: record.projectId,
    projectName: meta?.projectName || '',
    logId,
    entryId: record.id,
    entryLabel,
    kind,
    area,
    stamped: Boolean(meta?.stampedId),
    featureLabel: featureText(meta),
    note: cleanPhotoNote(meta?.note ?? ''),
  };
}

function featureText(meta: PhotoMeta | undefined): string {
  if (!meta?.fix) return '';
  const book = matchBook();
  const { match } = placeForPhoto(meta, book.structures, book.pipes);
  return match ? chipText(match) : '';
}

function areaFor(record: LogRecord, pin: NonNullable<LogRecord['pins']>[number] | undefined, meta: PhotoMeta | undefined): string {
  const named = meta?.area.trim() || pin?.structureId?.trim() || pin?.lineId?.trim() || '';
  if (named) return named;
  const pits = record.work?.structureIds.filter(Boolean) ?? [];
  if (pits.length > 0) return pits.join(', ');
  const lines = record.work?.lineIds.filter(Boolean) ?? [];
  if (lines.length > 0) return lines.join(', ');
  const field = record.fields.chainage || record.fields.location || record.fields.lot || record.fields.pipeId || '';
  return field.trim() || 'No work area';
}

function areaOrder(a: string, b: string): number {
  if (a === 'No work area') return 1;
  if (b === 'No work area') return -1;
  return a.localeCompare(b);
}

function byNewest(a: GalleryPhoto, b: GalleryPhoto): number {
  const left = a.takenAt ?? '';
  const right = b.takenAt ?? '';
  if (left !== right) return right.localeCompare(left);
  return b.id.localeCompare(a.id);
}
