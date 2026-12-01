import {
  dewateringEstimate,
  densityRatio,
  dryDensityFromWet,
  gradeFromInverts,
  gradeFromOneInX,
  headwallConcrete,
  limeDose,
  moistureFromMasses,
  padVolumes,
  pitConcrete,
  reportedRatioVerdict,
  trenchVolumes,
  truckLoads,
} from './calcs.ts';

export type WorkedExample = {
  id: string;
  calc: string;
  title: string;
  steps: string[];
  check: () => string | null;
};

function near(actual: number, expected: number, digits = 4): string | null {
  const tol = 10 ** -digits / 2;
  if (Math.abs(actual - expected) > Math.max(tol, Math.abs(expected) * 1e-9)) {
    return `expected ${expected}, got ${actual}`;
  }
  return null;
}

export const workedExamples: WorkedExample[] = [
  {
    id: 'grade-inverts',
    calc: 'Pipe grade',
    title: 'Two pit inverts, 50 m apart',
    steps: [
      'Upstream invert 12.450 m AHD, downstream invert 12.200 m, length 50 m.',
      'Fall = 12.450 − 12.200 = 0.250 m.',
      'Grade = 0.250 ÷ 50 × 100 = 0.5%, which is 1 in 200, or 5 mm/m.',
      'At chainage 20 m from the upstream pit, invert = 12.450 − 0.250 × (20 ÷ 50) = 12.350 m.',
    ],
    check: () => {
      const result = gradeFromInverts({
        upstreamInvertM: 12.45,
        downstreamInvertM: 12.2,
        lengthM: 50,
        chainageM: 20,
      });
      if (!result.ok) return result.error;
      return (
        near(result.value.fallM, 0.25) ||
        near(result.value.gradePercent, 0.5) ||
        near(result.value.oneInX ?? NaN, 200) ||
        near(result.value.mmPerM, 5) ||
        near(result.value.invertAtChainageM ?? NaN, 12.35)
      );
    },
  },
  {
    id: 'grade-one-in',
    calc: 'Pipe grade',
    title: 'Upstream invert and a 1 in 200 grade',
    steps: [
      'Upstream invert 8.000 m, grade 1 in 200, length 40 m.',
      'Fall = 40 ÷ 200 = 0.200 m.',
      'Downstream invert = 8.000 − 0.200 = 7.800 m.',
    ],
    check: () => {
      const result = gradeFromOneInX({ upstreamInvertM: 8, oneInX: 200, lengthM: 40 });
      if (!result.ok) return result.error;
      return near(result.value.fallM, 0.2) || near(result.value.downstreamInvertM, 7.8) || near(result.value.gradePercent, 0.5);
    },
  },
  {
    id: 'trench',
    calc: 'Trench volumes',
    title: 'Vertical trench, 20 m long',
    steps: [
      'Length 20 m, depth 1.8 m, bottom width 1.2 m, vertical sides, bedding 0.1 m, pipe OD 0.74 m.',
      'Bulking 1.25 and import factor 1.30, both rules of thumb.',
      'Excavation = 20 × 1.8 × 1.2 = 43.2 m³. Loose spoil = 43.2 × 1.25 = 54 m³.',
      'Bedding = 20 × 1.2 × 0.1 = 2.4 m³.',
      'Pipe = 20 × π × 0.37² = 8.6017 m³.',
      'Backfill in place = 43.2 − 2.4 − 8.6017 = 32.1983 m³.',
      'Loose backfill to order = 32.1983 × 1.30 = 41.8578 m³.',
    ],
    check: () => {
      const result = trenchVolumes({
        lengthM: 20,
        depthM: 1.8,
        bottomWidthM: 1.2,
        batterHperV: 0,
        beddingDepthM: 0.1,
        pipeOdM: 0.74,
        bulkingFactor: 1.25,
        importFactor: 1.3,
      });
      if (!result.ok) return result.error;
      return (
        near(result.value.excavationM3, 43.2, 6) ||
        near(result.value.looseSpoilM3, 54, 6) ||
        near(result.value.beddingM3, 2.4, 6) ||
        near(result.value.pipeDisplacementM3, 20 * Math.PI * 0.37 ** 2, 6) ||
        near(result.value.backfillInPlaceM3, 43.2 - 2.4 - 20 * Math.PI * 0.37 ** 2, 4) ||
        near(result.value.backfillLooseM3, (43.2 - 2.4 - 20 * Math.PI * 0.37 ** 2) * 1.3, 4)
      );
    },
  },
  {
    id: 'trench-batter',
    calc: 'Trench volumes',
    title: '1:1 batter',
    steps: [
      'Same trench with batter 1 horizontal to 1 vertical.',
      'Top width = 1.2 + 2 × 1 × 1.8 = 4.8 m. Average width = 3.0 m.',
      'Excavation = 20 × 1.8 × 3.0 = 108 m³.',
    ],
    check: () => {
      const result = trenchVolumes({
        lengthM: 20,
        depthM: 1.8,
        bottomWidthM: 1.2,
        batterHperV: 1,
        beddingDepthM: 0.1,
        pipeOdM: 0.74,
        bulkingFactor: 1.25,
        importFactor: 1.3,
      });
      if (!result.ok) return result.error;
      return near(result.value.topWidthM, 4.8) || near(result.value.excavationM3, 108);
    },
  },
  {
    id: 'pad',
    calc: 'Cut and fill',
    title: '50 m by 50 m pad',
    steps: [
      'Area = 50 × 50 = 2,500 m². Cut 0.40 m, fill 0.25 m.',
      'Bulking 1.25, import factor 1.30 (rules of thumb).',
      'Cut bank = 1,000 m³. Loose spoil = 1,250 m³.',
      'Fill compacted = 625 m³. Loose import = 812.5 m³.',
      'Net = 1,250 − 812.5 = 437.5 m³ loose to cart away.',
    ],
    check: () => {
      const result = padVolumes({
        areaM2: 2500,
        cutDepthM: 0.4,
        fillDepthM: 0.25,
        bulkingFactor: 1.25,
        importFactor: 1.3,
      });
      if (!result.ok) return result.error;
      return (
        near(result.value.cutBankM3, 1000) ||
        near(result.value.looseSpoilM3, 1250) ||
        near(result.value.fillCompactedM3, 625) ||
        near(result.value.looseImportM3, 812.5) ||
        near(result.value.netLooseM3, 437.5)
      );
    },
  },
  {
    id: 'lime',
    calc: 'ASS lime',
    title: '0.50 %S, safety factor 1.5, 100 m³',
    steps: [
      'Pure CaCO3 = 0.50 × 30.59 × 1.02 × 1.5 = 23.40135 kg per tonne of soil.',
      'Aglime at 95% neutralising value and fineness 1.0 = 23.40135 ÷ 0.95 = 24.633 kg/t.',
      'Bulk density 1.6 t/m³. Soil mass = 100 × 1.6 = 160 t.',
      'Total aglime = 24.633 × 160 ÷ 1000 = 3.941 t.',
      'Rate = 24.633 × 1.6 = 39.413 kg/m³.',
    ],
    check: () => {
      const result = limeDose({
        acidity: 0.5,
        acidityUnit: 'percentS',
        safetyFactor: 1.5,
        volumeM3: 100,
        bulkDensityTPerM3: 1.6,
        neutralisingValuePercent: 95,
        finenessFactor: 1,
      });
      if (!result.ok) return result.error;
      const pure = 0.5 * 30.59 * 1.02 * 1.5;
      const aglime = pure / 0.95;
      return (
        near(result.value.pureCaco3KgPerT, pure, 6) ||
        near(result.value.aglimeKgPerT, aglime, 6) ||
        near(result.value.soilMassT, 160, 6) ||
        near(result.value.totalAglimeT, (aglime * 160) / 1000, 4) ||
        near(result.value.aglimeKgPerM3, aglime * 1.6, 4)
      );
    },
  },
  {
    id: 'lime-mol',
    calc: 'ASS lime',
    title: 'Same acidity expressed as mol H+/t',
    steps: [
      '0.50 %S × 623.7 = 311.85 mol H+/t.',
      'Converting that back must give the same lime total as the %S example.',
    ],
    check: () => {
      const fromPercent = limeDose({
        acidity: 0.5,
        acidityUnit: 'percentS',
        safetyFactor: 1.5,
        volumeM3: 100,
        bulkDensityTPerM3: 1.6,
        neutralisingValuePercent: 95,
        finenessFactor: 1,
      });
      const fromMol = limeDose({
        acidity: 0.5 * 623.7,
        acidityUnit: 'molH',
        safetyFactor: 1.5,
        volumeM3: 100,
        bulkDensityTPerM3: 1.6,
        neutralisingValuePercent: 95,
        finenessFactor: 1,
      });
      if (!fromPercent.ok) return fromPercent.error;
      if (!fromMol.ok) return fromMol.error;
      return near(fromMol.value.totalAglimeT, fromPercent.value.totalAglimeT, 6);
    },
  },
  {
    id: 'dewater',
    calc: 'Dewatering',
    title: 'Empty a 10 × 4 × 1.5 m ponded excavation',
    steps: [
      'Volume = 10 × 4 × 1.5 = 60 m³.',
      'Pump 10 L/s, inflow 2 L/s, net 8 L/s.',
      '8 L/s × 3.6 = 28.8 m³/h.',
      'Time = 60 ÷ 28.8 = 2.0833 hours, which is 2 h 5 min.',
      'This is indicative only.',
    ],
    check: () => {
      const result = dewateringEstimate({
        lengthM: 10,
        widthM: 4,
        waterDepthM: 1.5,
        pumpLs: 10,
        inflowLs: 2,
        floorAreaM2: 40,
        ground: 'sand',
      });
      if (!result.ok) return result.error;
      return (
        near(result.value.volumeM3, 60) ||
        near(result.value.netLs, 8) ||
        near(result.value.hours ?? NaN, 60 / 28.8, 4) ||
        near(result.value.seepage?.typicalLs ?? NaN, 4)
      );
    },
  },
  {
    id: 'compaction',
    calc: 'Compaction',
    title: 'Wet density 2.05 t/m³ at 12% moisture, MDD 1.85',
    steps: [
      'Dry density = 2.05 ÷ 1.12 = 1.83036 t/m³.',
      'Density ratio = 1.83036 ÷ 1.85 × 100 = 98.938%.',
      'Against a 98% target this passes. Against 100% it fails.',
      'A 1,200 g wet sample that dries to 1,071.4 g is about 12.0% moisture: (1200 − 1071.4) ÷ 1071.4 × 100.',
    ],
    check: () => {
      const dry = dryDensityFromWet(2.05, 12);
      if (!dry.ok) return dry.error;
      const ratio = densityRatio({ fieldDryTPerM3: dry.value, mddTPerM3: 1.85, targetPercent: 98 });
      if (!ratio.ok) return ratio.error;
      const moisture = moistureFromMasses(1200, 1071.4);
      if (!moisture.ok) return moisture.error;
      const hilf = reportedRatioVerdict(97.2, 95);
      if (!hilf.ok) return hilf.error;
      const hilfFail = reportedRatioVerdict(94.9, 95);
      if (!hilfFail.ok) return hilfFail.error;
      return (
        near(dry.value, 2.05 / 1.12, 6) ||
        near(ratio.value.ratioPercent, (2.05 / 1.12 / 1.85) * 100, 4) ||
        (ratio.value.pass ? null : 'expected a pass at 98%') ||
        near(moisture.value, ((1200 - 1071.4) / 1071.4) * 100, 3) ||
        (hilf.value.pass ? null : 'Hilf 97.2 should pass 95') ||
        (hilfFail.value.pass ? 'Hilf 94.9 should fail 95' : null)
      );
    },
  },
  {
    id: 'trucks',
    calc: 'Trucks',
    title: '50 m³ with 12 m³ trucks',
    steps: [
      'Exact loads = 50 ÷ 12 = 4.1667, so 5 loads. The last load is 2 m³.',
      'Cycle 25 minutes. Truck-hours = 5 × 25 ÷ 60 = 2.0833 h.',
      'With 2 trucks, elapsed time = 1.0417 h.',
    ],
    check: () => {
      const result = truckLoads({ volumeM3: 50, truckM3: 12, cycleMin: 25, trucks: 2 });
      if (!result.ok) return result.error;
      return (
        near(result.value.exactLoads, 50 / 12, 4) ||
        (result.value.loads === 5 ? null : 'expected 5 loads') ||
        near(result.value.lastLoadM3, 2) ||
        near(result.value.truckHours, (5 * 25) / 60, 4) ||
        near(result.value.elapsedHours, (5 * 25) / 60 / 2, 4)
      );
    },
  },
  {
    id: 'pit',
    calc: 'Concrete',
    title: 'Rectangular pit',
    steps: [
      'External 1.8 × 1.2 m, walls 0.15 m, wall height 1.5 m, base 0.20 m, no lid.',
      'Base = 1.8 × 1.2 × 0.20 = 0.432 m³.',
      'Internal 1.5 × 0.9 m. Wall area = 2.16 − 1.35 = 0.81 m². Walls = 0.81 × 1.5 = 1.215 m³.',
      'Net = 1.647 m³. With a 5% waste rule of thumb, order 1.729 m³.',
    ],
    check: () => {
      const result = pitConcrete({
        externalLengthM: 1.8,
        externalWidthM: 1.2,
        wallThicknessM: 0.15,
        wallHeightM: 1.5,
        baseThicknessM: 0.2,
        lidThicknessM: 0,
        openingLengthM: 0,
        openingWidthM: 0,
        wasteFactor: 0.05,
      });
      if (!result.ok) return result.error;
      return near(result.value.netM3, 1.647, 4) || near(result.value.orderM3, 1.647 * 1.05, 4);
    },
  },
  {
    id: 'headwall',
    calc: 'Concrete',
    title: 'Headwall, apron and two wings',
    steps: [
      'Wall 2.4 × 1.2 × 0.2 = 0.576 m³.',
      'Apron 2.4 × 1.0 × 0.15 = 0.360 m³.',
      'Two wings 2 × 1.0 × 0.8 × 0.15 = 0.240 m³.',
      'Net = 1.176 m³.',
    ],
    check: () => {
      const result = headwallConcrete({
        wallLengthM: 2.4,
        wallHeightM: 1.2,
        wallThicknessM: 0.2,
        apronLengthM: 2.4,
        apronWidthM: 1,
        apronThicknessM: 0.15,
        wingLengthM: 1,
        wingHeightM: 0.8,
        wingThicknessM: 0.15,
        wasteFactor: 0,
      });
      if (!result.ok) return result.error;
      return near(result.value.netM3, 1.176, 4);
    },
  },
];

export function runWorkedExamples(): { id: string; title: string; ok: boolean; detail: string | null }[] {
  return workedExamples.map((example) => {
    const detail = example.check();
    return { id: example.id, title: example.title, ok: detail === null, detail };
  });
}
