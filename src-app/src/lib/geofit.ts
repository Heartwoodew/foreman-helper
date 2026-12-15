import controlsFile from '../../../data/plan-controls.json' with { type: 'json' };
import { wgsToLocal } from './mga.ts';
import { PHONE_ACCURACY_M, placeForPhoto } from './photolocate.ts';
import { planMetres, setoutFarFromPlan, type PlanFlag } from './planframe.ts';
import { GREENBANK_PROJECT_ID } from './projects.ts';
import type { PhotoMeta, PlanTransform } from './state.ts';
import { surveyBook, type StructureRow, type SurveyLine } from './survey.ts';

/** A rigid fit needs two pits. Scale is only tried once a third pit agrees. */
export const MIN_CONTROL_POINTS = 2;
export const FIELD_CONTROL_ACCURACY_M = 0.5;
/** Phone GPS is about 3–5 m. A residual past this, or past 2.5× the reported accuracy, is an outlier. */
export const OUTLIER_FLOOR_M = 8;
/** A fitted scale outside this band is a bad setout length, not a plan scale, so it stays at 1. */
export const SCALE_BAND = { min: 0.97, max: 1.03 };

export const PLAN_FIT_NOTE = 'GPS fit of this plan. The surveyed setout is unchanged.';

type ControlFile = {
  note: string;
  accuracy: number;
  points: { pitId: string; e: number; n: number }[];
};

const controls = controlsFile as ControlFile;

export type ControlPoint = {
  id: string;
  pitId: string;
  drawing: string;
  /** Surveyed setout, the plan's coordinate before this fit. */
  fromE: number;
  fromN: number;
  /** Photo GPS, or a tower-tied field position, in the same local metres. */
  toE: number;
  toN: number;
  accuracy: number;
  kind: 'field' | 'photo';
};

export type FitPoint = ControlPoint & {
  residual: number;
  outlier: boolean;
  used: boolean;
};

export type DrawingFit = {
  drawing: string;
  ready: boolean;
  transform: PlanTransform | null;
  points: FitPoint[];
  rms: number;
  usedScale: boolean;
  /** Scale the similarity would have used, when it was left off. */
  scaleLeftOff: number | null;
  note: string;
};

export type FlagShift = PlanFlag & { after: number; drawing: string };

type Weighted = { x: number; y: number; X: number; Y: number; w: number };

/** A photo's ground position. Lat/lon is reprojected with the live calibration. The stored local point is only a fallback. */
export function photoGround(meta: PhotoMeta): { e: number; n: number } {
  if (meta.latitude != null && meta.longitude != null && Number.isFinite(meta.latitude) && Number.isFinite(meta.longitude)) {
    return wgsToLocal(meta.latitude, meta.longitude);
  }
  return { e: meta.fix?.localE ?? 0, n: meta.fix?.localN ?? 0 };
}

/** Stormwater long sections share one plan. Other networks keep their own sheet. */
export function drawingOf(lineId: string, lines: SurveyLine[]): string {
  const group = lines.find((line) => line.id === lineId)?.group;
  if (group === 'sewer') return 'sewer-plan';
  if (group === 'water') return 'water-plan';
  if (group === 'esc') return 'esc-plan';
  if (group === 'catchment') return 'catchment-major';
  return 'stormwater-layout';
}

