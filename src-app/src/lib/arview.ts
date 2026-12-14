import { toLocal } from './mga.ts';
import { pitKind, type PipeRow, type StructureRow, type SurveyLine } from './survey.ts';

/** Phone held at about chest height. Pipes sit on the ground, or at design depth below it. */
export const EYE_HEIGHT_M = 1.5;
/** Hide design features past this horizontal distance. */
export const MAX_RANGE_M = 150;
export const DEFAULT_FOV_H = 65;
export const STAND_MS = 10_000;
export const GPS_NOTE = 'Approximate. Phone GPS is about 3–5 m.';
export const AR_STORAGE_PREFIX = 'ffh-ar-cal:';

const NUDGE_LIMIT_M = 80;
const MARK_LIMIT = 40;

export type Vec3 = { x: number; y: number; z: number };
export type Enu = { e: number; n: number; u: number };
export type CameraPose = { heading: number; pitch: number; roll: number };
export type ScreenPoint = { x: number; y: number; depth: number };

export type OrientationReading = {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  absolute: boolean;
  webkitCompassHeading?: number | null;
  webkitCompassAccuracy?: number | null;
  /** Clockwise degrees from portrait. Applied on Android only. */
  screenAngle?: number;
};

export type GpsSample = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  at: number;
};

export type KnownPoint = {
  id: string;
  label: string;
  detail: string;
  e: number;
  n: number;
  kind: 'pit' | 'mark';
};

export type SurveyMark = {
  id: string;
  name: string;
  e: number;
  n: number;
};

export type StandFix = {
  pointId: string;
  label: string;
  /** Design easting minus the averaged GPS easting, in local metres. */
  offsetE: number;
  offsetN: number;
  anchorE: number;
  anchorN: number;
  accuracy: number;
  at: number;
  samples: number;
};

export type AimFix = {
  pointId: string;
  label: string;
  headingOffset: number;
  at: number;
};

export type PairFix = {
  pointId: string;
  label: string;
  /** Design bearing minus GPS bearing, degrees clockwise. */
  headingOffset: number;
  at: number;
  samples: number;
  designMetres: number;
  gpsMetres: number;
};

export type ArCalibration = {
  stand: StandFix | null;
  aim: AimFix | null;
  pair: PairFix | null;
  nudgeE: number;
  nudgeN: number;
  headingNudge: number;
  fovH: number;
  marks: SurveyMark[];
  /** Camera tries to line itself up on pits and pipes it can see. On unless turned off. */
  autoAlign: boolean;
};

export type ArPit = {
  id: string;
  label: string;
  e: number;
  n: number;
  depth: number | null;
  shape: 'round' | 'box';
  size: number;
};

export type ArRun = {
  id: string;
  line: string;
  group: string;
  css: string;
  hex: number;
  label: string;
  e1: number;
  n1: number;
  d1: number;
  e2: number;
  n2: number;
  d2: number;
  radius: number;
};

export type ArNetwork = {
  pits: ArPit[];
  runs: ArRun[];
  points: KnownPoint[];
};

export type ArDemo = {
  camera: 'simulated';
  latitude: number;
  longitude: number;
  accuracy: number;
  heading: number;
  pitch: number;
  roll: number;
  compass: boolean;
  /** Optional still used as the camera picture. A data URL or same-origin image. */
  backdrop?: string;
  /** Shows the green badge for this pit without moving the current GPS. */
  previewStandId?: string;
};

export type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function emptyCalibration(): ArCalibration {
  return {
    stand: null,
    aim: null,
    pair: null,
    nudgeE: 0,
    nudgeN: 0,
    headingNudge: 0,
    fovH: DEFAULT_FOV_H,
    marks: [],
    autoAlign: true,
  };
}

export function wrap360(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  return ((degrees % 360) + 360) % 360;
}

export function wrapSigned(degrees: number): number {
  return wrap360(degrees + 180) - 180;
}

/** Circular low-pass. Gain is 0–1 per sample. */
export function smoothHeading(previous: number | null, next: number, gain = 0.2): number {
  if (previous == null || !Number.isFinite(previous)) return wrap360(next);
  const step = Math.min(1, Math.max(0, gain));
  return wrap360(previous + step * wrapSigned(next - previous));
}

