export type UnitGroup = {
  id: string;
  label: string;
  units: { id: string; label: string; toBase: number }[];
};

/** Multiply by `toBase` to reach the group's base unit. */
export const UNIT_GROUPS: UnitGroup[] = [
  {
    id: 'length',
    label: 'Length',
    units: [
      { id: 'mm', label: 'mm', toBase: 0.001 },
      { id: 'm', label: 'm', toBase: 1 },
      { id: 'km', label: 'km', toBase: 1000 },
    ],
  },
  {
    id: 'area',
    label: 'Area',
    units: [
      { id: 'm2', label: 'm²', toBase: 1 },
      { id: 'ha', label: 'ha', toBase: 10000 },
    ],
  },
  {
    id: 'volume',
    label: 'Volume',
    units: [
      { id: 'L', label: 'L', toBase: 0.001 },
      { id: 'm3', label: 'm³', toBase: 1 },
    ],
  },
  {
    id: 'mass',
    label: 'Mass',
    units: [
      { id: 'kg', label: 'kg', toBase: 1 },
      { id: 't', label: 't', toBase: 1000 },
    ],
  },
  {
    id: 'density',
    label: 'Density',
    units: [
      { id: 'tm3', label: 't/m³', toBase: 1000 },
      { id: 'kgm3', label: 'kg/m³', toBase: 1 },
    ],
  },
  {
    id: 'flow',
    label: 'Flow',
    units: [
      { id: 'ls', label: 'L/s', toBase: 1 },
      { id: 'lmin', label: 'L/min', toBase: 1 / 60 },
      { id: 'm3h', label: 'm³/h', toBase: 1 / 3.6 },
      { id: 'm3d', label: 'm³/day', toBase: 1 / 86.4 },
    ],
  },
];

export function convert(value: number, fromId: string, toId: string, group: UnitGroup): number {
  const from = group.units.find((unit) => unit.id === fromId);
  const to = group.units.find((unit) => unit.id === toId);
  if (!from || !to) throw new Error('Unknown unit.');
  const base = value * from.toBase;
  return base / to.toBase;
}

/** Grade conversions. Percent is rise per 100 along the pipe. 1% = 10 mm/m = 1 in 100. */
export function gradeToPercent(value: number, from: 'percent' | 'oneInX' | 'mmPerM'): number {
  if (from === 'percent') return value;
  if (from === 'mmPerM') return value / 10;
  if (value === 0) throw new Error('1 in X cannot be zero.');
  return 100 / value;
}

export function percentToGrade(percent: number, to: 'percent' | 'oneInX' | 'mmPerM'): number | null {
  if (to === 'percent') return percent;
  if (to === 'mmPerM') return percent * 10;
  if (percent === 0) return null;
  return 100 / percent;
}
