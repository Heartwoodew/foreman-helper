import { describe, expect, it } from 'vitest';
import { nearestWorkTarget, pipeWorkLabel, pitWorkLabel } from './workpick.ts';

describe('work picking', () => {
  const pits = [{ id: '2/1A', e: 10, n: 10 }];
  const pipes = [{ id: 'p1', from: '1/1A', to: '1/1B', a: { e: 0, n: 0 }, b: { e: 20, n: 0 } }];

  it('picks the nearest pipe inside the fat hit strip', () => {
    const pick = nearestWorkTarget({ e: 8, n: 3 }, pits, pipes, 2, 4);
    expect(pick?.kind).toBe('pipe');
    if (pick?.kind === 'pipe') expect(pipeWorkLabel(pick.from, pick.to)).toBe('Pipe 1/1A → 1/1B');
  });

  it('picks the pit when the tap is closer to the pit than the pipe', () => {
    const pick = nearestWorkTarget({ e: 10, n: 9 }, pits, pipes, 4, 6);
    expect(pick).toMatchObject({ kind: 'pit', id: '2/1A' });
    expect(pitWorkLabel('2/1A')).toBe('Pit 2/1A');
  });

  it('ignores a tap that misses both', () => {
    expect(nearestWorkTarget({ e: 40, n: 40 }, pits, pipes, 3, 4)).toBeNull();
  });
});
