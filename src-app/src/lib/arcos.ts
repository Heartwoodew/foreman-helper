import controlLines from '../../data/arcos/control_lines.json' with { type: 'json' };
import siteFeatures from '../../data/arcos/site_features.json' with { type: 'json' };
import stormwater from '../../data/arcos/stormwater.json' with { type: 'json' };

/** Aisles run at 99°27'56", so the building grid is this far clockwise of local-grid north. */
export const AISLE_BEARING_DEG = 99 + 27 / 60 + 56.16 / 3600;
export const GRID_CLOCKWISE_DEG = AISLE_BEARING_DEG - 90;

export const LOCAL_GRID = {
  minE: 8539.743,
  maxE: 8736.583,
  minN: 32256.466,
  maxN: 32418.233,
};

type SetoutRow = {
  pt?: string;
  chainage: number;
  easting: number | null;
  northing: number | null;
  height: number | null;
  bearing?: string | null;
  bearing_deg?: number | null;
  type?: string | null;
  length?: number | null;
  confidence?: string;
};

type LongRow = {
  chainage: number;
  design: number | null;
  existing: number | null;
  cut_fill: number | null;
  confidence?: string;
};

type StringRecord = {
  sheet?: string;
  setout: SetoutRow[];
  long_section: LongRow[];
};

const strings = controlLines.strings as unknown as Record<string, StringRecord>;

export type ControlPoint = {
  chainage: number;
  e: number;
  n: number;
  rl: number | null;
  confidence: string;
};

export type ControlString = {
  id: string;
  sheet: string;
  points: ControlPoint[];
};

export function controlStrings(): ControlString[] {
  return Object.entries(strings).map(([id, row]) => ({
    id,
    sheet: row.sheet ?? '',
    points: row.setout
      .filter((point): point is SetoutRow & { easting: number; northing: number } => point.easting != null && point.northing != null)
      .map((point) => ({
        chainage: point.chainage,
        e: point.easting,
        n: point.northing,
        rl: point.height,
        confidence: point.confidence ?? 'clear',
      })),
  }));
}

/** Straight legs: the next setout point should match bearing and length within 6 mm. Curves are skipped. */
export function straightLegErrorMetres(): { id: string; chainage: number; metres: number }[] {
  const errors: { id: string; chainage: number; metres: number }[] = [];
  for (const [id, row] of Object.entries(strings)) {
    const points = row.setout;
    for (let index = 0; index < points.length - 1; index += 1) {
      const from = points[index];
      const to = points[index + 1];
      if (from?.easting == null || from.northing == null || to?.easting == null || to.northing == null) continue;
      if (from.type !== 'LINE' || from.length == null || from.bearing_deg == null) continue;
      const along = to.chainage - from.chainage;
      if (Math.abs(along - from.length) > 0.05) continue;
      const radians = (from.bearing_deg * Math.PI) / 180;
      const e = from.easting + from.length * Math.sin(radians);
      const n = from.northing + from.length * Math.cos(radians);
      errors.push({ id, chainage: from.chainage, metres: Math.hypot(e - to.easting, n - to.northing) });
    }
  }
  return errors;
}

export type DesignSample = {
  id: string;
  chainage: number;
  e: number;
  n: number;
  design: number;
  cutFill: number | null;
};

function pointAt(stringId: string, chainage: number): { e: number; n: number } | null {
  const points = controlStrings().find((item) => item.id === stringId)?.points ?? [];
  if (points.length === 0) return null;
  let before = points[0];
  let after = points[points.length - 1];
  for (const point of points) {
    if (point.chainage <= chainage) before = point;
    if (point.chainage >= chainage) {
      after = point;
      break;
    }
  }
  if (!before || !after) return null;
  if (before === after || after.chainage === before.chainage) return { e: before.e, n: before.n };
  const t = (chainage - before.chainage) / (after.chainage - before.chainage);
  return { e: before.e + (after.e - before.e) * t, n: before.n + (after.n - before.n) * t };
}

/** Centreline design levels. Positive cut/fill is fill (design above existing). This is not a full surface model. */
export function designSamples(): DesignSample[] {
  const samples: DesignSample[] = [];
  for (const [id, row] of Object.entries(strings)) {
    for (const section of row.long_section) {
      if (section.design == null) continue;
      const place = pointAt(id, section.chainage);
      if (!place) continue;
      samples.push({ id, chainage: section.chainage, e: place.e, n: place.n, design: section.design, cutFill: section.cut_fill });
    }
  }
  return samples;
}

export type Pad = {
  id: string;
  name: string;
  ffl: number | null;
  e: number;
  n: number;
  w: number;
  h: number;
  confidence: string;
  note: string;
};

