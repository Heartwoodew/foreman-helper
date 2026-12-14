import { describe, expect, it } from 'vitest';
import raw from '../../../data/teviot-stormwater.json' with { type: 'json' };
import { CORRECTION_NOTE, POSITION_CORRECTIONS, locatedStructures } from './corrections.ts';
import { readExif } from './exif.ts';
import { composeDaily } from './logmail.ts';
import { mgaToLocal, mgaToWgs, wgsToLocal, wgsToMga } from './mga.ts';
import { PLAN_DRIFT_M, setoutFarFromPlan } from './planframe.ts';
import { chipText, diaryPhotoLine, photoFixFromReading, suggestPhoto } from './photolocate.ts';
import { GREENBANK_PROJECT_ID, seedProjects } from './projects.ts';
import type { LogRecord, PhotoMeta } from './state.ts';
import { applySurvey, surveyBook } from './survey.ts';

const FIXTURE_E = 498_706.8;
const FIXTURE_N = 6_932_281;
const FIXTURE_HEADING = 277;

function u16(value: number): number[] {
  return [value & 255, (value >> 8) & 255];
}

function u32(value: number): number[] {
  return [value & 255, (value >> 8) & 255, (value >> 16) & 255, (value >> 24) & 255];
}

function entry(tag: number, type: number, count: number, value: number): number[] {
  return [...u16(tag), ...u16(type), ...u32(count), ...u32(value)];
}

function dms(degrees: number): number[] {
  const abs = Math.abs(degrees);
  const whole = Math.floor(abs);
  const minutesFull = (abs - whole) * 60;
  const minutes = Math.floor(minutesFull);
  const seconds = (minutesFull - minutes) * 60;
  const den = 1_000_000;
  return [...u32(whole), ...u32(1), ...u32(minutes), ...u32(1), ...u32(Math.round(seconds * den)), ...u32(den)];
}

/** Little-endian JPEG with a capture clock, GPS, altitude, heading and horizontal error. */
function gpsJpeg(latitude: number, longitude: number, altitude: number, heading: number, accuracy: number): Uint8Array {
  const when = [...'2026:12:14 09:15:00\0'].map((char) => char.charCodeAt(0));
  const exifAt = 38;
  const whenAt = 56;
  const gpsAt = 76;
  const latAt = 192;
  const lonAt = 216;
  const altAt = 240;
  const headingAt = 248;
  const accuracyAt = 256;
  const tiff: number[] = [];
  const push = (...bytes: number[]) => tiff.push(...bytes);
  push(0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0);
  push(...u16(2));
  push(...entry(0x8769, 4, 1, exifAt));
  push(...entry(0x8825, 4, 1, gpsAt));
  push(0, 0, 0, 0);
  push(...u16(1));
  push(...entry(0x9003, 2, when.length, whenAt));
  push(0, 0, 0, 0);
  push(...when);
  while (tiff.length < gpsAt) push(0);
  push(...u16(9));
  push(...entry(0x0001, 2, 2, latitude < 0 ? 0x53 : 0x4e));
  push(...entry(0x0002, 5, 3, latAt));
  push(...entry(0x0003, 2, 2, longitude < 0 ? 0x57 : 0x45));
  push(...entry(0x0004, 5, 3, lonAt));
  push(...entry(0x0005, 1, 1, 0));
  push(...entry(0x0006, 5, 1, altAt));
  push(...entry(0x0010, 2, 2, 0x54));
  push(...entry(0x0011, 5, 1, headingAt));
  push(...entry(0x001f, 5, 1, accuracyAt));
  push(0, 0, 0, 0);
  while (tiff.length < latAt) push(0);
  push(...dms(latitude));
  push(...dms(longitude));
  push(...u32(Math.round(altitude * 100)), ...u32(100));
  push(...u32(Math.round(heading * 100)), ...u32(100));
  push(...u32(Math.round(accuracy * 100)), ...u32(100));
  const body = [...'Exif\0\0'].map((char) => char.charCodeAt(0)).concat(tiff);
  const size = body.length + 2;
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, (size >> 8) & 255, size & 255, ...body, 0xff, 0xd9]);
}

