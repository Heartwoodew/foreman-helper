import { describe, expect, it } from 'vitest';
import { applySurvey, distanceMetres, lineProgress, pipeLength, progressPercent, surveyBook } from './survey.ts';
import type { LogRecord } from './state.ts';

describe('Teviot stormwater setout', () => {
  it('keeps the 1A pit that two sheets agree on, and reads 1D to 1J from OPW-C-432', () => {
    const book = surveyBook();
    const pit = book.structures.find((row) => row.id === '3/1A');
    expect(pit).toMatchObject({ e: 8635.338, n: 32303.711, verified: true, line: '1A' });
    const west = book.structures.find((row) => row.id === '1/1D');
    const south = book.structures.find((row) => row.id === '5/1F');
    const join = book.structures.find((row) => row.id === '4/1A');
    expect(west?.verified).toBe(true);
    expect(south?.verified).toBe(true);
    expect(book.lines.find((line) => line.id === '1J')?.covered).toBe(true);
    expect(book.lines.find((line) => line.id === 'TG5')?.covered).toBe(false);
    expect(distanceMetres({ e: south!.e!, n: south!.n! }, { e: join!.e!, n: join!.n! })).toBeCloseTo(21.7, 0);
    const ids = book.structures.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('measures a pipe from the setout when the sheet length is blank', () => {
    const survey = applySurvey({ structures: {}, pipes: {} });
    const pipe = survey.pipes.find((row) => row.id === '1F-5');
    const byId = new Map(survey.structures.map((row) => [row.id, row]));
    expect(pipe?.grade).toBe(0.48);
    expect(pipe?.material).toBe('PP SN8');
    expect(pipeLength(pipe!, byId)).toBeCloseTo(21.7, 0);
  });

  it('rolls the newest daily log up to a line status', () => {
    const survey = applySurvey(undefined);
    const log = (date: string, status: 'excavated' | 'laid'): LogRecord => ({
      id: date,
      date,
      notes: '',
      photoIds: [],
      ticks: {},
      fields: {},
      projectId: 'civcorp-greenbank',
      work: { lineIds: ['1A'], structureIds: ['3/1A'], status, box: null },
    });
    const rows = lineProgress(survey, [log('2026-12-01', 'excavated'), log('2026-12-02', 'laid')]);
    expect(rows.find((row) => row.id === '1A')?.status).toBe('laid');
    expect(progressPercent(rows)).toBeGreaterThan(0);
    expect(progressPercent(rows)).toBeLessThan(100);
  });
});
