import { describe, expect, it } from 'vitest';
import { gradeFromInverts, ruleOfThumbOdMm, ruleOfThumbTrenchWidthMm } from './calcs.ts';
import { runWorkedExamples } from './examples.ts';
import { convert, gradeToPercent, percentToGrade, UNIT_GROUPS } from './units.ts';
import { toCsv } from './csv.ts';
import { validateBackup } from './backup.ts';
import { emptyState } from './state.ts';
import { weekStartIso } from './dates.ts';

describe('worked examples', () => {
  it('every calculator example matches its hand calculation', () => {
    const results = runWorkedExamples();
    const failed = results.filter((result) => !result.ok);
    expect(failed).toEqual([]);
  });
});

describe('grade edge cases', () => {
  it('flags a reverse grade and a flat pipe', () => {
    const reverse = gradeFromInverts({ upstreamInvertM: 10, downstreamInvertM: 10.1, lengthM: 20 });
    expect(reverse.ok).toBe(true);
    if (reverse.ok) expect(reverse.warnings.some((warning) => warning.includes('Reverse'))).toBe(true);
    const flat = gradeFromInverts({ upstreamInvertM: 10, downstreamInvertM: 10, lengthM: 20 });
    expect(flat.ok).toBe(true);
    if (flat.ok) {
      expect(flat.value.oneInX).toBeNull();
      expect(flat.warnings.some((warning) => warning.includes('No fall'))).toBe(true);
    }
  });

  it('rejects a chainage past the pipe', () => {
    const result = gradeFromInverts({ upstreamInvertM: 10, downstreamInvertM: 9.5, lengthM: 20, chainageM: 21 });
    expect(result.ok).toBe(false);
  });
});

describe('trench rules of thumb', () => {
  it('widens with pipe size and stays labelled as a thumb rule in the function names', () => {
    expect(ruleOfThumbTrenchWidthMm(300)).toBe(750);
    expect(ruleOfThumbTrenchWidthMm(600)).toBe(1200);
    expect(ruleOfThumbTrenchWidthMm(1200)).toBe(1950);
    expect(ruleOfThumbOdMm(600)).toBe(720);
  });
});

describe('units', () => {
  it('converts grade, flow and hectares', () => {
    expect(gradeToPercent(0.5, 'percent')).toBe(0.5);
    expect(percentToGrade(0.5, 'oneInX')).toBe(200);
    expect(percentToGrade(0.5, 'mmPerM')).toBe(5);
    expect(gradeToPercent(5, 'mmPerM')).toBe(0.5);
    const flow = UNIT_GROUPS.find((group) => group.id === 'flow');
    const area = UNIT_GROUPS.find((group) => group.id === 'area');
    if (!flow || !area) throw new Error('missing group');
    expect(convert(1, 'ls', 'm3h', flow)).toBeCloseTo(3.6, 6);
    expect(convert(1, 'ha', 'm2', area)).toBe(10000);
  });
});

describe('csv', () => {
  it('escapes commas, quotes, newlines and formula cells', () => {
    const csv = toCsv(['Note', 'Value'], [['plain', 1], ['say "hello", mate', 2], ['line\nbreak', 3], ['=cmd', 4]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"say ""hello"", mate"');
    expect(csv).toContain('"line\nbreak"');
    expect(csv).toContain("'=cmd");
    expect(csv.endsWith('\r\n')).toBe(true);
  });
});

describe('backup', () => {
  it('accepts a valid file and rejects anything else', () => {
    const good = validateBackup({
      app: 'foreman-field-helper',
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      state: emptyState(),
      photos: [{ id: 'p1', name: 'pit.jpg', type: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,aaaa' }],
    });
    expect(good.ok).toBe(true);
    expect(validateBackup({ app: 'other', version: 1 }).ok).toBe(false);
    expect(
      validateBackup({
        app: 'foreman-field-helper',
        version: 1,
        state: emptyState(),
        photos: [{ id: 'p', name: 'x', type: 'text/plain', dataUrl: 'data:text/plain;base64,aaaa' }],
      }).ok,
    ).toBe(false);
  });
});

describe('dates', () => {
  it('starts the week on Monday', () => {
    expect(weekStartIso('2026-12-01')).toBe('2026-11-30');
    expect(weekStartIso('2026-12-06')).toBe('2026-11-30');
  });
});
