import { describe, expect, it } from 'vitest';
import { cancelWork, finishWork, openWork, setWorkStatus } from './workprogress.ts';

describe('in-progress work', () => {
  it('keeps a pit open until it is marked finished', () => {
    const opened = openWork({ activeId: null, items: [] }, { id: '2/1A', kind: 'pit', label: 'Pit 2/1A' });
    const laid = setWorkStatus(opened, '2/1A', 'laid');
    expect(laid.items[0]).toMatchObject({ status: 'laid', finished: false });
    const done = finishWork(laid, '2/1A');
    expect(done.items[0]?.finished).toBe(true);
    expect(done.activeId).toBeNull();
    const again = openWork(done, { id: '2/1A', kind: 'pit', label: 'Pit 2/1A' });
    expect(again.items.filter((item) => item.id === '2/1A')).toHaveLength(1);
    expect(again.activeId).toBe('2/1A');
  });

  it('drops an item only when cancelled, and can hold two at once', () => {
    const first = openWork({ activeId: null, items: [] }, { id: '2/1A', kind: 'pit', label: 'Pit 2/1A' });
    const both = openWork(first, { id: 'p1', kind: 'pipe', label: 'Pipe 1/1A → 1/1B' });
    expect(both.items.filter((item) => !item.finished)).toHaveLength(2);
    expect(both.activeId).toBe('p1');
    const left = cancelWork(both, 'p1');
    expect(left.items.map((item) => item.id)).toEqual(['2/1A']);
    expect(left.activeId).toBe('2/1A');
  });
});
