import { formatDay, messagesInRange, parseDay, resolveSyncRange, sendersFor, SyncRange } from '@/application/range-sync';
import { cloneDefaults } from '@/application/settings';
import { sms } from './fixtures';

const now = new Date(2026, 9, 5, 16, 37); // 5 Oct 2026
const ok = (r: ReturnType<typeof resolveSyncRange>): SyncRange => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('typed dates', () => {
  it('reads year-first and day-first dates', () => {
    expect(parseDay('2026-09-01')).toEqual(new Date(2026, 8, 1));
    expect(parseDay(' 01/09/2026 ')).toEqual(new Date(2026, 8, 1));
    expect(parseDay('1-9-2026')).toEqual(new Date(2026, 8, 1));
  });

  it('rejects dates that do not exist or are not dates', () => {
    for (const bad of ['2026-02-30', '2026-13-01', 'yesterday', '', '01/09/26']) expect(parseDay(bad)).toBeUndefined();
  });

  it('formats a day the way the fields expect', () => {
    expect(formatDay(new Date(2026, 8, 1))).toBe('2026-09-01');
  });
});

describe('periods', () => {
  it('covers last month from its first to its last day', () => {
    const r = ok(resolveSyncRange('LAST_MONTH', now));
    expect(r.from).toEqual(new Date(2026, 8, 1));
    expect(r.to).toEqual(new Date(2026, 8, 30, 23, 59, 59, 999));
  });

  it('runs "this month" and "last 7 days" up to the end of today', () => {
    expect(ok(resolveSyncRange('THIS_MONTH', now)).from).toEqual(new Date(2026, 9, 1));
    const week = ok(resolveSyncRange('LAST_7', now));
    expect(week.from).toEqual(new Date(2026, 8, 29));
    expect(week.to).toEqual(new Date(2026, 9, 5, 23, 59, 59, 999));
  });

  it('includes the whole of both custom days', () => {
    const r = ok(resolveSyncRange('CUSTOM', now, { from: '2026-03-10', to: '2026-03-12' }));
    expect(r).toEqual({ from: new Date(2026, 2, 10), to: new Date(2026, 2, 12, 23, 59, 59, 999) });
  });

  it('explains a custom period it cannot use', () => {
    expect(resolveSyncRange('CUSTOM', now, { from: 'x', to: '2026-03-12' })).toHaveProperty('error');
    expect(resolveSyncRange('CUSTOM', now, { from: '2026-03-12', to: '2026-03-10' })).toEqual({ error: 'From must be on or before To.' });
    expect(resolveSyncRange('CUSTOM', now, { from: '2027-01-01', to: '2027-01-02' })).toEqual({ error: 'From is in the future.' });
  });
});

describe('choosing messages', () => {
  const providers = cloneDefaults().providers;
  const range: SyncRange = { from: new Date(2026, 8, 1), to: new Date(2026, 8, 30, 23, 59, 59, 999) };
  const inbox = [
    sms('1', 'CBE', 'in range', new Date(2026, 8, 15)),
    sms('2', 'CBE', 'too early', new Date(2026, 7, 31, 23, 59)),
    sms('3', 'CBE', 'last minute', new Date(2026, 8, 30, 23, 59)),
    sms('4', 'Awash Bank', 'other bank', new Date(2026, 8, 15)),
    sms('5', 'MOM', 'not a bank', new Date(2026, 8, 15)),
  ];

  it('keeps only the chosen bank inside the period, both ends included', () => {
    expect(messagesInRange(inbox, sendersFor(providers, 'CBE'), range).map((m) => m.id)).toEqual(['1', '3']);
  });

  it('reads every enabled bank when none is chosen, but never other senders', () => {
    expect(messagesInRange(inbox, sendersFor(providers), range).map((m) => m.id)).toEqual(['1', '3', '4']);
  });

  it('reads nothing for a bank that is turned off', () => {
    const off = providers.map((p) => (p.id === 'CBE' ? { ...p, enabled: false } : p));
    expect(sendersFor(off, 'CBE')).toEqual([]);
  });
});
