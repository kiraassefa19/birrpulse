import { BillOccurrence } from '@/application/bills';
import { homeAttention, lastDaysSpend, weekChange } from '@/application/home-summary';
import { Transaction } from '@/domain/transaction';

const NOW = new Date(2026, 9, 10, 15);
const spend = (daysAgo: number, birr: number, o: Partial<Transaction> = {}): Transaction => ({
  id: `t${Math.random()}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: birr * 100, occurredAt: new Date(2026, 9, 10 - daysAgo, 9), sourceSmsId: 'x', isInternal: false, ...o,
});

describe('last days of spending', () => {
  it('lays out the days oldest first, ending today', () => {
    const out = lastDaysSpend([spend(0, 100), spend(0, 50), spend(2, 30), spend(6, 10), spend(7, 999)], NOW);
    expect(out).toEqual([1_000, 0, 0, 0, 3_000, 0, 15_000]);
  });

  it('leaves out money in, own transfers and old or future payments', () => {
    expect(lastDaysSpend([spend(0, 100, { direction: 'CREDIT' }), spend(0, 100, { isInternal: true }), spend(-1, 100), spend(30, 100)], NOW).every((v) => v === 0)).toBe(true);
  });

  it('compares this week with last', () => {
    const w = weekChange([spend(1, 100), spend(3, 100), spend(8, 100)], NOW);
    expect(w).toMatchObject({ thisWeek: 20_000, lastWeek: 10_000, change: 1 });
    expect(weekChange([spend(1, 100)], NOW).change).toBeNull();
  });
});

describe('what needs attention on Home', () => {
  const bill = (name: string, state: BillOccurrence['state']) => ({ bill: { id: name, name, amount: 100, dayFrom: 1, dayTo: 1 }, start: NOW, end: NOW, state, daysToStart: 0 }) as BillOccurrence;
  const bucket = (id: string, over: boolean, allocated = 100) => ({ id, label: id, color: '#fff', allocated, sharePct: 0, spent: over ? allocated + 1 : 0, saved: 0, remaining: 0, overspent: over, carried: 0, icon: "tag" as const, fixed: false, moved: 0 });

  it('says nothing when all is well', () => {
    expect(homeAttention({ unsorted: 0, bills: [bill('Rent', 'PAID'), bill('Water', 'UPCOMING')], buckets: [bucket('Needs', false)] })).toEqual([]);
  });

  it('lists unpaid bills first, then over-limit buckets, then unsorted payments', () => {
    const items = homeAttention({ unsorted: 4, bills: [bill('Rent', 'OVERDUE'), bill('Water', 'DUE')], buckets: [bucket('Wants', true)] }, 5);
    expect(items.map((i) => i.id)).toEqual(['bills-overdue', 'over-Wants', 'bills-due', 'unsorted']);
    expect(items[0]).toMatchObject({ text: 'Rent may be unpaid', target: { kind: 'bills' } });
    expect(items[1]).toMatchObject({ target: { kind: 'bucket', id: 'Wants' } });
    expect(items[3]).toMatchObject({ text: '4 payments need a bucket', target: { kind: 'unsorted' } });
  });

  it('groups several bills, ignores savings and buckets without a limit, and caps the list', () => {
    const items = homeAttention({ unsorted: 1, bills: [bill('A', 'OVERDUE'), bill('B', 'OVERDUE')], buckets: [bucket('SAVINGS', true), bucket('Free', true, 0), bucket('X', true), bucket('Y', true), bucket('Z', true)] });
    expect(items).toHaveLength(3);
    expect(items[0]!.text).toBe('2 bills may be unpaid');
    expect(items.some((i) => i.id === 'over-SAVINGS' || i.id === 'over-Free')).toBe(false);
  });
});
