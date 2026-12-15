import { describe, expect, it } from 'vitest';
import { formatAuDate, formatLogDate, parseAuDate } from './dates.ts';

describe('Australian dates', () => {
  it('prints and reads DD/MM/YYYY', () => {
    expect(formatAuDate('2026-12-15')).toBe('15/12/2026');
    expect(parseAuDate('15/12/2026')).toBe('2026-12-15');
    expect(parseAuDate('15/12/26')).toBeNull();
    expect(parseAuDate('31/02/2026')).toBeNull();
    expect(formatLogDate('2026-12-15')).toBe('Tue 15 Dec 2026');
  });
});
