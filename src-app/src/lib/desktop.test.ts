import { describe, expect, it } from 'vitest';
import { desktopCommand } from './desktop.ts';

describe('desktop shortcuts', () => {
  it('opens a new entry on Ctrl+N and leaves typing alone', () => {
    expect(desktopCommand({ key: 'n', ctrlKey: true, metaKey: false, altKey: false, target: null })).toBe('new-entry');
    expect(desktopCommand({ key: 'N', ctrlKey: true, metaKey: false, altKey: false, target: null })).toBe('new-entry');
    expect(desktopCommand({ key: 'n', ctrlKey: false, metaKey: false, altKey: false, target: null })).toBeNull();
    const field = { tagName: 'INPUT', isContentEditable: false } as unknown as HTMLElement;
    expect(desktopCommand({ key: 'n', ctrlKey: true, metaKey: false, altKey: false, target: field })).toBeNull();
  });
});
