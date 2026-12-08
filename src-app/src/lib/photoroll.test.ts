import { describe, expect, it } from 'vitest';
import { photoRollStartsOpen } from './photoroll.ts';

describe('photo roll', () => {
  it('starts collapsed once there are more than six photos', () => {
    expect(photoRollStartsOpen(6, null)).toBe(true);
    expect(photoRollStartsOpen(7, null)).toBe(false);
    expect(photoRollStartsOpen(12, true)).toBe(true);
    expect(photoRollStartsOpen(2, false)).toBe(false);
  });
});
