/** Keyboard actions for a wide window. The phone does not use these. */

export type DesktopCommand = 'new-entry';

export function desktopCommand(event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: EventTarget | null }): DesktopCommand | null {
  if (event.altKey) return null;
  if (!(event.ctrlKey || event.metaKey)) return null;
  if (event.key.toLowerCase() !== 'n') return null;
  const target = event.target;
  if (target && typeof target === 'object') {
    const field = target as { tagName?: string; isContentEditable?: boolean };
    const tag = field.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || field.isContentEditable) return null;
  }
  return 'new-entry';
}
