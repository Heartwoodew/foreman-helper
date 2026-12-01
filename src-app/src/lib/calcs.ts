import { fail, ok, requirePositive, type CalcResult } from './number.ts';

/**
 * Pipe grade, fall and invert levels.
 * Fall is upstream invert minus downstream invert, so a positive fall drains downstream.
 * Grade (%) = fall / length × 100. Grade 1 in X = length / fall.
 * Invert at a chainage measured from the upstream end:
 *   invert = upstream − fall × (chainage / length).
 */
export type GradeValue = {
  lengthM: number;
  fallM: number;
  gradePercent: number;
  /** Null when the pipe is flat. */
  oneInX: number | null;
  mmPerM: number;
  upstreamInvertM: number;
  downstreamInvertM: number;
  chainageM: number | null;
  invertAtChainageM: number | null;
  positiveSlope: boolean;
};

export const GRADE_FORMULA = [
  'Fall (m) = upstream invert − downstream invert',
  'Grade (%) = fall ÷ length × 100',
  'Grade (1 in X) = length ÷ fall',
  'Millimetres per metre = fall ÷ length × 1000',
  'Invert at chainage = upstream invert − fall × (chainage ÷ length)',
];

function finishGrade(
  upstream: number,
  downstream: number,
  lengthM: number,
  chainageM: number | null,
): CalcResult<GradeValue> {
  const lengthError = requirePositive(lengthM, 'Length');
  if (lengthError) return fail(lengthError);
  if (chainageM !== null && (chainageM < 0 || chainageM > lengthM)) {
    return fail('Chainage has to sit between the upstream end and the length of the pipe.');
  }
  const fallM = upstream - downstream;
  const gradePercent = (fallM / lengthM) * 100;
  const mmPerM = (fallM / lengthM) * 1000;
  const oneInX = fallM === 0 ? null : lengthM / fallM;
  const warnings: string[] = [];
  if (fallM < 0) {
    warnings.push('Reverse grade. The downstream invert is higher, so water will pond. TMR requires a positive slope.');
  } else if (fallM === 0) {
    warnings.push('No fall. The inverts are level. Stormwater needs a positive grade.');
  } else if (Math.abs(gradePercent) > 10) {
    warnings.push('Steeper than 10%. Check the drawing — that is unusual for a stormwater line.');
  }
  return ok(
    {
      lengthM,
      fallM,
      gradePercent,
      oneInX,
      mmPerM,
      upstreamInvertM: upstream,
      downstreamInvertM: downstream,
      chainageM,
      invertAtChainageM: chainageM === null ? null : upstream - fallM * (chainageM / lengthM),
      positiveSlope: fallM > 0,
    },
    warnings,
  );
}

export function gradeFromInverts(input: {
  upstreamInvertM: number;
  downstreamInvertM: number;
  lengthM: number;
  chainageM?: number | null;
}): CalcResult<GradeValue> {
  return finishGrade(
    input.upstreamInvertM,
    input.downstreamInvertM,
    input.lengthM,
    input.chainageM ?? null,
  );
}

export function gradeFromPercent(input: {
  upstreamInvertM: number;
  gradePercent: number;
  lengthM: number;
  chainageM?: number | null;
}): CalcResult<GradeValue> {
  const lengthError = requirePositive(input.lengthM, 'Length');
  if (lengthError) return fail(lengthError);
  const fallM = (input.gradePercent / 100) * input.lengthM;
  return finishGrade(input.upstreamInvertM, input.upstreamInvertM - fallM, input.lengthM, input.chainageM ?? null);
}

export function gradeFromOneInX(input: {
  upstreamInvertM: number;
  oneInX: number;
  lengthM: number;
  chainageM?: number | null;
}): CalcResult<GradeValue> {
  if (input.oneInX === 0) return fail('1 in X cannot be zero.');
  const gradePercent = 100 / input.oneInX;
  return gradeFromPercent({
    upstreamInvertM: input.upstreamInvertM,
    gradePercent,
    lengthM: input.lengthM,
    chainageM: input.chainageM,
  });
}

