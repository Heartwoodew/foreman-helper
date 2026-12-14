import { smoothHeading, wrap360, wrapSigned } from './arview.ts';

/** Course over ground needs about 2 m of travel. A straight-line calibration needs 5 m. */
export const COG_MIN_MOVE_M = 2;
export const WALK_MIN_MOVE_M = 5;
/** Float or better. Coarser than this is not a course. */
export const COG_MAX_ACCURACY_M = 0.5;
/** Known-point and auto-align win over the receiver only when the fix is worse than this. */
export const POSE_TRUST_M = 0.3;
/** How long a course keeps the map turned after the rover stops. */
export const COURSE_HOLD_MS = 8_000;
/** A saved calibration is stale after half a shift. */
export const CALIBRATION_STALE_MS = 12 * 60 * 60 * 1000;
const SMOOTH = 0.35;

export type HeadingKind = 'course' | 'twopoint' | 'compass' | 'none';
export type HeadingQuality = 'good' | 'fair' | 'poor' | 'none';

export type TrackSample = {
  e: number;
  n: number;
  accuracy: number | null;
  at: number;
};

export type CourseLock = {
  bearing: number;
  distance: number;
  accuracy: number;
  at: number;
};

export type HeadingFix = {
  heading: number | null;
  source: HeadingKind;
  quality: HeadingQuality;
  /** Degrees added to the phone compass so it matches the true heading. */
  offset: number | null;
  label: string;
};

export function gridBearing(east: number, north: number): number {
  return wrap360((Math.atan2(east, north) * 180) / Math.PI);
}

export function goodCourseAccuracy(accuracy: number | null | undefined): boolean {
  return typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= COG_MAX_ACCURACY_M;
}

export function trustTrimblePose(accuracy: number | null | undefined): boolean {
  return typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= POSE_TRUST_M;
}

export function qualityFromAccuracy(accuracy: number | null | undefined): HeadingQuality {
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy < 0) return 'poor';
  if (accuracy <= 0.05) return 'good';
  if (accuracy <= POSE_TRUST_M) return 'fair';
  return 'poor';
}

export function headingLabel(source: HeadingKind, quality: HeadingQuality, locked: boolean): string {
  if (source === 'course') return `Course · ${quality === 'none' ? 'poor' : quality}`;
  if (source === 'twopoint') return `Two-point · ${quality === 'none' ? 'fair' : quality}`;
  if (source === 'compass') return locked ? 'Compass · locked' : 'Compass';
  return 'No heading';
}

/**
 * Advance the course anchor. A new bearing is published once the rover has moved
 * at least 2 m from the anchor on a float-or-better fix. The bearing is smoothed.
 */
export function nextCourse(
  anchor: TrackSample | null,
  sample: TrackSample,
  previousBearing: number | null,
): { anchor: TrackSample | null; course: CourseLock | null } {
  if (!Number.isFinite(sample.e) || !Number.isFinite(sample.n)) return { anchor, course: null };
  if (!goodCourseAccuracy(sample.accuracy)) return { anchor, course: null };
  if (!anchor || !goodCourseAccuracy(anchor.accuracy)) return { anchor: sample, course: null };
  const distance = Math.hypot(sample.e - anchor.e, sample.n - anchor.n);
  if (distance < COG_MIN_MOVE_M) return { anchor, course: null };
  const raw = gridBearing(sample.e - anchor.e, sample.n - anchor.n);
  const bearing = smoothHeading(previousBearing, raw, SMOOTH);
  const accuracy = Math.max(sample.accuracy ?? COG_MAX_ACCURACY_M, anchor.accuracy ?? COG_MAX_ACCURACY_M);
  return {
    anchor: sample,
    course: { bearing, distance, accuracy, at: sample.at },
  };
}

export type StoredHeading = {
  bearing: number | null;
  offset: number | null;
  offsetFrom: 'course' | 'twopoint' | null;
  quality: HeadingQuality;
};

/** True heading minus compass, so corrected = compass + offset. */
export function offsetFromTrue(trueHeading: number, compass: number | null): number | null {
  if (compass == null || !Number.isFinite(compass) || !Number.isFinite(trueHeading)) return null;
  return wrapSigned(trueHeading - compass);
}

export function correctedCompass(compass: number | null, offset: number | null): number | null {
  if (compass == null || !Number.isFinite(compass)) return null;
  return wrap360(compass + (offset ?? 0));
}

/**
 * Course while it is fresh, then a two-point calibration, then the compass.
 * A stored offset keeps the compass pointed the right way after the rover stops.
 */
export function resolveHeading(input: {
  course: CourseLock | null;
  stored: StoredHeading | null;
  compass: number | null;
  now: number;
}): HeadingFix & { nextOffset: number | null } {
  const courseFresh = input.course != null && input.now - input.course.at >= 0 && input.now - input.course.at <= COURSE_HOLD_MS;
  if (courseFresh && input.course) {
    const quality = qualityFromAccuracy(input.course.accuracy);
    return {
      heading: input.course.bearing,
      source: 'course',
      quality,
      offset: input.stored?.offset ?? null,
      label: headingLabel('course', quality, false),
      nextOffset: offsetFromTrue(input.course.bearing, input.compass),
    };
  }

  const stored = input.stored;
  const twoPoint = stored?.offsetFrom === 'twopoint' && stored.offset != null;
  if (twoPoint && input.compass != null && stored) {
    const heading = correctedCompass(input.compass, stored.offset);
    const quality = stored.quality === 'none' ? 'fair' : stored.quality;
    return {
      heading,
      source: 'twopoint',
      quality,
      offset: stored.offset,
      label: headingLabel('twopoint', quality, true),
      nextOffset: null,
    };
  }
  if (stored?.bearing != null && input.compass == null) {
    const quality = stored.quality === 'none' ? 'fair' : stored.quality;
    return {
      heading: stored.bearing,
      source: 'twopoint',
      quality,
      offset: stored.offset,
      label: headingLabel('twopoint', quality, false),
      nextOffset: null,
    };
  }
  if (input.compass != null) {
    const locked = stored?.offset != null && stored.offsetFrom != null;
    const heading = correctedCompass(input.compass, locked ? stored?.offset ?? 0 : 0);
    const quality: HeadingQuality = locked ? 'fair' : 'poor';
    return {
      heading,
      source: 'compass',
      quality,
      offset: locked ? stored?.offset ?? null : null,
      label: headingLabel('compass', quality, locked),
      nextOffset: null,
    };
  }
  return {
    heading: null,
    source: 'none',
    quality: 'none',
    offset: null,
    label: headingLabel('none', 'none', false),
    nextOffset: null,
  };
}

/** Yaw for the AR camera. A fix of 0.3 m or better uses the corrected heading. */
export function arViewYaw(accuracy: number | null | undefined, corrected: number | null, fallback: number): { yaw: number; trimble: boolean } {
  if (trustTrimblePose(accuracy) && corrected != null && Number.isFinite(corrected)) return { yaw: wrap360(corrected), trimble: true };
  return { yaw: wrap360(fallback), trimble: false };
}

export function calibrationIsStale(calibratedAt: number, projectId: string, currentProjectId: string, now: number): { stale: boolean; reason: 'age' | 'site' | null } {
  if (!projectId || projectId !== currentProjectId) return { stale: true, reason: 'site' };
  if (!Number.isFinite(calibratedAt) || calibratedAt <= 0) return { stale: false, reason: null };
  if (now - calibratedAt > CALIBRATION_STALE_MS) return { stale: true, reason: 'age' };
  return { stale: false, reason: null };
}
