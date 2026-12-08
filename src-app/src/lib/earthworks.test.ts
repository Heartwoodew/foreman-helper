import { describe, expect, it } from 'vitest';
import { EARTHWORKS_BANDS, EARTHWORKS_QUANTITIES, EARTHWORKS_SHEET } from './earthworks.ts';

describe('earthworks sheet', () => {
  it('keeps revision C1 and the depth bands that were read', () => {
    expect(EARTHWORKS_SHEET).toMatchObject({ number: 'OPW-C-201', revision: 'C1', updated: '8 Dec 2026' });
    expect(EARTHWORKS_BANDS.map((band) => band.label)).toContain('Cut 0.00–0.25 m');
    expect(EARTHWORKS_BANDS.map((band) => band.label)).toContain('Fill 1.50 m or greater');
    expect(EARTHWORKS_BANDS.filter((band) => band.kind === 'cut')).toHaveLength(7);
    expect(EARTHWORKS_BANDS.filter((band) => band.kind === 'fill')).toHaveLength(7);
  });

  it('keeps the quantities that could be read and does not invent a blank', () => {
    const byLabel = Object.fromEntries(EARTHWORKS_QUANTITIES.map((row) => [row.label, row.value]));
    expect(byLabel['Topsoil strip depth']).toBe('0.15 m');
    expect(byLabel['Topsoil strip area']).toBe('29,703 m²');
    expect(byLabel['Topsoil strip volume']).toBe('4,455 m³');
    expect(byLabel['Earthworks cut']).toBe('−3,229 m³');
    expect(byLabel['Earthworks fill']).toBe('4,464 m³');
    expect(byLabel['Balance (excl. topsoil)']).toBe('1,235 m³');
    expect(EARTHWORKS_QUANTITIES.every((row) => row.value.trim().length > 0)).toBe(true);
  });
});