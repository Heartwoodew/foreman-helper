/** JPEG EXIF for the capture clock and GPS. Other files simply have no EXIF. */

export type ExifInfo = {
  takenAt: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Metres above sea level. GPSAltitudeRef 1 is below sea level. */
  altitude: number | null;
  /** Clockwise degrees from true north. A magnetic GPSImgDirection is shifted by the Brisbane declination. */
  heading: number | null;
  /** Horizontal error in metres, from GPSHPositioningError when the file has it. */
  accuracy: number | null;
};

const EMPTY: ExifInfo = { takenAt: null, latitude: null, longitude: null, altitude: null, heading: null, accuracy: null };

/** Brisbane magnetic declination, east of true north, December 2026. */
const BRISBANE_DECLINATION_DEG = 11;

export function readExif(bytes: Uint8Array): ExifInfo {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return EMPTY;
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) return EMPTY;
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xd9 || marker === 0xda) return EMPTY;
    const size = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    if (size < 2 || offset + 2 + size > bytes.length) return EMPTY;
    if (marker === 0xe1 && ascii(bytes, offset + 4, 6) === 'Exif\0\0') {
      return parseTiff(bytes, offset + 10);
    }
    offset += 2 + size;
  }
  return EMPTY;
}

function parseTiff(bytes: Uint8Array, start: number): ExifInfo {
  if (start + 8 > bytes.length) return EMPTY;
  const endian = ascii(bytes, start, 2);
  const little = endian === 'II';
  if (!little && endian !== 'MM') return EMPTY;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(start + 2, little) !== 42) return EMPTY;
  const read16 = (at: number) => (at + 2 <= bytes.length ? view.getUint16(at, little) : 0);
  const read32 = (at: number) => (at + 4 <= bytes.length ? view.getUint32(at, little) : 0);
  const ifd0 = start + read32(start + 4);
  const tags = readIfd(bytes, start, ifd0, read16, read32);
  const exifAt = ifdAt(tags.get(0x8769), start, read32);
  const gpsAt = ifdAt(tags.get(0x8825), start, read32);
  const exif = exifAt == null ? new Map<number, number>() : readIfd(bytes, start, exifAt, read16, read32);
  const gps = gpsAt == null ? new Map<number, number>() : readIfd(bytes, start, gpsAt, read16, read32);
  const when = text(bytes, start, exif.get(0x9003) ?? exif.get(0x9004) ?? tags.get(0x0132), read16, read32);
  const offset = text(bytes, start, exif.get(0x9011) ?? exif.get(0x9010), read16, read32);
  const latitude = gpsAngle(bytes, start, gps.get(0x0002), text(bytes, start, gps.get(0x0001), read16, read32), read16, read32);
  const longitude = gpsAngle(bytes, start, gps.get(0x0004), text(bytes, start, gps.get(0x0003), read16, read32), read16, read32);
  const altitude = gpsAltitude(bytes, start, gps.get(0x0006), byteAt(bytes, gps.get(0x0005), read16), read16, read32);
  const heading = gpsHeading(rational(bytes, start, gps.get(0x0011), 0, read16, read32), text(bytes, start, gps.get(0x0010), read16, read32));
  const accuracy = gpsAccuracy(rational(bytes, start, gps.get(0x001f), 0, read16, read32));
  return {
    takenAt: exifClock(when, offset),
    latitude: latitude == null ? null : (text(bytes, start, gps.get(0x0001), read16, read32) === 'S' ? -latitude : latitude),
    longitude: longitude == null ? null : (text(bytes, start, gps.get(0x0003), read16, read32) === 'W' ? -longitude : longitude),
    altitude,
    heading,
    accuracy,
  };
}

function ifdAt(entry: number | undefined, start: number, read32: (offset: number) => number): number | null {
  if (entry == null) return null;
  return start + read32(entry + 8);
}