export function bearingDeg(east: number, north: number): number {
  return wrap360((Math.atan2(east, north) * 180) / Math.PI);
}

export function rotateClockwise(east: number, north: number, degrees: number): { e: number; n: number } {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { e: east * cos + north * sin, n: -east * sin + north * cos };
}

export function horizontalDistance(a: { e: number; n: number }, b: { e: number; n: number }): number {
  return Math.hypot(a.e - b.e, a.n - b.n);
}

/** Cover from design surface (or the only surface) down to the invert. Null when the sheet has no pair. */
export function designDepth(row: {
  surface?: number | null;
  designSurface?: number | null;
  invert?: number | null;
}): number | null {
  const surface = row.designSurface ?? row.surface ?? null;
  if (surface == null || row.invert == null) return null;
  const depth = surface - row.invert;
  if (!Number.isFinite(depth) || depth < 0.05 || depth > 12) return null;
  return depth;
}

export function pipeColour(group: string): { css: string; hex: number } {
  if (group === 'sewer') return { css: '#1fad5a', hex: 0x1fad5a };
  if (group === 'water') return { css: '#38bdf8', hex: 0x38bdf8 };
  if (group === 'esc') return { css: '#eab308', hex: 0xeab308 };
  if (group === 'catchment') return { css: '#94a3b8', hex: 0x94a3b8 };
  return { css: '#2f80ed', hex: 0x2f80ed };
}

export function footprintMetres(size: string, shape: 'round' | 'box'): number {
  const nums = size.match(/\d+(?:\.\d+)?/g)?.map(Number).filter((value) => value > 0) ?? [];
  if (nums.length >= 2) return Math.min(3, Math.max(nums[0], nums[1]) / 1000);
  if (nums.length === 1) return Math.min(3, nums[0] > 20 ? nums[0] / 1000 : nums[0]);
  return shape === 'round' ? 1.05 : 0.9;
}

export function pipeRadius(diameterMm: number | null): number {
  if (diameterMm != null && diameterMm > 0) return Math.max(0.2, Math.min(0.9, diameterMm / 2000));
  return 0.22;
}

export function depthText(depth: number): string {
  return `${depth.toFixed(depth >= 10 ? 1 : 2)} m deep`;
}

export function distanceLabel(metres: number): string {
  if (!Number.isFinite(metres)) return '';
  if (metres < 10) return `${metres.toFixed(1)} m`;
  return `${Math.round(metres)} m`;
}

export function runCallout(pipe: Pick<PipeRow, 'diameter' | 'material'>, invert: number | null, depth: number | null): string {
  const bits: string[] = [];
  const material = pipe.material.trim();
  const size = pipe.diameter != null && pipe.diameter > 0 ? String(Math.round(pipe.diameter)) : '';
  const lead = [size, material].filter(Boolean).join(' ');
  if (lead) bits.push(lead);
  if (invert != null && Number.isFinite(invert)) bits.push(`IL ${invert.toFixed(3)}`);
  if (depth != null && depth > 0) bits.push(depthText(depth));
  return bits.join(' · ');
}

export function accuracyText(metres: number | null): string {
  if (metres == null || !Number.isFinite(metres) || metres < 0) return 'GPS off';
  if (metres <= 0.05) return `GPS ±${metres.toFixed(2)} m RTK`;
  if (metres <= 0.5) return `GPS ±${metres.toFixed(2)} m Float`;
  const shown = metres >= 10 ? metres.toFixed(0) : metres.toFixed(1);
  return `GPS ±${shown} m`;
}

export function referenceAge(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes === 1 ? '1 min ago' : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return hours === 1 ? '1 h ago' : `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} d ago`;
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function addScaled(a: Vec3, b: Vec3, scale: number): Vec3 {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale, z: a.z + b.z * scale };
}

/**
 * Camera axes in ENU. x is east, y is north, z is up.
 * Heading is clockwise from grid north. Pitch is positive looking up. Roll is positive with the right side down.
 */
