import type { PositionSample } from './gpssource.ts';

/** SPS985 Wi-Fi output used when the PC setting does not name another host. */
export const TRIMBLE_DEFAULT_HOST = '192.168.142.1';
export const TRIMBLE_DEFAULT_PORT = 5017;

export type NmeaFix = {
  latitude: number;
  longitude: number;
  altitude: number | null;
  /** Metres. From GST when that sentence has arrived, otherwise a quality default. */
  accuracy: number | null;
  /** GGA quality: 4 is RTK fixed, 5 is float. */
  quality: number | null;
  valid: boolean;
};

type PartialFix = {
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  quality: number | null;
  accuracy: number | null;
  valid: boolean;
};

export const EMPTY_NMEA: PartialFix = {
  latitude: null,
  longitude: null,
  altitude: null,
  quality: null,
  accuracy: null,
  valid: false,
};

/** RTK fixed with no GST yet is treated as 2 cm. Float with no GST is 30 cm. */
export function accuracyForQuality(quality: number | null): number | null {
  if (quality === 4) return 0.02;
  if (quality === 5) return 0.3;
  if (quality === 2) return 1;
  if (quality === 1) return 4;
  return null;
}

export function parseNmeaSentence(sentence: string): { kind: string; fields: string[] } | null {
  const text = sentence.trim();
  if (!text.startsWith('$')) return null;
  const star = text.lastIndexOf('*');
  const body = text.slice(1, star === -1 ? undefined : star);
  if (star !== -1) {
    const given = text.slice(star + 1).trim();
    const checksum = body.split('').reduce((sum, char) => sum ^ char.charCodeAt(0), 0);
    const expected = checksum.toString(16).toUpperCase().padStart(2, '0');
    if (given.toUpperCase() !== expected) return null;
  }
  const fields = body.split(',');
  const head = fields[0] ?? '';
  if (head.length < 3) return null;
  return { kind: head.slice(head.length - 3).toUpperCase(), fields: fields.slice(1) };
}

export function applyNmeaSentence(state: PartialFix, sentence: string): { state: PartialFix; fix: NmeaFix | null } {
  const parsed = parseNmeaSentence(sentence);
  if (!parsed) return { state, fix: toFix(state) };
  const next = { ...state };
  if (parsed.kind === 'GGA') applyGga(next, parsed.fields);
  else if (parsed.kind === 'RMC') applyRmc(next, parsed.fields);
  else if (parsed.kind === 'GST') applyGst(next, parsed.fields);
  return { state: next, fix: toFix(next) };
}

export function sampleFromNmea(fix: NmeaFix, at = Date.now()): PositionSample | null {
  if (!fix.valid || fix.quality === 0) return null;
  if (!Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) return null;
  return {
    latitude: fix.latitude,
    longitude: fix.longitude,
    accuracy: fix.accuracy,
    altitude: fix.altitude,
    at,
    source: 'trimble',
  };
}

function applyGga(state: PartialFix, fields: string[]) {
  const lat = nmeaAngle(fields[1], fields[2], 2);
  const lon = nmeaAngle(fields[3], fields[4], 3);
  const quality = numberOrNull(fields[5]);
  if (lat == null || lon == null) {
    state.valid = false;
    state.quality = quality;
    return;
  }
  state.latitude = lat;
  state.longitude = lon;
  state.quality = quality;
  if (quality == null || quality <= 0) {
    state.valid = false;
    return;
  }
  state.altitude = numberOrNull(fields[8]);
  state.valid = true;
  if (state.accuracy == null) state.accuracy = accuracyForQuality(quality);
}

function applyRmc(state: PartialFix, fields: string[]) {
  const status = (fields[1] ?? '').toUpperCase();
  if (status !== 'A') {
    state.valid = false;
    return;
  }
  const lat = nmeaAngle(fields[2], fields[3], 2);
  const lon = nmeaAngle(fields[4], fields[5], 3);
  if (lat == null || lon == null) return;
  state.latitude = lat;
  state.longitude = lon;
  state.valid = true;
  if (state.quality == null) state.quality = 1;
  if (state.accuracy == null) state.accuracy = accuracyForQuality(state.quality);
}

function applyGst(state: PartialFix, fields: string[]) {
  const lat = numberOrNull(fields[5]);
  const lon = numberOrNull(fields[6]);
  if (lat == null || lon == null) return;
  state.accuracy = Math.hypot(lat, lon);
}

function toFix(state: PartialFix): NmeaFix | null {
  if (state.latitude == null || state.longitude == null) return null;
  return {
    latitude: state.latitude,
    longitude: state.longitude,
    altitude: state.altitude,
    accuracy: state.accuracy,
    quality: state.quality,
    valid: state.valid && state.quality !== 0,
  };
}

/** ddmm.mmmm or dddmm.mmmm with a hemisphere. */
export function nmeaAngle(raw: string | undefined, hemisphere: string | undefined, degreeDigits: number): number | null {
  if (!raw || !hemisphere) return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  const degrees = Math.floor(value / 100);
  const minutes = value - degrees * 100;
  if (degrees < 0 || minutes < 0 || minutes >= 60) return null;
  if (String(Math.floor(value / 100)).length > degreeDigits) return null;
  const signed = degrees + minutes / 60;
  const hemi = hemisphere.toUpperCase();
  if (hemi === 'S' || hemi === 'W') return -signed;
  if (hemi === 'N' || hemi === 'E') return signed;
  return null;
}

function numberOrNull(raw: string | undefined): number | null {
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}
