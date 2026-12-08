export const PHOTO_ROLL_KEY = 'ffh-photo-rolls';
export const PHOTO_ROLL_COLLAPSE_AFTER = 6;

export function photoRollStartsOpen(count: number, remembered: boolean | null): boolean {
  if (remembered !== null) return remembered;
  return count <= PHOTO_ROLL_COLLAPSE_AFTER;
}

export function readPhotoRollOpen(key: string): boolean | null {
  try {
    const raw = localStorage.getItem(PHOTO_ROLL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return typeof parsed[key] === 'boolean' ? parsed[key] : null;
  } catch {
    return null;
  }
}

export function writePhotoRollOpen(key: string, open: boolean): void {
  try {
    const raw = localStorage.getItem(PHOTO_ROLL_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    localStorage.setItem(PHOTO_ROLL_KEY, JSON.stringify({ ...parsed, [key]: open }));
  } catch {
    return;
  }
}
