import { describe, expect, it } from 'vitest';
import { groundAtPixel, matchSights, preferredTargets, proposeAlignment, solveAlignment, updateLock, type AlignCandidate, type GroundSight } from './aralign.ts';
import { detectSiteFeatures } from './arvision.ts';
import type { StructureRow } from './survey.ts';
import type { LogRecord } from './state.ts';

const pit = (id: string, e: number, n: number): AlignCandidate => ({ kind: 'pit', id, label: `Pit ${id}`, e, n });
const pipe = (id: string, e: number, n: number, bearing: number, label = '300 PP run'): AlignCandidate => ({
  kind: 'pipe',
  id,
  label,
  e,
  n,
  bearing,
});

describe('auto-align solver', () => {
  it('shifts the phone so one seen pit lands on the design pit', () => {
    const sights: GroundSight[] = [{ kind: 'pit', e: 10, n: 20, confidence: 0.8 }];
    const solved = solveAlignment(matchSights(sights, [pit('1/1J', 12, 21)]));
    expect(solved).not.toBeNull();
    expect(solved!.offsetE).toBeCloseTo(2, 4);
    expect(solved!.offsetN).toBeCloseTo(1, 4);
    expect(solved!.label).toContain('Pit 1/1J');
    expect(solved!.confidence).not.toBe('low');
  });

  it('uses a pipe run for heading and a pit for position', () => {
    const sights: GroundSight[] = [
      { kind: 'pit', e: 0, n: 0, confidence: 0.9 },
      { kind: 'pipe', e: 5, n: 5, bearing: 10, confidence: 0.8 },
    ];
    const pool = [pit('1/1J', 1, -0.5), pipe('1J-1', 6, 4, 0)];
    const solved = proposeAlignment(sights, pool);
    expect(solved).not.toBeNull();
    expect(solved!.headingOffset).toBeCloseTo(-10, 4);
    expect(solved!.offsetE).toBeCloseTo(1, 4);
    expect(solved!.offsetN).toBeCloseTo(-0.5, 4);
    expect(solved!.label).toContain('300 PP run');
    expect(solved!.confidence).toBe('high');
  });

  it('fixes heading and shift from two pit matches', () => {
    const sights: GroundSight[] = [
      { kind: 'pit', e: 0, n: 0, confidence: 0.9 },
      { kind: 'pit', e: 0, n: 10, confidence: 0.9 },
    ];
    const pool = [pit('1/1J', 2, 1), pit('2/1J', 2, 11)];
    const solved = solveAlignment(matchSights(sights, pool));
    expect(solved!.headingOffset).toBeCloseTo(0, 4);
    expect(solved!.offsetE).toBeCloseTo(2, 4);
    expect(solved!.offsetN).toBeCloseTo(1, 4);
    expect(solved!.confidence).toBe('high');
  });

  it('turns a rotated pair of pits onto the design bearing', () => {
    const sights: GroundSight[] = [
      { kind: 'pit', e: 0, n: 0, confidence: 0.9 },
      { kind: 'pit', e: 6, n: 0, confidence: 0.8 },
    ];
    const pool = [pit('1/1J', 0, 0), pit('2/1J', 0, 6)];
    const solved = solveAlignment(matchSights(sights, pool));
    expect(solved!.headingOffset).toBeCloseTo(-90, 3);
  });

  it('ignores a design pit further than 10 m', () => {
    const sights: GroundSight[] = [{ kind: 'pit', e: 0, n: 0, confidence: 0.9 }];
    expect(matchSights(sights, [pit('9/9Z', 40, 0)])).toEqual([]);
  });

  it('prefers a laid pit or a field correction, and falls back when none are marked', () => {
    const structures = [
      { id: '1/1J', correction: { note: 'field' } },
      { id: '2/1A' },
    ] as StructureRow[];
    const logs = [
      { work: { structureIds: ['3/1A'], lineIds: ['1A'], status: 'laid' } },
      { work: { structureIds: ['4/1A'], lineIds: ['1B'], status: 'excavated' } },
    ] as LogRecord[];
    const preferred = preferredTargets(structures, logs);
    expect(preferred.pits).toEqual(expect.arrayContaining(['1/1J', '3/1A']));
    expect(preferred.pits).not.toContain('4/1A');
    expect(preferred.lines).toEqual(['1A']);
  });

  it('holds a jump over 3 m until the same fix repeats', () => {
    const steady = {
      offsetE: 0,
      offsetN: 0,
      headingOffset: 0,
      label: 'Pit 1/1J',
      confidence: 'high' as const,
      residual: 0.4,
      note: 'High.',
    };
    const first = updateLock(null, steady, 0, 1_000);
    expect(first.lock?.offsetE).toBe(0);
    const jump = { ...steady, offsetE: 5, note: 'jump' };
    const held = updateLock(first.lock, jump, 0, 2_000);
    expect(held.lock?.offsetE).toBe(0);
    expect(held.held).toMatch(/Held/);
    const again = updateLock(held.lock, jump, held.streak, 3_000);
    expect(again.lock?.offsetE).toBe(0);
    const accepted = updateLock(again.lock, jump, again.streak, 4_000);
    expect(accepted.lock?.offsetE).toBeCloseTo(5, 4);
  });

  it('eases a small correction instead of jumping', () => {
    const previous = updateLock(
      null,
      { offsetE: 0, offsetN: 0, headingOffset: 0, label: 'Pit 1/1J', confidence: 'high', residual: 0.2, note: '' },
      0,
      1,
    ).lock;
    const next = updateLock(
      previous,
      { offsetE: 1, offsetN: 0, headingOffset: 0, label: 'Pit 1/1J', confidence: 'high', residual: 0.2, note: '' },
      0,
      2,
    );
    expect(next.lock!.offsetE).toBeCloseTo(0.2, 4);
  });

  it('drops a pixel that looks above the horizon', () => {
    expect(groundAtPixel(200, 100, 400, 800, { heading: 0, pitch: 20, roll: 0 }, { e: 0, n: 0 }, 65)).toBeNull();
  });
});

describe('pit and pipe detection', () => {
  it('finds a dark pit opening and a straight trench edge', () => {
    const width = 80;
    const height = 60;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let index = 0; index < width * height; index += 1) {
      data[index * 4] = 170;
      data[index * 4 + 1] = 150;
      data[index * 4 + 2] = 120;
      data[index * 4 + 3] = 255;
    }
    for (let y = 36; y < 52; y += 1) {
      for (let x = 30; x < 48; x += 1) {
        const pixel = (y * width + x) * 4;
        data[pixel] = 25;
        data[pixel + 1] = 25;
        data[pixel + 2] = 25;
      }
    }
    for (let y = 20; y < 58; y += 1) {
      for (let x = 8; x < 11; x += 1) {
        const pixel = (y * width + x) * 4;
        data[pixel] = 40;
        data[pixel + 1] = 40;
        data[pixel + 2] = 40;
      }
    }
    const hits = detectSiteFeatures({ width, height, data });
    const opening = hits.find((hit) => hit.kind === 'pit' || hit.kind === 'grate');
    expect(opening).toBeTruthy();
    expect(opening!.x).toBeGreaterThan(30);
    expect(opening!.x).toBeLessThan(48);
    expect(hits.some((hit) => hit.kind === 'pipe')).toBe(true);
  });
});