/**
 * Rule of thumb only. Not Standard Drawing 1359 and not a council bedding drawing.
 * Suggested clear width grows with nominal size so there is room to haunch both sides.
 */
export function ruleOfThumbTrenchWidthMm(dn: number): number {
  if (dn <= 300) return dn + 450;
  if (dn <= 750) return dn + 600;
  return dn + 750;
}

/** Rule of thumb only. Outside diameter is not the nominal DN. Confirm the delivery docket. */
export function ruleOfThumbOdMm(dn: number): number {
  return Math.round(dn * 1.2);
}

export const TRENCH_FORMULA = [
  'Top width = bottom width + 2 × batter × depth (batter is horizontal per 1 vertical; 0 is a vertical trench)',
  'Excavation (m³) = length × depth × (bottom width + top width) ÷ 2',
  'Loose spoil (m³) = excavation × bulking factor',
  'Bedding (m³) = length × bottom width × bedding depth',
  'Pipe displacement (m³) = length × π × (outside diameter ÷ 2)²',
  'Backfill in place (m³) = excavation − bedding − pipe displacement',
  'Loose backfill to order (m³) = backfill in place × import factor',
];

export type TrenchValue = {
  topWidthM: number;
  excavationM3: number;
  looseSpoilM3: number;
  beddingM3: number;
  pipeDisplacementM3: number;
  backfillInPlaceM3: number;
  backfillLooseM3: number;
};

export function trenchVolumes(input: {
  lengthM: number;
  depthM: number;
  bottomWidthM: number;
  /** Horizontal distance per 1 m vertical. 0 means vertical sides. */
  batterHperV: number;
  beddingDepthM: number;
  pipeOdM: number;
  /** Loose cubic metres per bank cubic metre. Rule of thumb, often about 1.25 for general fill. */
  bulkingFactor: number;
  /** Loose cubic metres to order per 1 m³ of compacted backfill. Rule of thumb, often about 1.3. */
  importFactor: number;
}): CalcResult<TrenchValue> {
  const checks = [
    requirePositive(input.lengthM, 'Length'),
    requirePositive(input.depthM, 'Excavation depth'),
    requirePositive(input.bottomWidthM, 'Trench width'),
    requirePositive(input.pipeOdM, 'Pipe outside diameter'),
    requirePositive(input.bulkingFactor, 'Bulking factor'),
    requirePositive(input.importFactor, 'Import factor'),
  ];
  for (const message of checks) if (message) return fail(message);
  if (input.beddingDepthM < 0) return fail('Bedding depth cannot be negative.');
  if (input.batterHperV < 0) return fail('Batter cannot be negative.');
  if (input.beddingDepthM >= input.depthM) {
    return fail('Bedding depth has to be less than the excavation depth.');
  }
  const topWidthM = input.bottomWidthM + 2 * input.batterHperV * input.depthM;
  const excavationM3 = input.lengthM * input.depthM * ((input.bottomWidthM + topWidthM) / 2);
  const beddingM3 = input.lengthM * input.bottomWidthM * input.beddingDepthM;
  const pipeDisplacementM3 = input.lengthM * Math.PI * (input.pipeOdM / 2) ** 2;
  const rawBackfill = excavationM3 - beddingM3 - pipeDisplacementM3;
  const warnings: string[] = [];
  if (input.beddingDepthM + input.pipeOdM > input.depthM) {
    warnings.push('Bedding plus the outside diameter is deeper than the trench. Check the depth and the pipe size.');
  }
  if (rawBackfill < 0) {
    warnings.push('Pipe and bedding take more volume than the trench. Width or depth is short.');
  }
  const backfillInPlaceM3 = Math.max(0, rawBackfill);
  return ok(
    {
      topWidthM,
      excavationM3,
      looseSpoilM3: excavationM3 * input.bulkingFactor,
      beddingM3,
      pipeDisplacementM3,
      backfillInPlaceM3,
      backfillLooseM3: backfillInPlaceM3 * input.importFactor,
    },
    warnings,
  );
}

