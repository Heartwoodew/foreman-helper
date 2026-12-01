import type { AppState } from './state.ts';

export const BACKUP_APP = 'foreman-field-helper';
export const BACKUP_VERSION = 1;

export type BackupPhoto = {
  id: string;
  name: string;
  type: string;
  dataUrl: string;
};

export type BackupFile = {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  state: AppState;
  photos: BackupPhoto[];
};

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export function validateBackup(data: unknown): { ok: true; file: BackupFile } | { ok: false; error: string } {
  if (!data || typeof data !== 'object') return { ok: false, error: 'That file is not a Field Helper backup.' };
  const record = data as Partial<BackupFile>;
  if (record.app !== BACKUP_APP) return { ok: false, error: 'That JSON file is not a Foreman Field Helper backup.' };
  if (record.version !== BACKUP_VERSION) {
    return { ok: false, error: `This app reads backup version ${BACKUP_VERSION}. The file is version ${String(record.version)}.` };
  }
  if (!record.state || typeof record.state !== 'object') return { ok: false, error: 'The backup has no site records.' };
  if (!Array.isArray(record.photos)) return { ok: false, error: 'The backup photo list is missing.' };
  for (const photo of record.photos) {
    if (!photo || typeof photo.id !== 'string' || typeof photo.dataUrl !== 'string') {
      return { ok: false, error: 'A photo in the backup is incomplete.' };
    }
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,/.exec(photo.dataUrl);
    if (!match || !IMAGE_TYPES.has(match[1] ?? '')) {
      return { ok: false, error: 'A backup photo is not a JPEG, PNG, WEBP or GIF.' };
    }
  }
  return { ok: true, file: record as BackupFile };
}
