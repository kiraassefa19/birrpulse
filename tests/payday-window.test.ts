import { currentCycle, nextWindow, sanitizeWindow, describeWindow, planCycle } from '@/application/pay-cycle';
import { sanitizeSettings } from '@/application/settings';
import { Transaction } from '@/domain/transaction';

const salary = (id: string, y: number, m: number, d: number): Transaction => ({
  id, provider: 'CBE', direction: 'CREDIT', kind: 'TRANSFER', amount: 2_000_000, occurredAt: new Date(y, m, d, 10), sourceSmsId: id, isInternal: false, isSalary: true,
});
const W = { from: 25, to: 28 };
const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');

describe('payday window', () => {
  it('validates the window', () => {
    expect(sanitizeWindow({ from: 25, to: 28 })).toEqual(W);
    expect(sanitizeWindow({ from: 28, to: 25 })).toBeNull();
    expect(sanitizeWindow({ from: 0, to: 5 })).toBeNull();
    expect(sanitizeWindow({ from: 5, to: 32 })).toBeNull();
    expect(sanitizeWindow(undefined)).toBeNull();
    expect(describeWindow({ from: 1, to: 1 })).toBe('around the 1st');
    expect(describeWindow(W)).toBe('between the 25th and 28th');
  });

  it('expects the next window the month after the salary', () => {
    const n = nextWindow(new Date(2026, 8, 26), W);
    expect([ymd(n.start), ymd(n.end)]).toEqual(['2026-10-25', '2026-10-28']);
  });

  it('treats an early salary as September\'s and still expects the October window', () => {
    expect(ymd(nextWindow(new Date(2026, 8, 20), W).end)).toBe('2026-10-28');
  });

  it('treats a late salary (3 October) as September\'s, so the next window is still October', () => {
    expect(ymd(nextWindow(new Date(2026, 9, 3), W).end)).toBe('2026-10-28');
  });

  it('shortens the window in short months', () => {
    expect(ymd(nextWindow(new Date(2027, 0, 29), { from: 30, to: 31 }).end)).toBe('2027-2-28');
  });

  it('is not overdue while inside the window, and flags it as expected', () => {
    const txs = [salary('a', 2026, 7, 27), salary('b', 2026, 8, 26)];
    const c = currentCycle(txs, new Date(2026, 9, 26, 9), 'PAYDAY', W);
    expect(c).toMatchObject({ overdue: false, expectedNow: true });
    expect(ymd(c.end)).toBe('2026-10-28');
  });

  it('is only overdue after the last day of the window', () => {
    const txs = [salary('b', 2026, 8, 26)];
    expect(currentCycle(txs, new Date(2026, 9, 28, 20), 'PAYDAY', W).overdue).toBe(false);
    expect(currentCycle(txs, new Date(2026, 9, 29, 8), 'PAYDAY', W).overdue).toBe(true);
  });

  it('waits quietly before the window opens', () => {
    const c = currentCycle([salary('b', 2026, 8, 26)], new Date(2026, 9, 10), 'PAYDAY', W);
    expect(c).toMatchObject({ overdue: false, expectedNow: false });
    expect(c.daysLeft).toBeGreaterThan(0);
  });

  it('starts a new cycle the day an early salary lands', () => {
    const txs = [salary('b', 2026, 8, 26), salary('c', 2026, 9, 22)];
    const c = currentCycle(txs, new Date(2026, 9, 22, 12), 'PAYDAY', W);
    expect(ymd(c.start)).toBe('2026-10-22');
    expect(ymd(c.end)).toBe('2026-11-28');
  });

  it('without a window behaves as before', () => {
    const c = currentCycle([salary('b', 2026, 8, 26)], new Date(2026, 9, 10), 'PAYDAY');
    expect(ymd(c.end)).toBe('2026-10-26');
  });

  it('feeds the plan', () => {
    const plan = planCycle([salary('b', 2026, 8, 26)], { period: 'PAYDAY', now: new Date(2026, 9, 27), payWindow: W });
    expect(plan.cycle.expectedNow).toBe(true);
  });

  it('is kept by settings, and bad values are dropped', () => {
    expect(sanitizeSettings({ payday: W }).payday).toEqual(W);
    expect(sanitizeSettings({ payday: { from: 40, to: 2 } }).payday).toBeNull();
    expect(sanitizeSettings({}).payday).toBeNull();
  });
});

describe('payday outlook', () => {
  const { paydayOutlook } = require('@/application/pay-cycle');
  it('has nothing before any salary', () => {
    expect(paydayOutlook([], null, new Date(2026, 9, 10))).toBeUndefined();
  });

  it('expects the same day next month without a window', () => {
    const o = paydayOutlook([salary('a', 2026, 8, 26)], null, new Date(2026, 9, 10));
    expect(ymd(o.from)).toBe('2026-10-26');
    expect(ymd(o.to)).toBe('2026-10-26');
    expect(o.last.amount).toBe(2_000_000);
  });

  it('expects the window when there is one, and ignores future-dated salary', () => {
    const o = paydayOutlook([salary('a', 2026, 8, 26), salary('b', 2026, 10, 25)], W, new Date(2026, 9, 10));
    expect([ymd(o.from), ymd(o.to)]).toEqual(['2026-10-25', '2026-10-28']);
  });
});
