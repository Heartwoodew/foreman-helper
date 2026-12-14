import { describe, expect, it } from 'vitest';
import {
  COURSE_HOLD_MS,
  arViewYaw,
  calibrationIsStale,
  correctedCompass,
  gridBearing,
  nextCourse,
  resolveHeading,
  trustTrimblePose,
  type CourseLock,
  type TrackSample,
} from './heading.ts';

function sample(e: number, n: number, accuracy: number | null, at: number): TrackSample {
  return { e, n, accuracy, at };
}

describe('course over ground', () => {
  it('waits until the rover has moved about 2 m on a tight fix', () => {
    const first = nextCourse(null, sample(0, 0, 0.02, 1_000), null);
    expect(first.course).toBeNull();
    const short = nextCourse(first.anchor, sample(1.2, 0, 0.02, 2_000), null);
    expect(short.course).toBeNull();
    const moved = nextCourse(first.anchor, sample(0, 3, 0.02, 3_000), null);
    expect(moved.course?.bearing).toBeCloseTo(0, 4);
    expect(moved.course?.distance).toBeCloseTo(3, 4);
  });

  it('ignores a coarse fix and smooths the next leg', () => {
    const first = nextCourse(null, sample(0, 0, 0.02, 1_000), null);
    const coarse = nextCourse(first.anchor, sample(10, 0, 4, 2_000), null);
    expect(coarse.course).toBeNull();
    expect(coarse.anchor).toEqual(first.anchor);
    const east = nextCourse(first.anchor, sample(4, 0, 0.04, 3_000), null);
    expect(east.course?.bearing).toBeCloseTo(90, 4);
    const nudged = nextCourse(east.anchor, sample(8, 0.4, 0.04, 4_000), east.course?.bearing ?? null);
    expect(nudged.course?.bearing).toBeGreaterThan(80);
    expect(nudged.course?.bearing).toBeLessThan(90);
  });

  it('measures clockwise from grid north', () => {
    expect(gridBearing(0, 1)).toBeCloseTo(0, 5);
    expect(gridBearing(1, 0)).toBeCloseTo(90, 5);
  });
});

describe('which heading is used', () => {
  const course: CourseLock = { bearing: 90, distance: 4, accuracy: 0.02, at: 10_000 };

  it('prefers a fresh course, then the two-point offset, then the compass', () => {
    const live = resolveHeading({
      course,
      stored: { bearing: 10, offset: 5, offsetFrom: 'twopoint', quality: 'good' },
      compass: 80,
      now: 12_000,
    });
    expect(live.source).toBe('course');
    expect(live.heading).toBe(90);
    expect(live.nextOffset).toBeCloseTo(10, 4);

    const still = resolveHeading({
      course,
      stored: { bearing: 10, offset: 5, offsetFrom: 'twopoint', quality: 'good' },
      compass: 20,
      now: 10_000 + COURSE_HOLD_MS + 1,
    });
    expect(still.source).toBe('twopoint');
    expect(still.heading).toBeCloseTo(25, 4);
    expect(still.label).toBe('Two-point · good');

    const raw = resolveHeading({ course: null, stored: null, compass: 40, now: 1 });
    expect(raw.source).toBe('compass');
    expect(raw.heading).toBe(40);
    expect(raw.label).toBe('Compass');
  });

  it('holds the walk bearing when the phone has no compass', () => {
    const held = resolveHeading({
      course: null,
      stored: { bearing: 180, offset: null, offsetFrom: null, quality: 'fair' },
      compass: null,
      now: 1,
    });
    expect(held.heading).toBe(180);
    expect(held.source).toBe('twopoint');
  });

  it('adds the stored offset so a drifted compass still points true', () => {
    expect(correctedCompass(350, 20)).toBeCloseTo(10, 4);
  });
});

describe('AR pose', () => {
  it('uses the corrected heading until the float is worse than 0.3 m', () => {
    expect(trustTrimblePose(0.02)).toBe(true);
    expect(trustTrimblePose(0.3)).toBe(true);
    expect(trustTrimblePose(0.31)).toBe(false);
    expect(arViewYaw(0.2, 40, 90)).toEqual({ yaw: 40, trimble: true });
    expect(arViewYaw(0.8, 40, 90)).toEqual({ yaw: 90, trimble: false });
    expect(arViewYaw(0.02, null, 15)).toEqual({ yaw: 15, trimble: false });
  });

  it('asks for a new calibration when the site changes or the lock is old', () => {
    expect(calibrationIsStale(1_000, 'a', 'b', 2_000).reason).toBe('site');
    expect(calibrationIsStale(0, 'a', 'a', 5_000).stale).toBe(false);
    expect(calibrationIsStale(1_000, 'a', 'a', 1_000 + 13 * 60 * 60 * 1000).reason).toBe('age');
  });
});