export const PAD_FORMULA = [
  'Bank volume (m³) = area × depth',
  'Loose spoil from cut (m³) = cut bank × bulking factor',
  'Loose import for fill (m³) = fill bank × import factor',
  'Net loose (m³) = loose spoil − loose import (positive means cart away)',
];

export type PadValue = {
  cutBankM3: number;
  looseSpoilM3: number;
  fillCompactedM3: number;
  looseImportM3: number;
  netLooseM3: number;
};

export function padVolumes(input: {
  areaM2: number;
  cutDepthM: number;
  fillDepthM: number;
  bulkingFactor: number;
  importFactor: number;
}): CalcResult<PadValue> {
  const areaError = requirePositive(input.areaM2, 'Area');
  if (areaError) return fail(areaError);
  if (input.cutDepthM < 0 || input.fillDepthM < 0) return fail('Depths cannot be negative.');
  if (input.cutDepthM === 0 && input.fillDepthM === 0) return fail('Enter a cut depth, a fill depth, or both.');
  const bulkError = requirePositive(input.bulkingFactor, 'Bulking factor');
  if (bulkError) return fail(bulkError);
  const importError = requirePositive(input.importFactor, 'Import factor');
  if (importError) return fail(importError);
  const cutBankM3 = input.areaM2 * input.cutDepthM;
  const fillCompactedM3 = input.areaM2 * input.fillDepthM;
  const looseSpoilM3 = cutBankM3 * input.bulkingFactor;
  const looseImportM3 = fillCompactedM3 * input.importFactor;
  return ok({
    cutBankM3,
    looseSpoilM3,
    fillCompactedM3,
    looseImportM3,
    netLooseM3: looseSpoilM3 - looseImportM3,
  });
}

/**
 * QLD Soil Management Guidelines liming factors.
 * 1.0 %S → 30.59 kg H2SO4 per tonne of soil.
 * 1 kg H2SO4 is neutralised by 1.02 kg of pure CaCO3.
 * 1.0 %S is treated as 623.7 mol H+/t when converting a mol H+/t result.
 * Safety factor is applied to the pure CaCO3 rate, then divided by
 * neutralising value × fineness. Bulk density turns that into kg per cubic metre.
 * These are the published rounded factors. The ASS management plan governs.
 */
export const LIME_FACTORS = {
  kgH2so4PerPercentS: 30.59,
  caco3PerH2so4: 1.02,
  molHPerPercentS: 623.7,
} as const;

export const LIME_FORMULA = [
  'If the lab result is mol H+/t, %S = mol H+/t ÷ 623.7',
  'Pure CaCO3 (kg/t) = %S × 30.59 × 1.02 × safety factor',
  'Aglime (kg/t) = pure CaCO3 ÷ (neutralising value × fineness factor)',
  'Aglime (kg/m³) = aglime (kg/t) × bulk density (t/m³)',
  'Soil mass (t) = volume (m³) × bulk density (t/m³)',
  'Total aglime (t) = aglime (kg/t) × soil mass ÷ 1000',
  'Guard layer, from the guidelines: 5 kg fine aglime per m² for each 300 mm of ASS, or 10 kg/m² if the highest net acidity is over 1.0 %S. The guard layer is not the treatment.',
];

export type LimeValue = {
  percentS: number;
  pureCaco3KgPerT: number;
  aglimeKgPerT: number;
  aglimeKgPerM3: number;
  soilMassT: number;
  totalAglimeT: number;
  totalAglimeKg: number;
  guardKgPerM2: number | null;
  guardTotalKg: number | null;
};

