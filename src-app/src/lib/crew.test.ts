import { describe, expect, it } from 'vitest';
import { addIsoDays } from './contractors.ts';
import { crewAlertCount, crewNeedsCheck, emptyCrewMember, hoursWithJobShifts, type CrewMember } from './crew.ts';
import { emptyJob } from './contractors.ts';
import type { HourEntry } from './state.ts';

const today = '2026-12-02';

function member(tickets: CrewMember['tickets']): CrewMember {
  return { ...emptyCrewMember(), id: 'p1', name: 'Sam Lee', tickets };
}

describe('crew ticket expiry', () => {
  it('uses the same 30-day window as contractor insurance', () => {
    const limit = addIsoDays(today, 30);
    const clear = member([{ id: 't1', kind: 'White card', number: 'WC1', expiry: addIsoDays(today, 31) }]);
    const due = member([{ id: 't2', kind: 'First aid', number: 'FA9', expiry: limit }]);
    const expired = member([{ id: 't3', kind: 'HR truck', number: '123', expiry: '2026-12-01' }]);
    const blank = member([{ id: 't4', kind: 'Excavator VOC', number: '', expiry: '' }]);
    expect(crewNeedsCheck(clear, today)).toBe(false);
    expect(crewNeedsCheck(due, today)).toBe(true);
    expect(crewNeedsCheck(expired, today)).toBe(true);
    expect(crewNeedsCheck(blank, today)).toBe(false);
    expect(crewNeedsCheck(member([{ id: 'a', kind: 'White card', number: '1', expiry: '2027-06-01' }, { id: 'b', kind: 'TMI', number: '2', expiry: today }]), today)).toBe(true);
    expect(crewAlertCount([clear, due, expired, blank], today)).toBe(2);
  });
});

describe('job crew hours', () => {
  it('writes a crew tally row and replaces it when the shift changes', () => {
    const job = { ...emptyJob(), id: 'j1', name: 'Pad 3', crewIds: ['p1'], shifts: [{ id: 's1', crewId: 'p1', date: '2026-12-02', hours: 8 }] };
    const crew = [{ id: 'p1', name: 'Sam Lee' }];
    const first = hoursWithJobShifts([], job, crew);
    expect(first).toEqual<HourEntry[]>([{ id: 'shift:s1', date: '2026-12-02', name: 'Sam Lee', kind: 'crew', hours: 8, notes: 'Job: Pad 3' }]);
    const edited = { ...job, shifts: [{ id: 's1', crewId: 'p1', date: '2026-12-02', hours: 6 }] };
    const second = hoursWithJobShifts([{ ...first[0], hours: 8 }, { id: 'plant-1', date: '2026-12-02', name: 'Excavator', kind: 'plant', hours: 4, notes: '' }], edited, crew, job);
    expect(second.find((row) => row.id === 'shift:s1')?.hours).toBe(6);
    expect(second.some((row) => row.id === 'plant-1')).toBe(true);
    expect(second.filter((row) => row.id === 'shift:s1')).toHaveLength(1);
  });
});