export function cameraAxes(pose: CameraPose): { right: Vec3; up: Vec3; forward: Vec3 } {
  const heading = (pose.heading * Math.PI) / 180;
  const pitch = (pose.pitch * Math.PI) / 180;
  const roll = (pose.roll * Math.PI) / 180;
  const right0: Vec3 = { x: Math.cos(heading), y: -Math.sin(heading), z: 0 };
  const forward: Vec3 = {
    x: Math.sin(heading) * Math.cos(pitch),
    y: Math.cos(heading) * Math.cos(pitch),
    z: Math.sin(pitch),
  };
  const up0 = cross(right0, forward);
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  return {
    right: addScaled(scaleVec(right0, cos), up0, -sin),
    up: addScaled(scaleVec(right0, sin), up0, cos),
    forward,
  };
}

function scaleVec(v: Vec3, scale: number): Vec3 {
  return { x: v.x * scale, y: v.y * scale, z: v.z * scale };
}

/** Three.js basis. World x is east, y is up, z is minus north. The camera looks down its local -Z. */
export function threeCameraBasis(pose: CameraPose): { right: Vec3; up: Vec3; back: Vec3 } {
  const axes = cameraAxes(pose);
  const right = enuToThree(axes.right);
  const up = enuToThree(axes.up);
  const forward = enuToThree(axes.forward);
  return { right, up, back: { x: -forward.x, y: -forward.y, z: -forward.z } };
}

export function enuToThree(v: Vec3): Vec3 {
  return { x: v.x, y: v.z, z: -v.y };
}

export function verticalFov(fovHDeg: number, width: number, height: number): number {
  if (width <= 0 || height <= 0) return fovHDeg;
  const half = Math.tan(((fovHDeg * Math.PI) / 180) / 2);
  return ((2 * Math.atan((half * height) / width)) * 180) / Math.PI;
}

/** Pinhole projection. Returns null when the point is behind the phone or too close to the lens. */
export function projectEnu(
  enu: Enu,
  pose: CameraPose,
  eyeHeight: number,
  width: number,
  height: number,
  fovH: number,
): ScreenPoint | null {
  if (width <= 0 || height <= 0) return null;
  const rel: Vec3 = { x: enu.e, y: enu.n, z: enu.u - eyeHeight };
  const axes = cameraAxes(pose);
  const x = dot(rel, axes.right);
  const y = dot(rel, axes.up);
  const z = dot(rel, axes.forward);
  if (z <= 0.2) return null;
  const focal = width / 2 / Math.tan(((fovH * Math.PI) / 180) / 2);
  return { x: width / 2 + (x / z) * focal, y: height / 2 - (y / z) * focal, depth: z };
}

export function projectLocal(
  point: { e: number; n: number; u: number },
  user: { e: number; n: number },
  pose: CameraPose,
  width: number,
  height: number,
  fovH: number,
): ScreenPoint | null {
  return projectEnu(
    { e: point.e - user.e, n: point.n - user.n, u: point.u },
    pose,
    EYE_HEIGHT_M,
    width,
    height,
    fovH,
  );
}

/**
 * Drag moves the drawing across the ground. The returned east/north is added to the user position
 * so the pipes follow the finger. Heading is the heading on screen.
 */
export function nudgeFromDrag(
  dxPx: number,
  dyPx: number,
  headingDeg: number,
  fovH: number,
  viewWidth: number,
  rangeM = 20,
): { e: number; n: number } {
  if (viewWidth <= 0) return { e: 0, n: 0 };
  const focal = viewWidth / 2 / Math.tan(((fovH * Math.PI) / 180) / 2);
  const metresPerPx = rangeM / focal;
  const shiftRight = dxPx * metresPerPx;
  const shiftForward = -dyPx * metresPerPx;
  const heading = (headingDeg * Math.PI) / 180;
  const rightE = Math.cos(heading);
  const rightN = -Math.sin(heading);
  const fwdE = Math.sin(heading);
  const fwdN = Math.cos(heading);
  return {
    e: -(shiftRight * rightE + shiftForward * fwdE),
    n: -(shiftRight * rightN + shiftForward * fwdN),
  };
}

