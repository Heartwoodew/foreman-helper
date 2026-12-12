import rows from '../../data/pits_aligned.json' with { type: 'json' };

export type AlignedPit = {
  id: string;
  line: string;
  type: string;
  e: number;
  n: number;
  position_source: string;
  plan_vs_setout_m: number | null;
  mga2020_e: number;
  mga2020_n: number;
  lat: number;
  lng: number;
  flag?: string;
};

export const ALIGNED_PITS = rows as AlignedPit[];

const byId = new Map(ALIGNED_PITS.map((pit) => [pit.id, pit]));

export function alignedPit(id: string): AlignedPit | null {
  return byId.get(id) ?? null;
}

/** Pits whose plan pixel and long-section setout disagree by more than 4.5 m. */
export function flaggedPits(): AlignedPit[] {
  return ALIGNED_PITS.filter((pit) => Boolean(pit.flag));
}

export function pitIsFlagged(id: string): boolean {
  return Boolean(byId.get(id)?.flag);
}