export function limeDose(input: {
  acidity: number;
  acidityUnit: 'percentS' | 'molH';
  safetyFactor: number;
  volumeM3: number;
  bulkDensityTPerM3: number;
  /** Neutralising value as a percent, for example 95. */
  neutralisingValuePercent: number;
  /** Fineness factor from 0 to 1. Use 1 for fine aglime that meets the fineness in the plan. */
  finenessFactor: number;
  /** Optional, for the guard-layer estimate. */
  padAreaM2?: number | null;
}): CalcResult<LimeValue> {
  const checks = [
    requirePositive(input.acidity, 'Net acidity'),
    requirePositive(input.safetyFactor, 'Safety factor'),
    requirePositive(input.volumeM3, 'Volume'),
    requirePositive(input.bulkDensityTPerM3, 'Bulk density'),
    requirePositive(input.neutralisingValuePercent, 'Neutralising value'),
    requirePositive(input.finenessFactor, 'Fineness factor'),
  ];
  for (const message of checks) if (message) return fail(message);
  if (input.finenessFactor > 1) return fail('Fineness factor cannot be more than 1.');
  if (input.neutralisingValuePercent > 100) return fail('Neutralising value cannot be more than 100%.');
  const percentS = input.acidityUnit === 'percentS' ? input.acidity : input.acidity / LIME_FACTORS.molHPerPercentS;
  const pureCaco3KgPerT = percentS * LIME_FACTORS.kgH2so4PerPercentS * LIME_FACTORS.caco3PerH2so4 * input.safetyFactor;
  const nv = input.neutralisingValuePercent / 100;
  const aglimeKgPerT = pureCaco3KgPerT / (nv * input.finenessFactor);
  const soilMassT = input.volumeM3 * input.bulkDensityTPerM3;
  const totalAglimeKg = aglimeKgPerT * soilMassT;
  const warnings: string[] = [];
  if (input.safetyFactor < 1.5) {
    warnings.push('The Soil Management Guidelines use a safety factor of at least 1.5. A lower factor needs to be in the approved plan.');
  }
  let guardKgPerM2: number | null = null;
  let guardTotalKg: number | null = null;
  if (input.padAreaM2 != null && input.padAreaM2 > 0) {
    const thicknessM = input.volumeM3 / input.padAreaM2;
    const rate = percentS > 1 ? 10 : 5;
    guardKgPerM2 = rate * (thicknessM / 0.3);
    guardTotalKg = guardKgPerM2 * input.padAreaM2;
  }
  return ok(
    {
      percentS,
      pureCaco3KgPerT,
      aglimeKgPerT,
      aglimeKgPerM3: aglimeKgPerT * input.bulkDensityTPerM3,
      soilMassT,
      totalAglimeT: totalAglimeKg / 1000,
      totalAglimeKg,
      guardKgPerM2,
      guardTotalKg,
    },
    warnings,
  );
}

export const DEWATER_FORMULA = [
  'Water volume (m³) = length × width × water depth, unless you type a volume',
  '1 L/s = 3.6 m³/h',
  'Net rate (L/s) = pump rate − inflow',
  'Time (hours) = volume (m³) ÷ (net L/s × 3.6)',
  'Indicative seepage is a ground-class allowance per 100 m² of floor. It is not a design and it is not the dewatering plan.',
];

/** Indicative only. Not a dewatering design. Rates are litres per second per 100 m² of excavation floor. */
export const SEEPAGE_RULE_OF_THUMB = {
  clay: { label: 'Clay', low: 0.2, typical: 0.5, high: 1 },
  silt: { label: 'Silt or sandy clay', low: 1, typical: 2, high: 5 },
  sand: { label: 'Sand', low: 5, typical: 10, high: 20 },
  gravel: { label: 'Coarse sand or gravel', low: 15, typical: 25, high: 50 },
} as const;

export type GroundClass = keyof typeof SEEPAGE_RULE_OF_THUMB;

