import { describe, expect, it } from 'vitest';
import {
  carryNote,
  clearCarriedDiary,
  confirmAttendance,
  hasRealDiaryEntry,
  hoursWithAttendance,
  initialDeliveries,
  needsCrewPrefill,
  predictAttendance,
  prefillNewDiary,
  previousDiary,
  settlePredictions,
  shouldPredict,
  suggestAttendance,
  withAttendanceFields,
} from './dayroll.ts';
import type { LogRecord } from './state.ts';

function log(partial: Partial<LogRecord> & { id: string; date: string }): LogRecord {
  return {
    notes: '',
    photoIds: [],
    ticks: {},
    fields: {},
    projectId: 'civcorp-greenbank',
    ...partial,
  };
}

describe('daily roster', () => {
  it('ticks the roster and yesterday’s people on a new log', () => {
    const yesterday = log({
      id: 'y',
      date: '2026-12-07',
      fields: { plant: 'Excavator, 6 h' },
    });
    const rows = suggestAttendance({
      crew: [{ id: 'sam', name: 'Sam' }],
      roster: [{ id: 'roller', name: 'Roller', kind: 'plant' }],
      excluded: [],
      previous: yesterday,
    });
    expect(rows.map((row) => `${row.kind}:${row.name}:${row.onSite}`)).toEqual(['crew:Sam:true', 'plant:Excavator:true', 'plant:Roller:true']);
    expect(needsCrewPrefill(log({ id: 'new', date: '2026-12-08' }))).toBe(true);
    expect(needsCrewPrefill(log({ id: 'old', date: '2026-12-08', fields: { crew: 'Sam' } }))).toBe(false);
    expect(needsCrewPrefill(log({ id: 'set', date: '2026-12-08', attendance: [] }))).toBe(false);
    expect(previousDiary([yesterday, log({ id: 'older', date: '2026-12-01' })], 'civcorp-greenbank', '2026-12-08')?.id).toBe('y');
  });

  it('keeps an unticked person out of the hours tally', () => {
    const record = withAttendanceFields(
      log({
        id: 'today',
        date: '2026-12-08',
        attendance: [
          { id: 'sam', name: 'Sam', kind: 'crew', onSite: true, hours: '8', notes: 'Pits' },
          { id: 'ex', name: 'Excavator', kind: 'plant', onSite: false, hours: '6', notes: '' },
        ],
        deliveryLines: [],
      }),
    );
    expect(record.fields.crew).toContain('Sam');
    expect(record.fields.plant).toBe('');
    const hours = hoursWithAttendance([{ id: 'manual', date: '2026-12-08', name: 'Truck', kind: 'plant', hours: 2, notes: '' }], record);
    expect(hours.map((entry) => entry.name)).toEqual(['Sam', 'Truck']);
    expect(hours.find((entry) => entry.name === 'Sam')?.hours).toBe(8);
  });

  it('suggests people who were on most recent working days, and leaves them out of the hours', () => {
    const day = (date: string, names: string[]): LogRecord =>
      log({
        id: date,
        date,
        attendance: names.map((name) => ({ id: name, name, kind: 'crew' as const, onSite: true, hours: '8', notes: '' })),
      });
    const records = [day('2026-12-01', ['Sam', 'Once']), day('2026-12-02', ['Sam']), day('2026-12-03', ['Sam']), day('2026-12-04', ['Sam', 'Alex']), day('2026-12-07', ['Sam', 'Alex'])];
    const predicted = predictAttendance(records, 'civcorp-greenbank', '2026-12-08');
    expect(predicted.map((row) => row.name)).toEqual(['Alex', 'Sam']);
    expect(predicted.every((row) => row.predicted)).toBe(true);
    const record = withAttendanceFields(log({ id: 'today', date: '2026-12-08', attendance: predicted, deliveryLines: [] }));
    expect(record.fields.crew).toBe('');
    expect(hoursWithAttendance([], record)).toEqual([]);
    const confirmed = withAttendanceFields(log({ id: 'today', date: '2026-12-08', attendance: confirmAttendance(predicted), deliveryLines: [] }));
    expect(confirmed.fields.crew).toContain('Sam');
    expect(shouldPredict(log({ id: 'past', date: '2026-12-01' }), '2026-12-08')).toBe(false);
    expect(shouldPredict(log({ id: 'today', date: '2026-12-08', fields: { crew: 'Sam' } }), '2026-12-08')).toBe(false);
  });

  it('confirms a prediction when the first real note is written', () => {
    const open = log({
      id: 'today',
      date: '2026-12-08',
      attendance: [{ id: 'sam', name: 'Sam', kind: 'crew', onSite: true, hours: '', notes: '', predicted: true }],
      deliveryLines: [],
    });
    expect(hasRealDiaryEntry(open)).toBe(false);
    expect(settlePredictions(open).attendance?.[0]?.predicted).toBe(true);
    const started = settlePredictions({ ...open, fields: { weather: 'Fine' } });
    expect(started.attendance?.[0]?.predicted).toBeUndefined();
    expect(started.fields.crew).toContain('Sam');
  });

  it('starts a new day’s deliveries empty and keeps an older note', () => {
    expect(initialDeliveries(log({ id: 'new', date: '2026-12-08', deliveryLines: [] }))).toEqual([]);
    expect(initialDeliveries(log({ id: 'old', date: '2026-12-07', fields: { deliveries: 'Aglime\nPipe' } })).map((line) => line.text)).toEqual(['Aglime', 'Pipe']);
  });

  it('copies yesterday’s crew, machines, hours and repeating site details onto a blank diary', () => {
    const yesterday = log({
      id: 'y',
      date: '2026-12-14',
      notes: 'Hold on the lime',
      photoIds: ['shot'],
      pins: [{ photoId: 'shot' }],
      ticks: { signed: true },
      fields: {
        weather: 'Storm',
        start: '07:00',
        finish: '15:30',
        chainage: 'Line 1A, ch 40–80',
        hazards: 'Live services',
        delays: 'Rain hold',
        visitors: 'Inspector',
        deliveries: 'Aglime',
        crew: 'Sam · 8 h · pits at $45',
        plant: 'Excavator, 6 h',
      },
      attendance: [
        { id: 'sam', name: 'Sam', kind: 'crew', onSite: true, hours: '8', notes: 'pits at $45 an hour' },
        { id: 'ex', name: 'Excavator', kind: 'plant', onSite: true, hours: '6', notes: '' },
        { id: 'off', name: 'Off', kind: 'crew', onSite: false, hours: '8', notes: '' },
      ],
      work: { lineIds: ['1A'], structureIds: ['1/1J'], status: 'laid', box: null },
    });
    const older = log({
      id: 'older',
      date: '2026-12-11',
      fields: { chainage: 'Old area', start: '06:00' },
      attendance: [{ id: 'old', name: 'Old', kind: 'crew', onSite: true, hours: '4', notes: '' }],
    });
    const other = log({
      id: 'other',
      date: '2026-12-14',
      projectId: 'other-job',
      fields: { chainage: 'Not this job' },
      attendance: [{ id: 'x', name: 'Elsewhere', kind: 'crew', onSite: true, hours: '8', notes: '' }],
    });
    const blank = log({ id: 'today', date: '2026-12-15', deliveryLines: [] });
    const copied = prefillNewDiary(blank, [older, other, yesterday]);
    expect(carryNote('2026-12-14')).toBe('Copied from Mon 14 Dec, edit as needed');
    expect(copied.carriedFrom).toBe('2026-12-14');
    expect(copied.attendance?.map((row) => `${row.kind}:${row.name}:${row.hours}:${row.notes}`)).toEqual([
      'crew:Sam:8:pits at an hour',
      'plant:Excavator:6:',
    ]);
    expect(copied.fields.start).toBe('07:00');
    expect(copied.fields.finish).toBe('15:30');
    expect(copied.fields.chainage).toBe('Line 1A, ch 40–80');
    expect(copied.fields.hazards).toBe('Live services');
    expect(copied.fields.crew).toContain('Sam');
    expect(copied.fields.crew).toContain('8 h');
    expect(copied.fields.plant).toContain('6 h');
    expect(copied.fields.weather).toBeUndefined();
    expect(copied.fields.delays).toBeUndefined();
    expect(copied.fields.visitors).toBeUndefined();
    expect(copied.fields.deliveries).toBe('');
    expect(copied.notes).toBe('');
    expect(copied.photoIds).toEqual([]);
    expect(copied.pins ?? []).toEqual([]);
    expect(copied.ticks).toEqual({});
    expect(copied.work).toEqual({ lineIds: ['1A'], structureIds: ['1/1J'], status: 'laid', box: null });
    expect(copied.fields.crew).not.toContain('$');
    expect(copied.attendance?.[0]?.notes).not.toContain('$');
  });

  it('uses the most recent earlier diary when yesterday has nothing to copy', () => {
    const friday = log({
      id: 'fri',
      date: '2026-12-11',
      fields: { plant: 'Excavator, 6 h', start: '07:00' },
    });
    const emptyYesterday = log({ id: 'sun', date: '2026-12-14', fields: { weather: 'Fine' }, photoIds: ['only-a-photo'] });
    const copied = prefillNewDiary(log({ id: 'mon', date: '2026-12-15' }), [emptyYesterday, friday]);
    expect(copied.carriedFrom).toBe('2026-12-11');
    expect(copied.attendance?.map((row) => `${row.name}:${row.hours}`)).toEqual(['Excavator:6']);
    expect(copied.fields.start).toBe('07:00');
    expect(copied.photoIds).toEqual([]);
  });

  it('does not overwrite a diary that already has entries, and clear drops only the copy', () => {
    const yesterday = log({
      id: 'y',
      date: '2026-12-14',
      fields: { start: '07:00', chainage: 'Line 1A' },
      attendance: [{ id: 'sam', name: 'Sam', kind: 'crew', onSite: true, hours: '8', notes: '' }],
    });
    const started = log({
      id: 'today',
      date: '2026-12-15',
      fields: { weather: 'Fine', crew: 'Alex' },
      attendance: [{ id: 'alex', name: 'Alex', kind: 'crew', onSite: true, hours: '7', notes: '' }],
    });
    expect(prefillNewDiary(started, [yesterday])).toBe(started);
    const blank = prefillNewDiary(log({ id: 'new', date: '2026-12-15', fields: {} }), [yesterday]);
    const cleared = clearCarriedDiary({ ...blank, fields: { ...blank.fields, weather: 'Hot' }, photoIds: ['kept'] });
    expect(cleared.carriedFrom).toBeUndefined();
    expect(cleared.attendance).toEqual([]);
    expect(cleared.fields.start).toBeUndefined();
    expect(cleared.fields.chainage).toBeUndefined();
    expect(cleared.fields.crew).toBe('');
    expect(cleared.fields.weather).toBe('Hot');
    expect(cleared.photoIds).toEqual(['kept']);
    expect(prefillNewDiary(cleared, [yesterday])).toBe(cleared);
  });
});