describe('photo location', () => {
  it('reads EXIF GPS into MGA2020 zone 56 and the local frame', () => {
    const wgs = mgaToWgs(FIXTURE_E, FIXTURE_N);
    const info = readExif(gpsJpeg(wgs.latitude, wgs.longitude, 48.5, FIXTURE_HEADING, 4));
    expect(info.takenAt).toBe('2026-12-13T23:15:00.000Z');
    expect(info.altitude).toBeCloseTo(48.5, 2);
    expect(info.heading).toBeCloseTo(FIXTURE_HEADING, 2);
    expect(info.accuracy).toBeCloseTo(4, 2);
    const mga = wgsToMga(info.latitude ?? 0, info.longitude ?? 0);
    expect(mga.e).toBeCloseTo(FIXTURE_E, 2);
    expect(mga.n).toBeCloseTo(FIXTURE_N, 2);
    const local = wgsToLocal(info.latitude ?? 0, info.longitude ?? 0);
    const oldE = FIXTURE_E - 490_000;
    const oldN = FIXTURE_N - 6_900_000;
    expect(Math.hypot(local.e - oldE, local.n - oldN)).toBeGreaterThan(0.5);
    expect(Math.hypot(local.e - oldE, local.n - oldN)).toBeLessThan(1.5);
    const fix = photoFixFromReading({
      latitude: info.latitude ?? 0,
      longitude: info.longitude ?? 0,
      altitude: info.altitude,
      heading: info.heading,
      accuracy: info.accuracy,
    });
    expect(fix.localE).toBeCloseTo(local.e, 3);
    expect(fix.localN).toBeCloseTo(local.n, 3);
    expect(fix.heading).toBeCloseTo(FIXTURE_HEADING, 2);
    expect(fix.accuracy).toBeCloseTo(4, 2);
  });

  it('suggests line 1/1J → 2/1J, near 1/1J, for a photo looking along the trench', () => {
    const local = mgaToLocal(FIXTURE_E, FIXTURE_N);
    const book = surveyBook();
    const structures = locatedStructures(book.structures);
    const ranked = suggestPhoto(local, FIXTURE_HEADING, structures, book.pipes, 4);
    const best = ranked[0];
    expect(best).toMatchObject({ kind: 'line', fromId: '1/1J', toId: '2/1J', lineId: '1J' });
    expect(best?.distance).toBeLessThan(5);
    expect(best?.chainage ?? 99).toBeLessThan(8);
    expect(best?.confidence).not.toBe('low');
    expect(chipText(best!)).toMatch(/^Near 1\/1J → 2\/1J \(≈\d+ m, ch \d+ m\)$/);
    expect(ranked.length).toBeLessThanOrEqual(3);
    const raw = suggestPhoto(local, FIXTURE_HEADING, book.structures, book.pipes, 4)[0];
    const rawIsTrench = raw?.kind === 'line' && raw.fromId === '1/1J' && raw.toId === '2/1J' && raw.distance < 8;
    expect(rawIsTrench).toBe(false);
  });

  it('keeps the surveyed 1J setout and draws the field correction instead', () => {
    const book = raw as { structures: { id: string; e: number; n: number }[] };
    const surveyed = Object.fromEntries(book.structures.filter((row) => row.id === '1/1J' || row.id === '2/1J').map((row) => [row.id, row]));
    expect(surveyed['1/1J']).toMatchObject({ e: 8706.186, n: 32247.782 });
    expect(surveyed['2/1J']).toMatchObject({ e: 8686.444, n: 32264.551 });
    expect(CORRECTION_NOTE).toBe('fitted to dug trench and OPW-C-431 plan, 14 Dec 2026, verify against OPW-C-432');
    const drawn = locatedStructures(surveyBook().structures);
    expect(drawn.find((row) => row.id === '1/1J')).toMatchObject({ e: 8706.8, n: 32282.6, correction: { note: CORRECTION_NOTE, surveyE: 8706.186, surveyN: 32247.782 } });
    expect(drawn.find((row) => row.id === '2/1J')).toMatchObject({ e: 8690.3, n: 32285.5 });
    expect(POSITION_CORRECTIONS.map((row) => row.id)).toEqual(['1/1J', '2/1J']);
    const editedBook = applySurvey({ structures: { '1/1J': { e: '8710' } }, pipes: {} });
    const edited = locatedStructures(editedBook.structures, { '1/1J': { e: '8710' } });
    expect(edited.find((row) => row.id === '1/1J')?.e).toBe(8710);
    expect(edited.find((row) => row.id === '1/1J')?.correction).toBeUndefined();
  });

  it('flags surveyed pits more than 10 m from the plan georeference', () => {
    const far = setoutFarFromPlan(surveyBook().structures, PLAN_DRIFT_M);
    expect(far.every((flag) => flag.metres > PLAN_DRIFT_M)).toBe(true);
    expect(far.map((flag) => `${flag.id} ${flag.metres.toFixed(1)}`)).toEqual([
      '1/EX17 97.4',
      '2/1B 61.7',
      '1/1B 51.9',
      '1/1C 46.3',
      '14/1A 27.9',
      '2/1J 21.3',
      '8/1A 19.8',
      '1/1K 18.6',
      '7/1A 18.4',
      '6/1A 17.7',
      '1/1D 16.6',
      '13/1A 10.5',
    ]);
    expect(far.find((flag) => flag.id === '2/1J')?.metres).toBeGreaterThan(10);
    expect(far.some((flag) => flag.id === '1/1J')).toBe(false);
  });

  it('puts the confirmed or suggested tags in the daily log text', () => {
    expect(diaryPhotoLine(['trench 1/1J–2/1J', 'trench 1/1J–2/1J', 'trench 1/1J–2/1J', 'pit 2/1J'])).toBe(
      'Photos: trench 1/1J–2/1J (3), pit 2/1J (1)',
    );
    const wgs = mgaToWgs(FIXTURE_E, FIXTURE_N);
    const local = mgaToLocal(FIXTURE_E, FIXTURE_N);
    const project = seedProjects().find((item) => item.id === GREENBANK_PROJECT_ID);
    expect(project).toBeTruthy();
    const photo: PhotoMeta = {
      takenAt: '2026-12-14T23:15:00.000Z',
      timeSource: 'exif',
      latitude: wgs.latitude,
      longitude: wgs.longitude,
      geoSource: 'exif',
      projectId: GREENBANK_PROJECT_ID,
      projectName: 'Teviot Rd',
      logId: 'diary',
      entryId: 'day-1',
      entryLabel: 'Daily diary',
      kind: 'work',
      area: '',
      stampedId: 'stamp-1',
      fix: photoFixFromReading({ latitude: wgs.latitude, longitude: wgs.longitude, heading: FIXTURE_HEADING, accuracy: 4 }),
    };
    expect(photo.fix?.localE).toBeCloseTo(local.e, 3);
    const record: LogRecord = {
      id: 'day-1',
      date: '2026-12-14',
      notes: '',
      photoIds: ['shot-1'],
      ticks: {},
      fields: {},
      projectId: GREENBANK_PROJECT_ID,
    };
    const draft = composeDaily({ diary: [record] }, project!, '2026-12-14', { 'shot-1': photo });
    expect(draft.preview).toContain('Photos: trench 1/1J–2/1J (1)');
    expect(draft.preview).toContain('Near 1/1J → 2/1J');
  });
});