/** Footprints are placed from the control-line ties. The outline is inferred, the FFL is from the sheet. */
export function buildingPads(): Pad[] {
  return [
    { id: 'supermarket', name: 'Supermarket', ffl: 69.74, e: 8568, n: 32342, w: 58, h: 52, confidence: 'FFL clear, outline inferred', note: '' },
    { id: 't06', name: 'T06–T15', ffl: 69.5, e: 8636, n: 32348, w: 48, h: 36, confidence: 'FFL clear, outline inferred', note: '' },
    { id: 'fast-food', name: 'Fast food', ffl: 70.5, e: 8590, n: 32258, w: 32, h: 24, confidence: 'FFL clear, outline inferred', note: 'Works excluded from this package' },
    { id: 'car-wash', name: 'Car wash', ffl: 71.05, e: 8704, n: 32278, w: 24, h: 18, confidence: 'FFL clear, outline inferred', note: '' },
  ];
}

export type WallLine = {
  name: string;
  points: { e: number; n: number }[];
  levels: string;
};

export function retainingWalls(): WallLine[] {
  return [
    {
      name: 'Tiered rock wall along Teviot Rd',
      points: [
        { e: 8536, n: 32305 },
        { e: 8544, n: 32412 },
      ],
      levels: 'Height inferred from C-211. Top and bottom levels are not on these sheets.',
    },
    {
      name: 'Block wall at the loading dock',
      points: [
        { e: 8548, n: 32372 },
        { e: 8564, n: 32380 },
      ],
      levels: 'Top about 69.4 and bottom about 68.4, inferred from nearby spot levels. Refer OPW-C-260.',
    },
  ];
}

export type PavingRun = { id: string; kind: 'driveway' | 'asphalt'; points: { e: number; n: number }[] };

const DRIVEWAY = ['MC001', 'MC303', 'MC401', 'MC402'];
const ASPHALT = ['MC101', 'MC201', 'MC202', 'MC203', 'MC204', 'MC205'];

export function pavingRuns(): PavingRun[] {
  const runs: PavingRun[] = [];
  for (const line of controlStrings()) {
    const kind = DRIVEWAY.includes(line.id) ? 'driveway' : ASPHALT.includes(line.id) ? 'asphalt' : null;
    if (!kind) continue;
    runs.push({ id: line.id, kind, points: line.points.map((point) => ({ e: point.e, n: point.n })) });
  }
  return runs;
}

export function jointLegend(): { code: string; name: string; spacing: string }[] {
  const joints = siteFeatures.joints as { code?: string; name?: string; spacing?: string }[];
  return joints
    .filter((joint) => joint.code && joint.name)
    .map((joint) => ({ code: joint.code as string, name: joint.name as string, spacing: joint.spacing ?? '' }));
}

export type GapStatus = 'approximate' | 'unconfirmed' | 'needs-plans';

export type StormGap = {
  id: string;
  status: GapStatus;
  detail: string;
  points: { e: number; n: number }[];
};

const TG_CENTRE = { e: 8546.5, n: 32330 };
const DRIVE_BEARING = (347 + 31 / 60 + 42 / 3600) * (Math.PI / 180);

function alongDrive(metres: number): { e: number; n: number } {
  return {
    e: TG_CENTRE.e + metres * Math.sin(DRIVE_BEARING),
    n: TG_CENTRE.n + metres * Math.cos(DRIVE_BEARING),
  };
}

/** The 18 pipes with no surveyed setout. Approximate points are never treated as surveyed. */
export function stormwaterGaps(): StormGap[] {
  const trenches = [
    { id: 'TG1-1', metres: -3 },
    { id: 'TG2-1', metres: 0 },
    { id: 'TG3-1', metres: 3 },
  ].map((item) => ({
    id: item.id,
    status: 'approximate' as const,
    detail: 'Approximate. Three shallow grates at the west-drive crossing, near E8546.5 N32330. Not a surveyed setout.',
    points: [alongDrive(item.metres)],
  }));
  const unconfirmed = ['2C-1', '2C-2', '2C-3', '2C-4', '2C-5', '2C-6', '2C-7', '2E-1', '2E-2', '2E-3', '2E-4'].map((id) => ({
    id,
    status: 'unconfirmed' as const,
    detail: 'More than one run on C-303/304/305 has a similar pipe count. Not drawn. Needs the C-4xx stormwater plans.',
    points: [],
  }));
  const needs = ['2A-3', '2B-1', '2F-1', '2G-1'].map((id) => ({
    id,
    status: 'needs-plans' as const,
    detail: 'No position on these sheets. Needs the C-4xx stormwater plans.',
    points: [],
  }));
  return [...trenches, ...unconfirmed, ...needs];
}

export type ArcosPit = { id: string; e: number; n: number; note: string };

export function arcosPits(): ArcosPit[] {
  const rows = stormwater.structures as { id: string; approx_e: number | null; approx_n: number | null; note?: string; position?: string }[];
  return rows
    .filter((row) => row.approx_e != null && row.approx_n != null)
    .map((row) => ({ id: row.id, e: row.approx_e as number, n: row.approx_n as number, note: row.position || row.note || 'Approximate from the site-detail photo.' }));
}

export const ROAD_SIDES = [
  { name: 'Teviot Rd', side: 'west' },
  { name: 'Anderson Dr', side: 'south' },
  { name: 'Future road 18 m', side: 'north' },
  { name: 'Future road 22 m', side: 'east' },
] as const;
