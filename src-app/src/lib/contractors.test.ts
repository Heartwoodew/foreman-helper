import { describe, expect, it } from 'vitest';
import { emptyState } from './state.ts';
import { mergeAppState } from './merge.ts';
import {
  addIsoDays,
  contractorNeedsCheck,
  emptyContractor,
  emptyJob,
  expiryAlertCount,
  expiryStatus,
  mergeContractors,
} from './contractors.ts';

const today = '2026-12-02';

function contractor(expiry: Partial<ReturnType<typeof emptyContractor>> = {}) {
  return { ...emptyContractor(), id: 'c1', company: 'Creek Drainage', ...expiry };
}

describe('licence and insurance expiry', () => {
  it('treats blank dates as no alert, today as due, and yesterday as expired', () => {
    expect(expiryStatus('', today)).toBe('none');
    expect(expiryStatus('2026-12-02', today)).toBe('due');
    expect(expiryStatus('2026-12-01', today)).toBe('expired');
  });

  it('flags a date inside 30 days and clears the day after', () => {
    const limit = addIsoDays(today, 30);
    expect(limit).toBe('2027-01-01');
    expect(expiryStatus(limit, today)).toBe('due');
    expect(expiryStatus(addIsoDays(today, 31), today)).toBe('ok');
    expect(expiryStatus('2027-06-01', today)).toBe('ok');
  });

  it('counts a contractor once when any licence or insurance is due or expired', () => {
    const fine = contractor({ qbccExpiry: '2027-06-01', liabilityExpiry: '2027-06-01', workcoverExpiry: '2027-06-01' });
    const due = contractor({ id: 'c2', qbccExpiry: '2026-12-20', liabilityExpiry: '2027-06-01', workcoverExpiry: '2027-06-01' });
    const expired = contractor({ id: 'c3', workcoverExpiry: '2026-11-01' });
    const blank = contractor({ id: 'c4' });
    expect(contractorNeedsCheck(fine, today)).toBe(false);
    expect(contractorNeedsCheck(due, today)).toBe(true);
    expect(contractorNeedsCheck(expired, today)).toBe(true);
    expect(contractorNeedsCheck(blank, today)).toBe(false);
    expect(expiryAlertCount([fine, due, expired, blank], today)).toBe(2);
  });
});

describe('contractor merge', () => {
  it('keeps both companies and the later insurance date', () => {
    const local = contractor({ qbccExpiry: '2026-01-01', notes: 'Brings a tipper' });
    const cloud = contractor({ id: 'c2', company: 'Bay Concrete', qbccExpiry: '2027-01-01' });
    const same = contractor({ qbccExpiry: '2027-08-01', notes: 'White card sighted' });
    const merged = mergeContractors([local, same], [cloud, contractor({ qbccExpiry: '2026-05-01', notes: 'White card sighted' })]);
    expect(merged.map((item) => item.company).sort()).toEqual(['Bay Concrete', 'Creek Drainage']);
    expect(merged.find((item) => item.id === 'c1')?.qbccExpiry).toBe('2027-08-01');
    expect(merged.find((item) => item.id === 'c1')?.notes).toContain('tipper');
    const state = mergeAppState(
      { ...emptyState(), contractors: [local], jobs: [{ ...emptyJob(), id: 'j1', name: 'Pad 3' }] },
      emptyState(),
    );
    expect(state.contractors).toHaveLength(1);
    expect(state.jobs[0]?.name).toBe('Pad 3');
  });
});
