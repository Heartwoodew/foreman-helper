import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { requestCompassPermission, watchOrientation } from './lib/arsensors.ts';
import { wrapSigned } from './lib/arview.ts';
import {
  COURSE_HOLD_MS,
  calibrationIsStale,
  nextCourse,
  resolveHeading,
  type CourseLock,
  type HeadingFix,
  type TrackSample,
} from './lib/heading.ts';
import {
  applyCourseOffset,
  readCalibration,
  writeCalibration,
  type LocationCalibration,
} from './lib/locationcal.ts';
import { useRover } from './rover-context.tsx';
import { useCurrentProject } from './use-project.ts';

const POSE_KEY = 'ffh-map-pose';

type PosePrefs = { follow: boolean; headingUp: boolean };

type Api = HeadingFix & {
  follow: boolean;
  setFollow: (value: boolean) => void;
  headingUp: boolean;
  setHeadingUp: (value: boolean) => void;
  wizardOpen: boolean;
  openWizard: () => void;
  closeWizard: () => void;
  calibration: LocationCalibration | null;
  stale: { stale: boolean; reason: 'age' | 'site' | null };
  applyCalibration: (cal: LocationCalibration) => void;
  projectId: string;
  compass: number | null;
  level: boolean;
  requestCompass: () => Promise<boolean>;
};

const Ctx = createContext<Api | null>(null);

function readPrefs(): PosePrefs {
  try {
    const raw = localStorage.getItem(POSE_KEY);
    if (!raw) return { follow: true, headingUp: true };
    const parsed = JSON.parse(raw) as Partial<PosePrefs>;
    return { follow: parsed.follow !== false, headingUp: parsed.headingUp !== false };
  } catch {
    return { follow: true, headingUp: true };
  }
}

function phoneLevel(pitch: number, roll: number): boolean {
  const upright = Math.abs(pitch) < 35 && Math.abs(roll) < 30;
  const flat = Math.abs(pitch) > 55 && Math.abs(roll) < 35;
  return upright || flat;
}

export function HeadingProvider({ children }: { children: ReactNode }) {
  const { fix } = useRover();
  const { project } = useCurrentProject();
  const [prefs, setPrefs] = useState<PosePrefs>(readPrefs);
  const [course, setCourse] = useState<CourseLock | null>(null);
  const [compass, setCompass] = useState<number | null>(null);
  const [level, setLevel] = useState(false);
  const [calibration, setCalibration] = useState<LocationCalibration | null>(() => readCalibration());
  const [wizardOpen, setWizardOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const anchorRef = useRef<TrackSample | null>(null);
  const bearingRef = useRef<number | null>(null);
  const compassRef = useRef<number | null>(null);
  const levelRef = useRef(false);
  const courseAtRef = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem(POSE_KEY, JSON.stringify(prefs));
    } catch {
      return;
    }
  }, [prefs]);

  useEffect(() => watchOrientation((pose) => {
    const nextLevel = phoneLevel(pose.pitch, pose.roll);
    if (pose.heading == null) {
      if (levelRef.current !== nextLevel) {
        levelRef.current = nextLevel;
        setLevel(nextLevel);
      }
      return;
    }
    const previous = compassRef.current;
    if (previous != null && Math.abs(wrapSigned(pose.heading - previous)) < 1 && levelRef.current === nextLevel) return;
    compassRef.current = pose.heading;
    levelRef.current = nextLevel;
    setCompass(pose.heading);
    setLevel(nextLevel);
  }), []);

  useEffect(() => {
    if (fix.localE == null || fix.localN == null) return;
    const sample: TrackSample = {
      e: fix.localE,
      n: fix.localN,
      accuracy: fix.accuracy,
      at: fix.at ?? Date.now(),
    };
    const step = nextCourse(anchorRef.current, sample, bearingRef.current);
    anchorRef.current = step.anchor;
    if (!step.course) return;
    bearingRef.current = step.course.bearing;
    setCourse(step.course);
  }, [fix.localE, fix.localN, fix.accuracy, fix.at]);

  useEffect(() => {
    if (!course) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [course]);

  useEffect(() => {
    if (!course || now - course.at <= COURSE_HOLD_MS) return;
    setCourse(null);
  }, [course, now]);

  useEffect(() => {
    if (!course || compass == null || courseAtRef.current === course.at) return;
    const resolved = resolveHeading({
      course,
      stored: storedOf(calibration),
      compass,
      now: course.at,
    });
    if (resolved.nextOffset == null) return;
    courseAtRef.current = course.at;
    const next = applyCourseOffset(calibration, project.id, resolved.nextOffset, course.at);
    setCalibration(next);
    writeCalibration(next);
  }, [course, compass, calibration, project.id]);

  const resolved = useMemo(
    () => resolveHeading({ course, stored: storedOf(calibration), compass, now }),
    [course, calibration, compass, now],
  );
  const stale = useMemo(() => {
    if (!calibration || calibration.calibratedAt <= 0) return { stale: false, reason: null as 'age' | 'site' | null };
    return calibrationIsStale(calibration.calibratedAt, calibration.projectId, project.id, now);
  }, [calibration, project.id, now]);

  function applyCalibration(cal: LocationCalibration) {
    setCalibration(cal);
    writeCalibration(cal);
    setPrefs({ follow: true, headingUp: true });
    setWizardOpen(false);
  }

  const api: Api = {
    heading: resolved.heading,
    source: resolved.source,
    quality: resolved.quality,
    offset: resolved.offset,
    label: resolved.label,
    follow: prefs.follow,
    setFollow: (follow) => setPrefs((prev) => ({ ...prev, follow })),
    headingUp: prefs.headingUp,
    setHeadingUp: (headingUp) => setPrefs((prev) => ({ ...prev, headingUp })),
    wizardOpen,
    openWizard: () => setWizardOpen(true),
    closeWizard: () => setWizardOpen(false),
    calibration,
    stale,
    applyCalibration,
    projectId: project.id,
    compass,
    level,
    requestCompass: requestCompassPermission,
  };

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

function storedOf(cal: LocationCalibration | null) {
  if (!cal) return null;
  return { bearing: cal.bearing, offset: cal.offset, offsetFrom: cal.offsetFrom, quality: cal.quality };
}

export function useHeading(): Api {
  const value = useContext(Ctx);
  if (!value) throw new Error('Heading is only available inside the field shell.');
  return value;
}
