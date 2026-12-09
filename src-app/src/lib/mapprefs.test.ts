import { describe, expect, it } from 'vitest';
import { alignmentFromOffset, defaultAlignment, shiftAlignment } from './align.ts';
import { parsePrefs, projectOffset, resolvedAlignment, withProjectOffset, defaultPrefs } from './mapprefs.ts';
import { GREENBANK_PROJECT_ID } from './projects.ts';

const bounds = { minE: 8500, minN: 32240, maxE: 8730, maxN: 32430 };

describe('overlay offset', () => {
  it('keeps each project’s nudge to itself', () => {
    const prefs = withProjectOffset(withProjectOffset(defaultPrefs(), 'site-a', { east: 500, north: 0, rotation: 0, scale: 1 }), 'site-b', {
      east: -12,
      north: 8,
      rotation: 0,
      scale: 1,
    });
    expect(projectOffset(prefs, 'site-a').east).toBe(500);
    expect(projectOffset(prefs, 'site-b')).toMatchObject({ east: -12, north: 8 });
    expect(projectOffset(prefs, 'site-c').east).toBe(0);
    const moved = resolvedAlignment(prefs, 'site-a', bounds);
    const still = resolvedAlignment(prefs, 'site-c', bounds);
    expect(moved.longitude).toBeGreaterThan(still.longitude);
    expect(still.latitude).toBeCloseTo(defaultAlignment(bounds).latitude, 8);
  });

  it('reads an older Greenbank alignment as that project’s offset', () => {
    const base = defaultAlignment(bounds);
    const saved = { ...shiftAlignment(base, 40, -15), rotation: base.rotation + 2 };
    const prefs = parsePrefs(JSON.stringify({ alignment: saved }));
    expect(projectOffset(prefs, GREENBANK_PROJECT_ID).east).toBeCloseTo(40, 2);
    expect(projectOffset(prefs, GREENBANK_PROJECT_ID).north).toBeCloseTo(-15, 2);
    expect(projectOffset(prefs, GREENBANK_PROJECT_ID).rotation).toBeCloseTo(2, 4);
    expect(projectOffset(prefs, 'civcorp-yatala').east).toBe(0);
    const applied = alignmentFromOffset(base, projectOffset(prefs, GREENBANK_PROJECT_ID));
    expect(applied.longitude).toBeCloseTo(saved.longitude, 6);
  });

  it('drops a reset offset', () => {
    const nudged = withProjectOffset(defaultPrefs(), GREENBANK_PROJECT_ID, { east: 5, north: 1, rotation: 0, scale: 1 });
    const reset = withProjectOffset(nudged, GREENBANK_PROJECT_ID, { east: 0, north: 0, rotation: 0, scale: 1 });
    expect(reset.offsets[GREENBANK_PROJECT_ID]).toBeUndefined();
  });
});
