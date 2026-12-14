import { describe, expect, it } from 'vitest';
import { composeDaily } from './logmail.ts';
import { cleanPhotoNote, noteHadPrice } from './photonote.ts';
import { GREENBANK_PROJECT_ID, seedProjects } from './projects.ts';
import { normaliseState } from './state.ts';
import type { LogRecord, PhotoMeta } from './state.ts';

describe('photo notes', () => {
  it('keeps a short field note and strips prices', () => {
    expect(cleanPhotoNote('  Bedding in, joint homed.  ')).toBe('Bedding in, joint homed.');
    expect(cleanPhotoNote('Pipe down. $240 a metre')).toBe('Pipe down. a metre');
    expect(cleanPhotoNote('cost is 180 dollars for the collar')).toBe('for the collar');
    expect(cleanPhotoNote('AUD 50')).toBe('');
    expect(noteHadPrice('looks good $12')).toBe(true);
    expect(noteHadPrice('joint homed')).toBe(false);
  });

  it('stores the note on the photo and leaves it out of the price', () => {
    const state = normaliseState({
      photoMeta: {
        shot: {
          ...photo(),
          note: 'Trench at 1/1J. Price $400',
        },
      },
    });
    expect(state.photoMeta.shot?.note).toBe('Trench at 1/1J.');
    const project = seedProjects().find((item) => item.id === GREENBANK_PROJECT_ID);
    const record: LogRecord = {
      id: 'day-1',
      date: '2026-12-14',
      notes: '',
      photoIds: ['shot'],
      ticks: {},
      fields: {},
      projectId: GREENBANK_PROJECT_ID,
    };
    const draft = composeDaily({ diary: [record] }, project!, '2026-12-14', state.photoMeta);
    expect(draft.preview).toContain('Trench at 1/1J.');
    expect(draft.preview).not.toContain('$');
    expect(draft.preview).not.toContain('400');
  });
});

function photo(): PhotoMeta {
  return {
    takenAt: '2026-12-14T01:00:00.000Z',
    timeSource: 'added',
    geoSource: 'none',
    projectId: GREENBANK_PROJECT_ID,
    projectName: 'Teviot Rd',
    logId: 'diary',
    entryId: 'day-1',
    entryLabel: 'Daily diary',
    kind: 'work',
    area: '',
    stampedId: 'stamp',
  };
}
