import { describe, expect, it } from 'vitest';
import { defaultAlignment, latLngToLocal, localToLatLng, shiftAlignment } from './align.ts';
import { pitKind } from './survey.ts';

describe('plan alignment', () => {
  const bounds = { minE: 8500, minN: 32240, maxE: 8730, maxN: 32430 };

  it('puts local north and east back on the same spot', () => {
    const align = defaultAlignment(bounds);
    const there = localToLatLng(8610, 32310, align);
    const back = latLngToLocal(there.latitude, there.longitude, align);
    expect(back.e).toBeCloseTo(8610, 2);
    expect(back.n).toBeCloseTo(32310, 2);
    const north = localToLatLng(align.anchorE, align.anchorN + 100, align);
    expect(north.latitude).toBeGreaterThan(align.latitude);
    const east = localToLatLng(align.anchorE + 100, align.anchorN, align);
    expect(east.longitude).toBeGreaterThan(align.longitude);
  });

  it('nudges the drawing east on the imagery', () => {
    const align = defaultAlignment(bounds);
    const moved = shiftAlignment(align, 10, 0);
    expect(moved.longitude).toBeGreaterThan(align.longitude);
    expect(moved.latitude).toBeCloseTo(align.latitude, 6);
  });
});

describe('pit symbols', () => {
  it('uses a round chamber for a manhole and a box for a field inlet', () => {
    expect(pitKind({ id: '12/1A', type: 'Manhole', size: '1050' })).toBe('manhole');
    expect(pitKind({ id: '3/1A', type: 'Field inlet', size: '900x900' })).toBe('inlet');
    expect(pitKind({ id: '7/1A', type: 'Double field inlet', size: '2000x900' })).toBe('double');
    expect(pitKind({ id: '1/TG4', type: 'Trench grate', size: '' })).toBe('grate');
    expect(pitKind({ id: '1/EX17', type: 'Existing pit', size: '' })).toBe('headwall');
  });
});