export type DewaterValue = {
  volumeM3: number;
  netLs: number;
  canEmpty: boolean;
  hours: number | null;
  seepage: { lowLs: number; typicalLs: number; highLs: number } | null;
};

export function dewateringEstimate(input: {
  lengthM?: number | null;
  widthM?: number | null;
  waterDepthM?: number | null;
  volumeOverrideM3?: number | null;
  pumpLs: number;
  inflowLs: number;
  floorAreaM2?: number | null;
  ground?: GroundClass | null;
}): CalcResult<DewaterValue> {
  const pumpError = requirePositive(input.pumpLs, 'Pump rate');
  if (pumpError) return fail(pumpError);
  if (input.inflowLs < 0) return fail('Inflow cannot be negative.');
  let volumeM3 = input.volumeOverrideM3 ?? null;
  if (volumeM3 === null) {
    const lengthError = requirePositive(input.lengthM ?? null, 'Length');
    if (lengthError) return fail(lengthError);
    const widthError = requirePositive(input.widthM ?? null, 'Width');
    if (widthError) return fail(widthError);
    const depthError = requirePositive(input.waterDepthM ?? null, 'Water depth');
    if (depthError) return fail(depthError);
    volumeM3 = (input.lengthM as number) * (input.widthM as number) * (input.waterDepthM as number);
  } else if (volumeM3 <= 0) {
    return fail('Water volume must be greater than zero.');
  }
  const netLs = input.pumpLs - input.inflowLs;
  const canEmpty = netLs > 0;
  const warnings = [
    'Indicative only. Pump size, drawdown and discharge limits come from the dewatering management plan.',
  ];
  if (!canEmpty) {
    warnings.push('Inflow is at least the pump rate, so this pump will not empty the excavation.');
  }
  let seepage: DewaterValue['seepage'] = null;
  if (input.ground && input.floorAreaM2 != null && input.floorAreaM2 > 0) {
    const rate = SEEPAGE_RULE_OF_THUMB[input.ground];
    const scale = input.floorAreaM2 / 100;
    seepage = { lowLs: rate.low * scale, typicalLs: rate.typical * scale, highLs: rate.high * scale };
  }
  return ok(
    {
      volumeM3,
      netLs,
      canEmpty,
      hours: canEmpty ? volumeM3 / (netLs * 3.6) : null,
      seepage,
    },
    warnings,
  );
}

export const COMPACTION_FORMULA = [
  'Dry density = wet density ÷ (1 + moisture/100)',
  'Density ratio (%) = field dry density ÷ maximum dry density × 100',
  'Moisture (%) = (wet mass − dry mass) ÷ dry mass × 100',
  'A reported Hilf or nuclear density ratio is checked the same way: pass when the ratio is at or above the target.',
  'One test is a field check. On TMR work a lot is judged on the characteristic value to Q020, not a single result.',
];

export type CompactionValue = {
  fieldDryTPerM3: number;
  ratioPercent: number;
  pass: boolean;
};

export function dryDensityFromWet(wetTPerM3: number, moisturePercent: number): CalcResult<number> {
  const wetError = requirePositive(wetTPerM3, 'Wet density');
  if (wetError) return fail(wetError);
  if (moisturePercent < 0) return fail('Moisture content cannot be negative.');
  if (moisturePercent >= 100) return fail('Moisture content of 100% or more is not a soil result. Check the units.');
  return ok(wetTPerM3 / (1 + moisturePercent / 100));
}

