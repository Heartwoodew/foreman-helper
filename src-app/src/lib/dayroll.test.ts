import { describe, expect, it } from 'vitest';
import { hoursWithAttendance, initialDeliveries, needsCrewPrefill, previousDiary, suggestAttendance, withAttendanceFields } from './dayroll.ts';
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

  it('starts a new day’s deliveries empty and keeps an older note', () => {
    expect(initialDeliveries(log({ id: 'new', date: '2026-12-08', deliveryLines: [] }))).toEqual([]);
    expect(initialDeliveries(log({ id: 'old', date: '2026-12-07', fields: { deliveries: 'Aglime\nPipe' } })).map((line) => line.text)).toEqual(['Aglime', 'Pipe']);
  });
});
