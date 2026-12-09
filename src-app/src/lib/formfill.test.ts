import { describe, expect, it } from 'vitest';
import {
  applyFormExtract,
  emptyExtract,
  emptyGuard,
  hoursText,
  isoDate,
  matchRoster,
  parseFormExtract,
  undoFormFill,
  type FormExtract,
  type RosterHit,
} from './formfill.ts';
import type { LogRecord } from './state.ts';

const roster: RosterHit[] = [
  { id: 'dave', name: 'Dave Nguyen', kind: 'crew' },
  { id: 'sam', name: 'Sam Lee', kind: 'crew' },
  { id: 'sam2', name: 'Sam Patel', kind: 'crew' },
  { id: 'ex', name: '20t Excavator', kind: 'plant' },
];

function day(partial: Partial<LogRecord> = {}): LogRecord {
  return {
    id: 'day',
    date: '2026-12-10',
    notes: '',
    photoIds: [],
    prestartPhotoIds: ['pre-1'],
    ticks: {},
    fields: {},
    projectId: 'civcorp-greenbank',
    attendance: [
      { id: 'pred', name: 'Predicted Pat', kind: 'crew', onSite: true, hours: '', notes: '', predicted: true },
    ],
    deliveryLines: [],
    ...partial,
  };
}

function extract(partial: Partial<FormExtract> = {}): FormExtract {
  return { ...emptyExtract(), ...partial };
}

describe('form fill', () => {
  it('reads a messy model payload into a form', () => {
    const parsed = parseFormExtract({
      date: '10/12/2026',
      weather: ' Fine ',
      start: '7:00',
      crew: [{ name: 'Dave', hours: '7:00-15:30' }, { name: '  ' }],
      deliveries: 'Pipe\nAglime',
      hazards: 'Open trench',
    });
    expect(parsed.date).toBe('2026-12-10');
    expect(parsed.weather).toBe('Fine');
    expect(parsed.start).toBe('07:00');
    expect(parsed.crew).toEqual([{ name: 'Dave', hours: '7:00-15:30', notes: '' }]);
    expect(parsed.deliveries).toEqual(['Pipe', 'Aglime']);
    expect(isoDate('31/02/2026')).toBe('');
    expect(hoursText('7:00-15:30')).toBe('8.5');
    expect(hoursText('0700-1530')).toBe('8.5');
    expect(hoursText('illegible')).toBe('');
  });

  it('maps a unique name and leaves two Sams alone', () => {
    expect(matchRoster('dave', roster, 'crew')?.name).toBe('Dave Nguyen');
    expect(matchRoster('excavator', roster, 'plant')?.id).toBe('ex');
    expect(matchRoster('Sam', roster, 'crew')).toBeNull();
  });

  it('fills empty diary fields and replaces a predicted crew', () => {
    const guard = emptyGuard();
    const fill = applyFormExtract(
      day(),
      extract({
        weather: 'Fine, 28°',
        start: '07:00',
        finish: '15:30',
        area: 'Line 1A',
        work: 'Laid 600 pipe',
        hazards: 'Open trench',
        crew: [{ name: 'Dave', hours: '8', notes: 'Operator' }],
        plant: [{ name: 'Excavator', hours: '6', notes: '' }],
        deliveries: ['600 class 4 pipe'],
        notes: 'Wet ground',
      }),
      roster,
      guard,
    );
    expect(fill.record.fields.weather).toBe('Fine, 28°');
    expect(fill.record.fields.start).toBe('07:00');
    expect(fill.record.fields.chainage).toBe('Line 1A. Laid 600 pipe');
    expect(fill.record.fields.hazards).toBe('Open trench');
    expect(fill.record.notes).toBe('Wet ground');
    expect(fill.record.attendance?.map((row) => row.name)).toEqual(['Dave Nguyen', '20t Excavator']);
    expect(fill.record.attendance?.find((row) => row.kind === 'crew')).toMatchObject({ id: 'dave', hours: '8' });
    expect(fill.record.attendance?.find((row) => row.kind === 'crew')?.predicted).toBeUndefined();
    expect(fill.record.deliveryLines?.map((line) => line.text)).toEqual(['600 class 4 pipe']);
    expect(fill.record.prestartPhotoIds).toEqual(['pre-1']);
    expect(fill.changes.map((change) => change.label)).toContain('Weather Fine, 28°');
    expect(fill.changes.map((change) => change.label)).toContain('Dave Nguyen, 8 h');
  });

  it('does not overwrite a field or a confirmed person', () => {
    const guard = emptyGuard();
    guard.fields.add('weather');
    const fill = applyFormExtract(
      day({
        notes: 'Already written',
        fields: { weather: 'Showers', chainage: 'Ch 20' },
        attendance: [{ id: 'sam', name: 'Sam Lee', kind: 'crew', onSite: true, hours: '4', notes: '' }],
      }),
      extract({
        weather: 'Fine',
        notes: 'From the form',
        area: 'Somewhere else',
        crew: [{ name: 'Dave Nguyen', hours: '10', notes: '' }],
        start: '06:30',
      }),
      roster,
      guard,
    );
    expect(fill.record.fields.weather).toBe('Showers');
    expect(fill.record.fields.chainage).toBe('Ch 20');
    expect(fill.record.notes).toBe('Already written');
    expect(fill.record.attendance?.find((row) => row.id === 'sam')?.hours).toBe('4');
    expect(fill.record.attendance?.some((row) => row.name === 'Dave Nguyen')).toBe(true);
    expect(fill.record.fields.start).toBe('06:30');
    const undone = undoFormFill({ ...fill.record, prestartPhotoIds: ['pre-1', 'pre-2'] }, fill.previous);
    expect(undone.fields.start).toBeUndefined();
    expect(undone.attendance?.map((row) => row.name)).toEqual(['Sam Lee']);
    expect(undone.prestartPhotoIds).toEqual(['pre-1', 'pre-2']);
  });

  it('leaves a hand-edited date and an empty form alone', () => {
    const guard = emptyGuard();
    guard.date = true;
    const dated = applyFormExtract(day(), extract({ date: '2026-12-09' }), roster, guard);
    expect(dated.record.date).toBe('2026-12-10');
    expect(dated.changes).toEqual([]);
    const blank = applyFormExtract(day(), emptyExtract(), roster, emptyGuard());
    expect(blank.record.attendance?.[0]?.name).toBe('Predicted Pat');
    expect(blank.changes).toEqual([]);
  });
});