export function applyPlanTransform(transform: PlanTransform, e: number, n: number): { e: number; n: number } {
  const rad = (transform.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const scale = transform.scale > 0 ? transform.scale : 1;
  return {
    e: transform.tx + scale * (cos * e - sin * n),
    n: transform.ty + scale * (sin * e + cos * n),
  };
}

/**
 * Confirmed pit tags, plus the tower-tied 1/1J and 2/1J positions.
 * The from-side is the long-section setout. The to-side is the ground:
 * a field point, or a photo's lat/lon through the site calibration.
 * Weight is 1 / accuracy². A phone that does not report accuracy is treated as ±4 m.
 *
 * 1/1J and 2/1J are 25.9 m apart on the setout and 16.8 m apart on the ground,
 * and the bearing between them is about 30° off. That is a setout mismatch, not
 * a second calibration. The fit is how the whole network is drawn.
 */
export function collectControlPoints(photoMeta: Record<string, PhotoMeta>, projectId: string): ControlPoint[] {
  if (projectId !== GREENBANK_PROJECT_ID) return [];
  const book = surveyBook();
  const byId = new Map(book.structures.map((row) => [row.id, row]));
  const points: ControlPoint[] = [];

  for (const field of controls.points) {
    const row = byId.get(field.pitId);
    if (!row || row.e == null || row.n == null) continue;
    const accuracy = controls.accuracy > 0 ? controls.accuracy : FIELD_CONTROL_ACCURACY_M;
    points.push({
      id: `field:${field.pitId}`,
      pitId: field.pitId,
      drawing: drawingOf(row.line, book.lines),
      fromE: row.e,
      fromN: row.n,
      toE: field.e,
      toN: field.n,
      accuracy,
      kind: 'field',
    });
  }

  for (const [photoId, meta] of Object.entries(photoMeta)) {
    if (meta.projectId !== projectId || !meta.fix || meta.geoSource === 'none') continue;
    if (meta.fix.choice !== 'confirmed' || meta.fix.confirmed?.kind !== 'pit' || !meta.fix.confirmed.pitId) continue;
    const row = byId.get(meta.fix.confirmed.pitId);
    if (!row || row.e == null || row.n == null) continue;
    const place = placeForPhoto(meta, book.structures, book.pipes);
    if (!place.match || place.match.kind !== 'pit' || place.match.pitId !== row.id) continue;
    const reported = meta.fix.accuracy;
    const accuracy = reported != null && reported > 0 ? reported : PHONE_ACCURACY_M;
    const ground = photoGround(meta);
    points.push({
      id: `photo:${photoId}`,
      pitId: row.id,
      drawing: drawingOf(row.line, book.lines),
      fromE: row.e,
      fromN: row.n,
      toE: ground.e,
      toN: ground.n,
      accuracy,
      kind: 'photo',
    });
  }

  return points;
}

export function proposePlanFits(photoMeta: Record<string, PhotoMeta>, projectId: string): DrawingFit[] {
  const points = collectControlPoints(photoMeta, projectId);
  const drawings = [...new Set(points.map((point) => point.drawing))].sort();
  return drawings.map((drawing) => fitDrawing(drawing, points.filter((point) => point.drawing === drawing)));
}

export function readyTransforms(fits: DrawingFit[]): Record<string, PlanTransform> {
  const out: Record<string, PlanTransform> = {};
  for (const fit of fits) {
    if (fit.ready && fit.transform) out[fit.drawing] = fit.transform;
  }
  return out;
}

/**
 * Move a copy of the drawn pits by an accepted fit.
 * The fit is applied to the position already on the map, not the raw setout.
 * A typed easting or northing, and the 1/1J–2/1J field correction, both win.
 * The stormwater book is not written.
 */
export function applyAcceptedFits(
  drawn: StructureRow[],
  book: StructureRow[],
  fits: Record<string, PlanTransform>,
  edits?: Record<string, Record<string, string>>,
  from: 'setout' | 'drawn' = 'setout',
): StructureRow[] {
  if (Object.keys(fits).length === 0) return drawn;
  const survey = new Map(book.map((row) => [row.id, row]));
  const lines = surveyBook().lines;
  return drawn.map((row) => {
    if (row.correction) return row;
    const edited = edits?.[row.id];
    if (edited && ('e' in edited || 'n' in edited)) return row;
    if (from === 'drawn' && row.planFit) return row;
    const source = survey.get(row.id);
    const originE = from === 'setout' ? source?.e : row.e;
    const originN = from === 'setout' ? source?.n : row.n;
    if (!source || originE == null || originN == null) return row;
    const transform = fits[drawingOf(source.line, lines)];
    if (!transform) return row;
    const moved = applyPlanTransform(transform, originE, originN);
    if (Math.hypot(moved.e - originE, moved.n - originN) < 0.05) return row;
    return { ...row, e: moved.e, n: moved.n, planFit: { note: PLAN_FIT_NOTE } };
  });
}

/** True when this transform was solved from the long-section setout, not from coordinates that were already corrected. */
export function fitActsOnSetout(transform: PlanTransform, book: StructureRow[]): boolean {
  const row = book.find((item) => item.id === '1/1J');
  const field = controls.points.find((item) => item.pitId === '1/1J');
  if (!row || row.e == null || row.n == null || !field) return false;
  const moved = applyPlanTransform(transform, row.e, row.n);
  return Math.hypot(moved.e - field.e, moved.n - field.n) < 12;
}

/**
 * One fit, applied once, from the setout.
 * A saved fit replaces the seeded one. It is not applied on top of it.
 * A saved fit that was solved on the already-drawn coordinates is applied to those coordinates only.
 */
export function structuresOnGround(
  drawn: StructureRow[],
  book: StructureRow[],
  accepted: Record<string, PlanTransform>,
  proposal: DrawingFit[],
  edits?: Record<string, Record<string, string>>,
): StructureRow[] {
  const seeded = readyTransforms(proposal);
  const drawing = Object.keys({ ...seeded, ...accepted })[0];
  const saved = drawing ? accepted[drawing] : undefined;
  if (!saved) return applyAcceptedFits(drawn, book, seeded, edits, 'setout');
  if (fitActsOnSetout(saved, book)) return applyAcceptedFits(drawn, book, { [drawing as string]: saved }, edits, 'setout');
  return applyAcceptedFits(drawn, book, { [drawing as string]: saved }, edits, 'drawn');
}

/** How far each flagged pit sits from the plan pixel, before the fit and after it. */
export function flaggedAfterFit(fit: DrawingFit | undefined): FlagShift[] {
  const book = surveyBook();
  const flags = setoutFarFromPlan(book.structures);
  const byId = new Map(book.structures.map((row) => [row.id, row]));
  return flags.map((flag) => {
    const row = byId.get(flag.id);
    const drawing = row ? drawingOf(row.line, book.lines) : '';
    const plan = planMetres(flag.id);
    if (!fit?.ready || !fit.transform || !row || row.e == null || row.n == null || !plan || drawing !== fit.drawing) {
      return { ...flag, after: flag.metres, drawing };
    }
    const moved = applyPlanTransform(fit.transform, row.e, row.n);
    return { ...flag, after: Math.hypot(moved.e - plan.e, moved.n - plan.n), drawing };
  });
}

export function movedGhosts(
  solid: { id: string; e: number | null; n: number | null }[],
  ghost: { id: string; e: number | null; n: number | null }[],
): { id: string; e: number; n: number }[] {
  const byId = new Map(ghost.map((row) => [row.id, row]));
  const marks: { id: string; e: number; n: number }[] = [];
  for (const row of solid) {
    const other = byId.get(row.id);
    if (row.e == null || row.n == null || other?.e == null || other.n == null) continue;
    if (Math.hypot(row.e - other.e, row.n - other.n) < 0.05) continue;
    marks.push({ id: row.id, e: other.e, n: other.n });
  }
  return marks;
}

function fitDrawing(drawing: string, points: ControlPoint[]): DrawingFit {
  if (points.length < MIN_CONTROL_POINTS) {
    return {
      drawing,
      ready: false,
      transform: null,
      points: points.map((point) => ({ ...point, residual: Number.NaN, outlier: false, used: false })),
      rms: Number.NaN,
      usedScale: false,
      scaleLeftOff: null,
      note: `Need at least ${MIN_CONTROL_POINTS} control points on this plan. Phone GPS is about 3–5 m, so one photo is not enough.`,
    };
  }

  let active = points.slice();
  let transform = solve(active, false);
  let scaleLeftOff: number | null = null;
  for (let pass = 0; pass < 4; pass += 1) {
    const scaled = active.length >= 3 ? solve(active, true) : null;
    const scaleOk = scaled != null && scaled.scale >= SCALE_BAND.min && scaled.scale <= SCALE_BAND.max;
    if (scaled && !scaleOk) scaleLeftOff = scaled.scale;
    transform = scaleOk && scaled ? scaled : solve(active, false);
    const residuals = active.map((point) => ({ point, residual: residualOf(transform, point) }));
    residuals.sort((left, right) => right.residual - left.residual);
    const worst = residuals[0];
    if (!worst || worst.residual <= outlierLimit(worst.point.accuracy)) break;
    if (active.length - 1 < MIN_CONTROL_POINTS) break;
    active = active.filter((point) => point.id !== worst.point.id);
  }

  const used = new Set(active.map((point) => point.id));
  const scored = points.map((point) => {
    const residual = residualOf(transform, point);
    const outlier = !used.has(point.id) || residual > outlierLimit(point.accuracy);
    return { ...point, residual, outlier, used: used.has(point.id) && !outlier };
  });
  const kept = scored.filter((point) => point.used);
  const alreadyDrawn =
    kept.length >= MIN_CONTROL_POINTS &&
    kept.every((point) => Math.hypot(point.fromE - point.toE, point.fromN - point.toN) < 0.05);
  const ready = !alreadyDrawn && kept.length >= MIN_CONTROL_POINTS;
  const rms = ready ? Math.sqrt(kept.reduce((sum, point) => sum + point.residual ** 2, 0) / kept.length) : alreadyDrawn ? 0 : Number.NaN;
  const usedScale = ready && Math.abs(transform.scale - 1) > 0.0001;
  return {
    drawing,
    ready,
    transform: ready ? transform : null,
    points: scored,
    rms,
    usedScale,
    scaleLeftOff,
    note: alreadyDrawn
      ? 'These pits are already drawn at the field positions, so the pipes stay on the stormwater plan.'
      : fitNote(kept, transform, usedScale, scaleLeftOff, ready),
  };
}

function fitNote(
  kept: FitPoint[],
  transform: PlanTransform,
  usedScale: boolean,
  scaleLeftOff: number | null,
  ready: boolean,
): string {
  if (!ready) return 'Not enough points left after outliers. The fit is not applied.';
  const turn = `${transform.rotation >= 0 ? '+' : ''}${transform.rotation.toFixed(1)}°`;
  const parts = [`Rotation ${turn}`, usedScale ? `scale ${transform.scale.toFixed(3)}` : 'scale 1'];
  if (kept.length === 2) {
    const spanFrom = Math.hypot(kept[0]!.fromE - kept[1]!.fromE, kept[0]!.fromN - kept[1]!.fromN);
    const spanTo = Math.hypot(kept[0]!.toE - kept[1]!.toE, kept[0]!.toN - kept[1]!.toN);
    if (Math.abs(spanFrom - spanTo) > 1) {
      parts.push(
        `the two pits are ${spanFrom.toFixed(1)} m apart on the setout and ${spanTo.toFixed(1)} m apart on the ground`,
      );
    }
  }
  if (scaleLeftOff != null) parts.push(`a scale of ${scaleLeftOff.toFixed(2)} was left off`);
  parts.push(`RMS ${Math.sqrt(kept.reduce((sum, point) => sum + point.residual ** 2, 0) / kept.length).toFixed(1)} m`);
  return parts.join('. ') + '.';
}

function outlierLimit(accuracy: number): number {
  return Math.max(OUTLIER_FLOOR_M, 2.5 * (accuracy > 0 ? accuracy : PHONE_ACCURACY_M));
}

function residualOf(transform: PlanTransform, point: ControlPoint): number {
  const moved = applyPlanTransform(transform, point.fromE, point.fromN);
  return Math.hypot(moved.e - point.toE, moved.n - point.toN);
}

function solve(points: ControlPoint[], withScale: boolean): PlanTransform {
  const weighted: Weighted[] = points.map((point) => ({
    x: point.fromE,
    y: point.fromN,
    X: point.toE,
    Y: point.toN,
    w: 1 / (point.accuracy > 0 ? point.accuracy : PHONE_ACCURACY_M) ** 2,
  }));
  return helmert(weighted, withScale);
}

/** Weighted 2D Helmert. Rotation is counterclockwise from grid east. */
export function helmert(points: Weighted[], withScale: boolean): PlanTransform {
  let weight = 0;
  let cx = 0;
  let cy = 0;
  let cX = 0;
  let cY = 0;
  for (const point of points) {
    weight += point.w;
    cx += point.w * point.x;
    cy += point.w * point.y;
    cX += point.w * point.X;
    cY += point.w * point.Y;
  }
  if (weight <= 0) return { tx: 0, ty: 0, rotation: 0, scale: 1 };
  cx /= weight;
  cy /= weight;
  cX /= weight;
  cY /= weight;
  let a = 0;
  let b = 0;
  let c = 0;
  let d = 0;
  for (const point of points) {
    const x = point.x - cx;
    const y = point.y - cy;
    const X = point.X - cX;
    const Y = point.Y - cY;
    a += point.w * x * X;
    b += point.w * x * Y;
    c += point.w * y * X;
    d += point.w * y * Y;
  }
  const svd = svd2(a, b, c, d);
  let r00 = svd.v00 * svd.u00 + svd.v01 * svd.u01;
  let r01 = svd.v00 * svd.u10 + svd.v01 * svd.u11;
  let r10 = svd.v10 * svd.u00 + svd.v11 * svd.u01;
  let r11 = svd.v10 * svd.u10 + svd.v11 * svd.u11;
  if (r00 * r11 - r01 * r10 < 0) {
    const v01 = -svd.v01;
    const v11 = -svd.v11;
    r00 = svd.v00 * svd.u00 + v01 * svd.u01;
    r01 = svd.v00 * svd.u10 + v01 * svd.u11;
    r10 = svd.v10 * svd.u00 + v11 * svd.u01;
    r11 = svd.v10 * svd.u10 + v11 * svd.u11;
  }
  let scale = 1;
  if (withScale) {
    let num = 0;
    let den = 0;
    for (const point of points) {
      const x = point.x - cx;
      const y = point.y - cy;
      const rx = r00 * x + r01 * y;
      const ry = r10 * x + r11 * y;
      num += point.w * (rx * (point.X - cX) + ry * (point.Y - cY));
      den += point.w * (x * x + y * y);
    }
    scale = den > 1e-9 ? num / den : 1;
    if (!Number.isFinite(scale) || scale <= 0) scale = 1;
  }
  const tx = cX - scale * (r00 * cx + r01 * cy);
  const ty = cY - scale * (r10 * cx + r11 * cy);
  let rotation = (Math.atan2(r10, r00) * 180) / Math.PI;
  if (!Number.isFinite(rotation)) rotation = 0;
  return { tx, ty, rotation, scale };
}

function svd2(a: number, b: number, c: number, d: number) {
  const ata00 = a * a + c * c;
  const ata01 = a * b + c * d;
  const ata11 = b * b + d * d;
  const trace = ata00 + ata11;
  const det = ata00 * ata11 - ata01 * ata01;
  const disc = Math.sqrt(Math.max(0, (trace * trace) / 4 - det));
  const l1 = trace / 2 + disc;
  const l2 = trace / 2 - disc;
  const s0 = Math.sqrt(Math.max(0, l1));
  const s1 = Math.sqrt(Math.max(0, l2));
  const eigen = (lambda: number): [number, number] => {
    if (Math.abs(ata01) > 1e-9) return unit(ata01, lambda - ata00);
    if (Math.abs(ata00 - lambda) <= Math.abs(ata11 - lambda)) return [1, 0];
    return [0, 1];
  };
  const [v00, v10] = eigen(l1);
  let [v01, v11] = eigen(l2);
  const dot = v00 * v01 + v10 * v11;
  v01 -= dot * v00;
  v11 -= dot * v10;
  [v01, v11] = unit(v01, v11);
  const column = (vx: number, vy: number, s: number): [number, number] => {
    if (s < 1e-9) return [1, 0];
    return unit((a * vx + b * vy) / s, (c * vx + d * vy) / s);
  };
  const [u00, u10] = column(v00, v10, s0);
  const [u01, u11] = s1 > 1e-9 ? column(v01, v11, s1) : [-u10, u00];
  return { u00, u10, u01, u11, v00, v10, v01, v11 };
}

function unit(x: number, y: number): [number, number] {
  const length = Math.hypot(x, y);
  if (length < 1e-12) return [1, 0];
  return [x / length, y / length];
}
