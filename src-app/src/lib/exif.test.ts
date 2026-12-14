import { describe, expect, it } from 'vitest';
import { exifClock, readExif } from './exif.ts';

function u16(value: number): number[] {
  return [value & 255, (value >> 8) & 255];
}

function u32(value: number): number[] {
  return [value & 255, (value >> 8) & 255, (value >> 16) & 255, (value >> 24) & 255];
}

function entry(tag: number, type: number, count: number, value: number): number[] {
  return [...u16(tag), ...u16(type), ...u32(count), ...u32(value)];
}

function jpegWithExif(): Uint8Array {
  const when = [...'2026:12:08 14:32:05\0'].map((char) => char.charCodeAt(0));
  const zone = [...'+10:00\0'].map((char) => char.charCodeAt(0));
  const tiff: number[] = [];
  const push = (...bytes: number[]) => tiff.push(...bytes);
  push(0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0);
  push(...u16(2));
  push(...entry(0x8769, 4, 1, 38));
  push(...entry(0x8825, 4, 1, 96));
  push(0, 0, 0, 0);
  push(...u16(2));
  push(...entry(0x9003, 2, when.length, 68));
  push(...entry(0x9011, 2, zone.length, 88));
  push(0, 0, 0, 0);
  push(...when);
  push(...zone);
  while (tiff.length < 96) push(0);
  push(...u16(4));
  push(...entry(0x0001, 2, 2, 0x0053));
  push(...entry(0x0002, 5, 3, 160));
  push(...entry(0x0003, 2, 2, 0x0045));
  push(...entry(0x0004, 5, 3, 184));
  push(0, 0, 0, 0);
  while (tiff.length < 160) push(0);
  for (const value of [27, 1, 44, 1, 21, 1, 152, 1, 59, 1, 6, 1]) push(...u32(value));
  const body = [...'Exif\0\0'].map((char) => char.charCodeAt(0)).concat(tiff);
  const size = body.length + 2;
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, (size >> 8) & 255, size & 255, ...body, 0xff, 0xd9]);
}

describe('exif', () => {
  it('reads the capture clock as Brisbane time and the GPS fix', () => {
    const info = readExif(jpegWithExif());
    expect(info.takenAt).toBe('2026-12-08T04:32:05.000Z');
    expect(info.latitude).toBeCloseTo(-(27 + 44 / 60 + 21 / 3600), 5);
    expect(info.longitude).toBeCloseTo(152 + 59 / 60 + 6 / 3600, 5);
  });

  it('treats a clock without a zone as AEST and ignores a file with no EXIF', () => {
    expect(exifClock('2026:12:08 06:00:00', null)).toBe('2026-12-07T20:00:00.000Z');
    expect(readExif(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]))).toEqual({
      takenAt: null,
      latitude: null,
      longitude: null,
      altitude: null,
      heading: null,
      accuracy: null,
    });
  });
});