export function densityRatio(input: {
  fieldDryTPerM3: number;
  mddTPerM3: number;
  targetPercent: number;
}): CalcResult<CompactionValue> {
  const dryError = requirePositive(input.fieldDryTPerM3, 'Field dry density');
  if (dryError) return fail(dryError);
  const mddError = requirePositive(input.mddTPerM3, 'Maximum dry density');
  if (mddError) return fail(mddError);
  const targetError = requirePositive(input.targetPercent, 'Target density ratio');
  if (targetError) return fail(targetError);
  const ratioPercent = (input.fieldDryTPerM3 / input.mddTPerM3) * 100;
  const warnings: string[] = [];
  if (ratioPercent > 105 || ratioPercent < 80) {
    warnings.push('This ratio is well outside the usual 90–102% band. Check that both densities are dry densities in the same units.');
  }
  warnings.push('A single result does not close a TMR lot. The ITP and Q020 characteristic value still apply.');
  return ok(
    {
      fieldDryTPerM3: input.fieldDryTPerM3,
      ratioPercent,
      pass: ratioPercent + 1e-9 >= input.targetPercent,
    },
    warnings,
  );
}

export function moistureFromMasses(wetMass: number, dryMass: number): CalcResult<number> {
  const dryError = requirePositive(dryMass, 'Dry mass');
  if (dryError) return fail(dryError);
  if (wetMass < dryMass) return fail('Wet mass cannot be less than dry mass.');
  return ok(((wetMass - dryMass) / dryMass) * 100);
}

/** Compare a density ratio already reported by a Hilf, nuclear or lab test. */
export function reportedRatioVerdict(ratioPercent: number, targetPercent: number): CalcResult<CompactionValue> {
  if (!Number.isFinite(ratioPercent)) return fail('Enter the reported density ratio.');
  const targetError = requirePositive(targetPercent, 'Target density ratio');
  if (targetError) return fail(targetError);
  const warnings = [
    'This uses the ratio on the test report. It does not rerun the Hilf procedure in AS 1289.5.7.1.',
    'A single result does not close a TMR lot. The ITP and Q020 characteristic value still apply.',
  ];
  return ok(
    {
      fieldDryTPerM3: Number.NaN,
      ratioPercent,
      pass: ratioPercent + 1e-9 >= targetPercent,
    },
    warnings,
  );
}

export const TRUCK_FORMULA = [
  'Exact loads = volume ÷ truck capacity',
  'Loads to send = exact loads, rounded up',
  'Truck-hours = loads × cycle minutes ÷ 60',
  'Elapsed hours with several trucks = truck-hours ÷ number of trucks',
];

export type TruckValue = {
  exactLoads: number;
  loads: number;
  lastLoadM3: number;
  truckHours: number;
  elapsedHours: number;
};

export function truckLoads(input: {
  volumeM3: number;
  truckM3: number;
  cycleMin: number;
  trucks: number;
}): CalcResult<TruckValue> {
  const checks = [
    requirePositive(input.volumeM3, 'Volume'),
    requirePositive(input.truckM3, 'Truck capacity'),
    requirePositive(input.cycleMin, 'Cycle time'),
    requirePositive(input.trucks, 'Number of trucks'),
  ];
  for (const message of checks) if (message) return fail(message);
  if (!Number.isInteger(input.trucks)) return fail('Number of trucks has to be a whole number.');
  const exactLoads = input.volumeM3 / input.truckM3;
  const loads = Math.ceil(exactLoads - 1e-9);
  const remainder = input.volumeM3 - (loads - 1) * input.truckM3;
  const truckHours = (loads * input.cycleMin) / 60;
  return ok({
    exactLoads,
    loads,
    lastLoadM3: loads === 1 ? input.volumeM3 : remainder,
    truckHours,
    elapsedHours: truckHours / input.trucks,
  });
}

export const CONCRETE_FORMULA = [
  'Pit base (m³) = external length × external width × base thickness',
  'Pit walls (m³) = (external area − internal area) × wall height',
  'Internal length = external length − 2 × wall thickness (same for width)',
  'Lid (m³) = (external area − opening area) × lid thickness',
  'Headwall (m³) = wall + apron + two wing walls',
  'Order quantity = net × (1 + waste factor). A 5% waste allowance is a rule of thumb.',
];