export function poseFromOrientation(reading: OrientationReading): {
  heading: number | null;
  pitch: number;
  roll: number;
  compass: boolean;
} {
  const beta = reading.beta ?? 90;
  const gamma = reading.gamma ?? 0;
  const pitch = 90 - beta;
  const roll = gamma;
  const webkit = reading.webkitCompassHeading;
  if (typeof webkit === 'number' && Number.isFinite(webkit)) {
    const accuracy = reading.webkitCompassAccuracy;
    return { heading: wrap360(webkit), pitch, roll, compass: accuracy == null || accuracy >= 0 };
  }
  if (reading.absolute && typeof reading.alpha === 'number' && Number.isFinite(reading.alpha)) {
    const screen = reading.screenAngle ?? 0;
    return { heading: wrap360(360 - reading.alpha + screen), pitch, roll, compass: true };
  }
  return { heading: null, pitch, roll, compass: false };
}

export function averageGps(samples: GpsSample[]): { latitude: number; longitude: number; accuracy: number; samples: number } | null {
  const good = samples.filter((sample) => Number.isFinite(sample.latitude) && Number.isFinite(sample.longitude));
  if (good.length === 0) return null;
  let weightSum = 0;
  let latitude = 0;
  let longitude = 0;
  let best = Infinity;
  for (const sample of good) {
    const accuracy = sample.accuracy != null && sample.accuracy > 0 ? sample.accuracy : 8;
    const weight = 1 / (accuracy * accuracy);
    weightSum += weight;
    latitude += sample.latitude * weight;
    longitude += sample.longitude * weight;
    best = Math.min(best, accuracy);
  }
  return {
    latitude: latitude / weightSum,
    longitude: longitude / weightSum,
    accuracy: Number.isFinite(best) ? best : 8,
    samples: good.length,
  };
}

export function makeStand(
  point: KnownPoint,
  gpsE: number,
  gpsN: number,
  accuracy: number,
  samples: number,
  at: number,
): StandFix {
  return {
    pointId: point.id,
    label: point.label,
    offsetE: point.e - gpsE,
    offsetN: point.n - gpsN,
    anchorE: point.e,
    anchorN: point.n,
    accuracy,
    at,
    samples,
  };
}

/** Heading added to the compass so the chosen point sits on the vertical crosshair. */
export function aimHeadingOffset(
  userE: number,
  userN: number,
  targetE: number,
  targetN: number,
  compass: number,
): number | null {
  const east = targetE - userE;
  const north = targetN - userN;
  if (Math.hypot(east, north) < 0.4) return null;
  return wrapSigned(bearingDeg(east, north) - compass);
}

export function pairHeadingOffset(
  anchorE: number,
  anchorN: number,
  gpsE: number,
  gpsN: number,
  stand: Pick<StandFix, 'offsetE' | 'offsetN'>,
  designE: number,
  designN: number,
): { headingOffset: number; designMetres: number; gpsMetres: number } | null {
  const translatedE = gpsE + stand.offsetE;
  const translatedN = gpsN + stand.offsetN;
  const gpsEast = translatedE - anchorE;
  const gpsNorth = translatedN - anchorN;
  const designEast = designE - anchorE;
  const designNorth = designN - anchorN;
  const gpsMetres = Math.hypot(gpsEast, gpsNorth);
  const designMetres = Math.hypot(designEast, designNorth);
  if (gpsMetres < 0.5 || designMetres < 0.5) return null;
  return {
    headingOffset: wrapSigned(bearingDeg(designEast, designNorth) - bearingDeg(gpsEast, gpsNorth)),
    designMetres,
    gpsMetres,
  };
}

export function headingSource(cal: ArCalibration): { kind: 'aim' | 'pair'; offset: number; label: string; at: number } | null {
  const aimAt = cal.aim?.at ?? 0;
  const pairAt = cal.pair?.at ?? 0;
  if (cal.pair && pairAt >= aimAt) {
    return { kind: 'pair', offset: cal.pair.headingOffset, label: cal.pair.label, at: cal.pair.at };
  }
  if (cal.aim) return { kind: 'aim', offset: cal.aim.headingOffset, label: cal.aim.label, at: cal.aim.at };
  if (cal.pair) return { kind: 'pair', offset: cal.pair.headingOffset, label: cal.pair.label, at: cal.pair.at };
  return null;
}

export type AutoShift = { offsetE: number; offsetN: number; headingOffset: number };

