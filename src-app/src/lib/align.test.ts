import { describe, expect, it } from 'vitest';
import {
  MAX_OVERLAY_OFFSET_M,
  ZERO_OFFSET,
  alignmentFromOffset,
  defaultAlignment,
  formatSigned,
  latLngToLocal,
  localToLatLng,
  nudgeOffset,
  offsetFromAlignment,
  offsetSummary,
  repeatDelay,
  rotateOffset,
  rotateStepFor,
  shiftAlignment,
  TEVIOT_SITE,
} from './align.ts';
import { lotFit } from './cadastre.ts';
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

  it('fits lot 9006 with one similarity and reports each corner', () => {
    const fit = lotFit();
    expect(fit.similarity.scale).toBeGreaterThan(1.1);
    expect(fit.similarity.scale).toBeLessThan(1.4);
    expect(fit.rms).toBeGreaterThan(4);
    expect(fit.rms).toBeLessThan(8);
    const byName = Object.fromEntries(fit.corners.map((corner) => [corner.name, corner.metres]));
    expect(byName.SW).toBeGreaterThan(6);
    expect(byName.SW).toBeLessThan(12);
    expect(byName.NE).toBeLessThan(4);
    const align = defaultAlignment(bounds);
    expect(align.metresPerUnit).toBeCloseTo(fit.similarity.scale, 6);
    expect(align.rotation).toBeCloseTo(fit.similarity.rotation, 4);
    const north = localToLatLng(align.anchorE, align.anchorN + 100, align);
    expect(north.latitude).toBeGreaterThan(align.latitude);
    expect(TEVIOT_SITE.latitude).toBeCloseTo(-27.733068, 5);
  });

  it('nudges the drawing east on the imagery', () => {
    const align = defaultAlignment(bounds);
    const moved = shiftAlignment(align, 10, 0);
    expect(moved.longitude).toBeGreaterThan(align.longitude);
    expect(moved.latitude).toBeCloseTo(align.latitude, 6);
  });

  it('keeps a 500 m move and stops at the wide cap', () => {
    const within = nudgeOffset(ZERO_OFFSET, 500, -500);
    expect(within.east).toBe(500);
    expect(within.north).toBe(-500);
    const capped = nudgeOffset(ZERO_OFFSET, 2500, -2500);
    expect(capped.east).toBe(MAX_OVERLAY_OFFSET_M);
    expect(capped.north).toBe(-MAX_OVERLAY_OFFSET_M);
    expect(MAX_OVERLAY_OFFSET_M).toBeGreaterThanOrEqual(500);
  });

  it('puts a stored offset back on the same metres', () => {
    const align = defaultAlignment(bounds);
    const moved = alignmentFromOffset(align, { east: 500, north: -12.5, rotation: 15, scale: 1 });
    const back = offsetFromAlignment(align, moved);
    expect(back.east).toBeCloseTo(500, 2);
    expect(back.north).toBeCloseTo(-12.5, 2);
    expect(back.rotation).toBeCloseTo(15, 4);
    expect(moved.longitude).toBeGreaterThan(align.longitude);
    expect(moved.latitude).toBeLessThan(align.latitude);
  });

  it('turns further on the large step and speeds up a held arrow', () => {
    expect(rotateStepFor(0.1)).toBe(0.1);
    expect(rotateStepFor(1)).toBe(1);
    expect(rotateStepFor(5)).toBe(5);
    expect(rotateStepFor(25)).toBe(15);
    expect(rotateOffset(ZERO_OFFSET, 15).rotation).toBe(15);
    expect(repeatDelay(280)).toBeLessThan(280);
    expect(repeatDelay(45)).toBe(45);
    expect(offsetSummary({ east: 12.4, north: -3, rotation: 0, scale: 1 })).toBe('E +12.4 m, N -3.0 m');
    expect(formatSigned(0)).toBe('0.0');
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
