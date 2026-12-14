import { readExif } from './exif.ts';
import type { DeviceFix } from './locate.ts';
import { photoFixFromReading } from './photolocate.ts';
import { burnStamp, shrinkImage } from './photos.ts';
import { stampLines } from './stamp.ts';
import type { LogId, PhotoKind, PhotoMeta } from './state.ts';

export type CaptureContext = {
  projectId: string;
  projectName: string;
  logId: LogId;
  entryId: string;
  entryLabel: string;
  kind: PhotoKind;
  area: string;
};

export type CapturedPhoto = {
  id: string;
  original: Blob;
  stamped: Blob;
  meta: PhotoMeta;
};

export async function captureSitePhoto(
  file: File,
  context: CaptureContext,
  locate: () => Promise<DeviceFix | null>,
  onAsk?: () => void,
): Promise<CapturedPhoto> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const exif = readExif(bytes);
  const takenAt = exif.takenAt ?? new Date().toISOString();
  let latitude = exif.latitude ?? undefined;
  let longitude = exif.longitude ?? undefined;
  let altitude = exif.altitude;
  let heading = exif.heading;
  let accuracy = exif.accuracy;
  let geoSource: PhotoMeta['geoSource'] = latitude != null && longitude != null ? 'exif' : 'none';
  if (latitude == null || longitude == null) {
    onAsk?.();
    const fix = await locate();
    if (fix) {
      latitude = fix.latitude;
      longitude = fix.longitude;
      altitude = fix.altitude;
      heading = fix.heading;
      accuracy = fix.accuracy;
      geoSource = 'device';
    }
  }
  const place =
    latitude != null && longitude != null
      ? photoFixFromReading({ latitude, longitude, altitude, heading, accuracy })
      : undefined;
  const original = await shrinkImage(file);
  const id = crypto.randomUUID();
  const stampedId = crypto.randomUUID();
  const meta: PhotoMeta = {
    takenAt,
    timeSource: exif.takenAt ? 'exif' : 'added',
    latitude,
    longitude,
    geoSource,
    projectId: context.projectId,
    projectName: context.projectName,
    logId: context.logId,
    entryId: context.entryId,
    entryLabel: context.entryLabel,
    kind: context.kind,
    area: context.area.trim(),
    stampedId,
    fix: place,
  };
  const stamped = await burnStamp(original, stampLines(meta));
  return { id, original, stamped, meta };
}

export async function restamp(original: Blob, meta: PhotoMeta): Promise<Blob> {
  return burnStamp(original, stampLines(meta));
}