/** A stand, an aim, or a finger nudge wins over the camera's own line-up. */
export function manualLocks(cal: ArCalibration): boolean {
  return Boolean(cal.stand || cal.aim || cal.pair || Math.hypot(cal.nudgeE, cal.nudgeN) > 0.2 || Math.abs(cal.headingNudge) > 0.5);
}

export function viewHeading(compass: number | null, cal: ArCalibration, auto?: AutoShift | null): number {
  const source = headingSource(cal);
  const autoHeading = !manualLocks(cal) && auto ? auto.headingOffset : 0;
  return wrap360((compass ?? 0) + (source?.offset ?? 0) + cal.headingNudge + autoHeading);
}

/** GPS local metres, then the stand offset, then a rotation about the first point, then the finger nudge. */
export function placeUser(gpsE: number, gpsN: number, cal: ArCalibration, auto?: AutoShift | null, trustPosition = false): { e: number; n: number } {
  if (trustPosition) return { e: gpsE, n: gpsN };
  let east = gpsE;
  let north = gpsN;
  if (cal.stand) {
    east += cal.stand.offsetE;
    north += cal.stand.offsetN;
    if (cal.pair) {
      const shifted = rotateClockwise(east - cal.stand.anchorE, north - cal.stand.anchorN, cal.pair.headingOffset);
      east = cal.stand.anchorE + shifted.e;
      north = cal.stand.anchorN + shifted.n;
    }
  } else if (auto && !manualLocks(cal)) {
    east += auto.offsetE;
    north += auto.offsetN;
  }
  return {
    e: east + clamp(cal.nudgeE, -NUDGE_LIMIT_M, NUDGE_LIMIT_M),
    n: north + clamp(cal.nudgeN, -NUDGE_LIMIT_M, NUDGE_LIMIT_M),
  };
}

export function badgeText(cal: ArCalibration, now: number): string | null {
  if (cal.stand) return `Calibrated on ${cal.stand.label} · ${referenceAge(cal.stand.at, now)}`;
  if (cal.pair) return `Calibrated on ${cal.pair.label} · ${referenceAge(cal.pair.at, now)}`;
  if (cal.aim) return `Aimed at ${cal.aim.label} · ${referenceAge(cal.aim.at, now)}`;
  return null;
}

export function headingLine(cal: ArCalibration, now: number): string | null {
  if (!cal.stand) return null;
  const source = headingSource(cal);
  if (!source) return null;
  const verb = source.kind === 'pair' ? 'Second stand' : 'Heading';
  return `${verb} ${source.label} · ${referenceAge(source.at, now)}`;
}

export function clearLineUp(cal: ArCalibration): ArCalibration {
  return { ...cal, stand: null, aim: null, pair: null };
}

export function orderKnownPoints(points: KnownPoint[], user: { e: number; n: number } | null): KnownPoint[] {
  return points.slice().sort((a, b) => {
    if (!user) return a.label.localeCompare(b.label);
    return horizontalDistance(a, user) - horizontalDistance(b, user) || a.label.localeCompare(b.label);
  });
}