export type ConcreteValue = {
  netM3: number;
  orderM3: number;
  parts: { label: string; m3: number }[];
};

function withWaste(netM3: number, wasteFactor: number, parts: { label: string; m3: number }[]): CalcResult<ConcreteValue> {
  if (wasteFactor < 0) return fail('Waste allowance cannot be negative.');
  if (netM3 <= 0) return fail('That shape has no concrete volume. Check the dimensions.');
  const warnings: string[] = [];
  if (wasteFactor > 0) warnings.push('The waste allowance is a rule of thumb for over-ordering. It is not in the specification.');
  return ok({ netM3, orderM3: netM3 * (1 + wasteFactor), parts }, warnings);
}

export function pitConcrete(input: {
  externalLengthM: number;
  externalWidthM: number;
  wallThicknessM: number;
  wallHeightM: number;
  baseThicknessM: number;
  lidThicknessM: number;
  openingLengthM: number;
  openingWidthM: number;
  wasteFactor: number;
}): CalcResult<ConcreteValue> {
  const checks = [
    requirePositive(input.externalLengthM, 'External length'),
    requirePositive(input.externalWidthM, 'External width'),
    requirePositive(input.wallThicknessM, 'Wall thickness'),
  ];
  for (const message of checks) if (message) return fail(message);
  if (input.wallHeightM < 0 || input.baseThicknessM < 0 || input.lidThicknessM < 0) {
    return fail('Thickness and wall height cannot be negative.');
  }
  const internalLength = input.externalLengthM - 2 * input.wallThicknessM;
  const internalWidth = input.externalWidthM - 2 * input.wallThicknessM;
  if (internalLength <= 0 || internalWidth <= 0) {
    return fail('Walls are thicker than the pit. Reduce the wall thickness or increase the external size.');
  }
  const externalArea = input.externalLengthM * input.externalWidthM;
  const openingArea = Math.max(0, input.openingLengthM) * Math.max(0, input.openingWidthM);
  if (input.lidThicknessM > 0 && openingArea >= externalArea) {
    return fail('The lid opening is as big as the pit. Check the opening size.');
  }
  const base = externalArea * input.baseThicknessM;
  const walls = (externalArea - internalLength * internalWidth) * input.wallHeightM;
  const lid = input.lidThicknessM > 0 ? (externalArea - openingArea) * input.lidThicknessM : 0;
  return withWaste(base + walls + lid, input.wasteFactor, [
    { label: 'Base', m3: base },
    { label: 'Walls', m3: walls },
    { label: 'Lid', m3: lid },
  ]);
}

export function headwallConcrete(input: {
  wallLengthM: number;
  wallHeightM: number;
  wallThicknessM: number;
  apronLengthM: number;
  apronWidthM: number;
  apronThicknessM: number;
  wingLengthM: number;
  wingHeightM: number;
  wingThicknessM: number;
  wasteFactor: number;
}): CalcResult<ConcreteValue> {
  const dims = [
    input.wallLengthM,
    input.wallHeightM,
    input.wallThicknessM,
    input.apronLengthM,
    input.apronWidthM,
    input.apronThicknessM,
    input.wingLengthM,
    input.wingHeightM,
    input.wingThicknessM,
  ];
  if (dims.some((value) => value < 0)) return fail('Dimensions cannot be negative.');
  const wall = input.wallLengthM * input.wallHeightM * input.wallThicknessM;
  const apron = input.apronLengthM * input.apronWidthM * input.apronThicknessM;
  const wings = 2 * input.wingLengthM * input.wingHeightM * input.wingThicknessM;
  if (wall === 0 && apron === 0 && wings === 0) return fail('Enter the wall, apron or wing sizes.');
  return withWaste(wall + apron + wings, input.wasteFactor, [
    { label: 'Headwall', m3: wall },
    { label: 'Apron', m3: apron },
    { label: 'Two wings', m3: wings },
  ]);
}
