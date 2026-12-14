import rows from '../../../data/position-corrections.json' with { type: 'json' };
import { withPlanPositions } from './planframe.ts';
import type { StructureRow } from './survey.ts';

export type PositionCorrection = {
  id: string;
  e: number;
  n: number;
  surveyE: number;
  surveyN: number;
};

type CorrectionFile = {
  source: string;
  structures: PositionCorrection[];
};

const file = rows as CorrectionFile;

/** One note for every pit in this layer. The surveyed setout stays in the stormwater book. */
export const CORRECTION_NOTE = file.source;

export const POSITION_CORRECTIONS: PositionCorrection[] = file.structures;

const byId = new Map(POSITION_CORRECTIONS.map((row) => [row.id, row]));

export function positionCorrection(id: string): PositionCorrection | null {
  return byId.get(id) ?? null;
}

/**
 * Plan and photo matching positions.
 * A coordinate typed into the survey book wins.
 * Otherwise a field correction replaces the drawn easting and northing.
 * The stormwater JSON is not rewritten.
 */
export function withFieldCorrections(
  structures: StructureRow[],
  edits?: Record<string, Record<string, string>>,
): StructureRow[] {
  return structures.map((row) => {
    const edited = edits?.[row.id];
    if (edited && ('e' in edited || 'n' in edited)) return row;
    const correction = byId.get(row.id);
    if (!correction || row.e == null || row.n == null) return row;
    return {
      ...row,
      e: correction.e,
      n: correction.n,
      correction: { note: CORRECTION_NOTE, surveyE: correction.surveyE, surveyN: correction.surveyN },
    };
  });
}

/** Aligned plan position, then the field correction layer. */
export function locatedStructures(
  structures: StructureRow[],
  edits?: Record<string, Record<string, string>>,
): StructureRow[] {
  return withFieldCorrections(withPlanPositions(structures, edits), edits);
}