export function buildArNetwork(
  structures: StructureRow[],
  pipes: PipeRow[],
  lines: SurveyLine[],
  marks: SurveyMark[],
): ArNetwork {
  const groups = new Map(lines.map((line) => [line.id, line.group]));
  const byId = new Map(structures.map((row) => [row.id, row]));
  const pits: ArPit[] = [];
  const points: KnownPoint[] = [];
  for (const row of structures) {
    if (row.e == null || row.n == null) continue;
    const kind = pitKind(row);
    const shape = kind === 'manhole' ? 'round' : 'box';
    const label = `Pit ${row.id}`;
    pits.push({
      id: row.id,
      label,
      e: row.e,
      n: row.n,
      depth: designDepth(row),
      shape,
      size: footprintMetres(row.size, shape),
    });
    points.push({
      id: row.id,
      label,
      detail: [row.type, row.size].filter(Boolean).join(' · '),
      e: row.e,
      n: row.n,
      kind: 'pit',
    });
  }
  for (const mark of marks) {
    const label = mark.name.trim() || 'Mark';
    pits.push({ id: mark.id, label, e: mark.e, n: mark.n, depth: null, shape: 'round', size: 0.3 });
    points.push({ id: mark.id, label, detail: 'Survey mark', e: mark.e, n: mark.n, kind: 'mark' });
  }
  const runs: ArRun[] = [];
  for (const pipe of pipes) {
    const from = byId.get(pipe.from);
    const to = byId.get(pipe.to);
    if (from?.e == null || from.n == null || to?.e == null || to.n == null) continue;
    if (from.e === to.e && from.n === to.n) continue;
    const fromDepth = designDepth(from);
    const toDepth = designDepth(to);
    const depths = [fromDepth, toDepth].filter((depth): depth is number => depth != null);
    const depth = depths.length > 0 ? depths.reduce((sum, value) => sum + value, 0) / depths.length : null;
    const invert = from.invert ?? to.invert ?? null;
    const group = groups.get(pipe.line) ?? 'stormwater';
    const colour = pipeColour(group);
    runs.push({
      id: pipe.id,
      line: pipe.line,
      group,
      css: colour.css,
      hex: colour.hex,
      label: runCallout(pipe, invert, depth),
      e1: from.e,
      n1: from.n,
      d1: fromDepth ?? 0,
      e2: to.e,
      n2: to.n,
      d2: toDepth ?? 0,
      radius: pipeRadius(pipe.diameter),
    });
  }
  return { pits, runs, points };
}

export type OverlayPin = { kind: 'pin'; x: number; y: number; text: string; tone: 'near' | 'far' };
export type OverlayCallout = { kind: 'callout'; x: number; y: number; text: string };
export type OverlayFoot = { kind: 'foot'; points: { x: number; y: number }[] };
export type OverlayRun = { kind: 'run'; x1: number; y1: number; x2: number; y2: number; colour: string; width: number };
export type OverlayItem = OverlayPin | OverlayCallout | OverlayFoot | OverlayRun;

const PIN_LIMIT = 4;
const CALLOUT_LIMIT = 4;
const FOOT_RANGE_M = 22;
const CALLOUT_RANGE_M = 18;

export function collectOverlay(
  network: ArNetwork,
  user: { e: number; n: number },
  project: (e: number, n: number, u: number) => ScreenPoint | null,
  width: number,
  height: number,
  calibratedId: string | null,
  drawRuns = false,
): OverlayItem[] {
  const ranked = network.pits
    .map((pit) => ({ pit, metres: horizontalDistance(pit, user) }))
    .filter((item) => item.metres <= MAX_RANGE_M && item.metres > 0.4)
    .sort((a, b) => a.metres - b.metres);
  const nearest = ranked[0]?.pit.id ?? null;
  const items: OverlayItem[] = [];
  const placedPins: { x: number; y: number }[] = [];
  let pins = 0;
  for (const item of ranked) {
    if (item.metres <= FOOT_RANGE_M) {
      const corners = footprintPoints(item.pit);
      const projected = corners.map((corner) => project(corner.e, corner.n, 0));
      if (projected.every((point): point is ScreenPoint => point != null)) {
        items.push({ kind: 'foot', points: projected.map((point) => ({ x: point.x, y: point.y })) });
      }
    }
    if (pins >= PIN_LIMIT) continue;
    const screen = project(item.pit.e, item.pit.n, 0);
    if (!screen || screen.x < -80 || screen.x > width + 80 || screen.y < -80 || screen.y > height + 40) continue;
    if (placedPins.some((pin) => Math.hypot(pin.x - screen.x, pin.y - screen.y) < 46)) continue;
    placedPins.push(screen);
    const tone = item.pit.id === calibratedId || item.pit.id === nearest ? 'near' : 'far';
    items.push({
      kind: 'pin',
      x: screen.x,
      y: screen.y,
      text: `${item.pit.label} · ${distanceLabel(item.metres)}`,
      tone,
    });
    pins += 1;
  }
  if (drawRuns) {
    for (const run of network.runs) {
      const near = Math.min(horizontalDistance({ e: run.e1, n: run.n1 }, user), horizontalDistance({ e: run.e2, n: run.n2 }, user));
      if (near > MAX_RANGE_M) continue;
      const a = project(run.e1, run.n1, -run.d1);
      const b = project(run.e2, run.n2, -run.d2);
      if (!a || !b) continue;
      items.push({
        kind: 'run',
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        colour: run.css,
        width: Math.max(4, Math.min(18, 140 / Math.max(near, 4))),
      });
    }
  }
  const runs = network.runs
    .map((run) => {
      const midE = (run.e1 + run.e2) / 2;
      const midN = (run.n1 + run.n2) / 2;
      const midD = (run.d1 + run.d2) / 2;
      return { run, metres: horizontalDistance({ e: midE, n: midN }, user), midE, midN, midD };
    })
    .filter((item) => item.run.label && item.metres <= CALLOUT_RANGE_M)
    .sort((a, b) => a.metres - b.metres);
  const placedCallouts: { x: number; y: number }[] = [];
  for (const item of runs) {
    if (placedCallouts.length >= CALLOUT_LIMIT) break;
    const screen = project(item.midE, item.midN, -item.midD);
    if (!screen || screen.x < 8 || screen.x > width - 8 || screen.y < 70 || screen.y > height - 90) continue;
    if (placedCallouts.some((mark) => Math.hypot(mark.x - screen.x, mark.y - screen.y) < 48)) continue;
    placedCallouts.push(screen);
    items.push({ kind: 'callout', x: screen.x, y: screen.y, text: item.run.label });
  }
  return items;
}