function readIfd(
  bytes: Uint8Array,
  start: number,
  at: number,
  read16: (offset: number) => number,
  _read32: (offset: number) => number,
): Map<number, number> {
  const tags = new Map<number, number>();
  if (at < start || at + 2 > bytes.length) return tags;
  const count = read16(at);
  for (let index = 0; index < count; index += 1) {
    const entry = at + 2 + index * 12;
    if (entry + 12 > bytes.length) break;
    tags.set(read16(entry), entry);
  }
  return tags;
}

function text(
  bytes: Uint8Array,
  start: number,
  entry: number | undefined,
  read16: (offset: number) => number,
  read32: (offset: number) => number,
): string | null {
  if (entry == null) return null;
  const type = read16(entry + 2);
  const count = read32(entry + 4);
  if (type !== 2 || count < 1) return null;
  const valueAt = count <= 4 ? entry + 8 : start + read32(entry + 8);
  return ascii(bytes, valueAt, count).replace(/\0+$/, '');
}

function rational(
  bytes: Uint8Array,
  start: number,
  entry: number | undefined,
  slot: number,
  read16: (offset: number) => number,
  read32: (offset: number) => number,
): number | null {
  if (entry == null) return null;
  const type = read16(entry + 2);
  const count = read32(entry + 4);
  if (type !== 5 || slot >= count) return null;
  const valueAt = start + read32(entry + 8) + slot * 8;
  if (valueAt + 8 > bytes.length) return null;
  const num = read32(valueAt);
  const den = read32(valueAt + 4);
  if (!den) return null;
  return num / den;
}

function byteAt(bytes: Uint8Array, entry: number | undefined, read16: (offset: number) => number): number | null {
  if (entry == null) return null;
  if (read16(entry + 2) !== 1) return null;
  return bytes[entry + 8] ?? null;
}

function gpsAltitude(
  bytes: Uint8Array,
  start: number,
  entry: number | undefined,
  ref: number | null,
  read16: (offset: number) => number,
  read32: (offset: number) => number,
): number | null {
  const height = rational(bytes, start, entry, 0, read16, read32);
  if (height == null || height > 10000) return null;
  return ref === 1 ? -height : height;
}

function gpsHeading(angle: number | null, ref: string | null): number | null {
  if (angle == null || angle < 0 || angle > 360) return null;
  const shifted = ref === 'M' ? angle + BRISBANE_DECLINATION_DEG : angle;
  return ((shifted % 360) + 360) % 360;
}

function gpsAccuracy(metres: number | null): number | null {
  if (metres == null || metres <= 0 || metres > 10000) return null;
  return metres;
}

function gpsAngle(
  bytes: Uint8Array,
  start: number,
  entry: number | undefined,
  ref: string | null,
  read16: (offset: number) => number,
  read32: (offset: number) => number,
): number | null {
  if (!ref || (ref !== 'N' && ref !== 'S' && ref !== 'E' && ref !== 'W')) return null;
  const degrees = rational(bytes, start, entry, 0, read16, read32);
  const minutes = rational(bytes, start, entry, 1, read16, read32);
  const seconds = rational(bytes, start, entry, 2, read16, read32);
  if (degrees == null || minutes == null || seconds == null) return null;
  const angle = degrees + minutes / 60 + seconds / 3600;
  if (!Number.isFinite(angle) || angle > 180) return null;
  return angle;
}

/** EXIF clocks have no zone. A phone on this job stores Brisbane time unless the file says otherwise. */
export function exifClock(when: string | null, offset: string | null): string | null {
  if (!when) return null;
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(when.trim());
  if (!match) return null;
  const zone = offset && /^[+-]\d{2}:\d{2}$/.test(offset.trim()) ? offset.trim() : '+10:00';
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}${zone}`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function ascii(bytes: Uint8Array, at: number, length: number): string {
  let text = '';
  for (let index = 0; index < length && at + index < bytes.length; index += 1) {
    text += String.fromCharCode(bytes[at + index] ?? 0);
  }
  return text;
}