function footprintPoints(pit: ArPit): { e: number; n: number }[] {
  const half = pit.size / 2;
  if (pit.shape === 'box') {
    return [
      { e: pit.e - half, n: pit.n - half },
      { e: pit.e + half, n: pit.n - half },
      { e: pit.e + half, n: pit.n + half },
      { e: pit.e - half, n: pit.n + half },
    ];
  }
  const points: { e: number; n: number }[] = [];
  const count = 14;
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    points.push({ e: pit.e + Math.cos(angle) * half, n: pit.n + Math.sin(angle) * half });
  }
  return points;
}

export function parseMarkCoordinates(easting: string, northing: string): { e: number; n: number } | null {
  const e = Number(easting.trim());
  const n = Number(northing.trim());
  if (!Number.isFinite(e) || !Number.isFinite(n)) return null;
  return toLocal(e, n);
}

export function calibrationKey(projectId: string): string {
  return `${AR_STORAGE_PREFIX}${projectId}`;
}

export function serialiseCalibration(cal: ArCalibration): string {
  return JSON.stringify({ v: 1, ...normaliseCalibration(cal) });
}

export function parseCalibration(raw: string | null): ArCalibration {
  if (!raw) return emptyCalibration();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return emptyCalibration();
    return normaliseCalibration(parsed as Partial<ArCalibration>);
  } catch {
    return emptyCalibration();
  }
}

export function loadArCalibration(projectId: string, store: KeyValueStore | null = browserStore()): ArCalibration {
  if (!store) return emptyCalibration();
  try {
    return parseCalibration(store.getItem(calibrationKey(projectId)));
  } catch {
    return emptyCalibration();
  }
}

export function saveArCalibration(projectId: string, cal: ArCalibration, store: KeyValueStore | null = browserStore()): void {
  if (!store) return;
  try {
    store.setItem(calibrationKey(projectId), serialiseCalibration(cal));
  } catch {
    // A full phone keeps the line-up for this visit only.
  }
}

export function browserStore(): KeyValueStore | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function readArDemo(): ArDemo | null {
  if (typeof window === 'undefined') return null;
  const raw = (window as Window & { __FFH_AR_DEMO__?: unknown }).__FFH_AR_DEMO__;
  if (!raw || typeof raw !== 'object') return null;
  const demo = raw as Partial<ArDemo>;
  if (demo.camera !== 'simulated') return null;
  if (!Number.isFinite(demo.latitude) || !Number.isFinite(demo.longitude)) return null;
  return {
    camera: 'simulated',
    latitude: demo.latitude as number,
    longitude: demo.longitude as number,
    accuracy: finite(demo.accuracy, 4) ?? 4,
    heading: finite(demo.heading, 0) ?? 0,
    pitch: finite(demo.pitch, -12) ?? -12,
    roll: finite(demo.roll, 0) ?? 0,
    compass: demo.compass !== false,
    backdrop: typeof demo.backdrop === 'string' ? demo.backdrop : undefined,
    previewStandId: typeof demo.previewStandId === 'string' ? demo.previewStandId : undefined,
  };
}

export function seedDemoStand(cal: ArCalibration, demo: ArDemo | null, points: KnownPoint[]): ArCalibration {
  if (!demo?.previewStandId || cal.stand) return cal;
  const point = points.find((item) => item.id === demo.previewStandId);
  if (!point) return cal;
  return {
    ...cal,
    stand: {
      pointId: point.id,
      label: point.label,
      offsetE: 0,
      offsetN: 0,
      anchorE: point.e,
      anchorN: point.n,
      accuracy: demo.accuracy,
      at: Date.now(),
      samples: 10,
    },
  };
}

function normaliseCalibration(value: Partial<ArCalibration>): ArCalibration {
  return {
    stand: asStand(value.stand),
    aim: asAim(value.aim),
    pair: asPair(value.pair),
    nudgeE: clamp(finite(value.nudgeE, 0) ?? 0, -NUDGE_LIMIT_M, NUDGE_LIMIT_M),
    nudgeN: clamp(finite(value.nudgeN, 0) ?? 0, -NUDGE_LIMIT_M, NUDGE_LIMIT_M),
    headingNudge: wrapSigned(finite(value.headingNudge, 0) ?? 0),
    fovH: clamp(finite(value.fovH, DEFAULT_FOV_H) ?? DEFAULT_FOV_H, 40, 90),
    marks: asMarks(value.marks),
    autoAlign: value.autoAlign !== false,
  };
}

function asStand(value: unknown): StandFix | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<StandFix>;
  if (typeof row.pointId !== 'string' || typeof row.label !== 'string') return null;
  const offsetE = finite(row.offsetE, null);
  const offsetN = finite(row.offsetN, null);
  const anchorE = finite(row.anchorE, null);
  const anchorN = finite(row.anchorN, null);
  if (offsetE == null || offsetN == null || anchorE == null || anchorN == null) return null;
  return {
    pointId: row.pointId,
    label: row.label.slice(0, 80),
    offsetE,
    offsetN,
    anchorE,
    anchorN,
    accuracy: finite(row.accuracy, 8) ?? 8,
    at: finite(row.at, Date.now()) ?? Date.now(),
    samples: Math.max(1, Math.round(finite(row.samples, 1) ?? 1)),
  };
}

function asAim(value: unknown): AimFix | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<AimFix>;
  if (typeof row.pointId !== 'string' || typeof row.label !== 'string') return null;
  const headingOffset = finite(row.headingOffset, null);
  if (headingOffset == null) return null;
  return {
    pointId: row.pointId,
    label: row.label.slice(0, 80),
    headingOffset: wrapSigned(headingOffset),
    at: finite(row.at, Date.now()) ?? Date.now(),
  };
}

function asPair(value: unknown): PairFix | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<PairFix>;
  if (typeof row.pointId !== 'string' || typeof row.label !== 'string') return null;
  const headingOffset = finite(row.headingOffset, null);
  if (headingOffset == null) return null;
  return {
    pointId: row.pointId,
    label: row.label.slice(0, 80),
    headingOffset: wrapSigned(headingOffset),
    at: finite(row.at, Date.now()) ?? Date.now(),
    samples: Math.max(1, Math.round(finite(row.samples, 1) ?? 1)),
    designMetres: finite(row.designMetres, 0) ?? 0,
    gpsMetres: finite(row.gpsMetres, 0) ?? 0,
  };
}

function asMarks(value: unknown): SurveyMark[] {
  if (!Array.isArray(value)) return [];
  const marks: SurveyMark[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Partial<SurveyMark>;
    if (typeof row.id !== 'string' || typeof row.name !== 'string') continue;
    const e = finite(row.e, null);
    const n = finite(row.n, null);
    if (e == null || n == null) continue;
    marks.push({ id: row.id.slice(0, 40), name: row.name.trim().slice(0, 40) || 'Mark', e, n });
    if (marks.length >= MARK_LIMIT) break;
  }
  return marks;
}

function finite(value: unknown, fallback: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
