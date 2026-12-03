import { computeInsights, monthRange } from '@/application/analytics/insights';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (day: number, direction: 'DEBIT' | 'CREDIT', birr: number, o: Partial<Transaction> = {}, month = 9): Transaction => ({
  id: `t${++n}`,
  provider: 'CBE',
  direction,
  kind: 'PAYMENT',
  amount: birr * 100,
  occurredAt: new Date(2026, month, day, 12),
  sourceSmsId: `s${n}`,
  isInternal: false,
  ...o,
});

const now = new Date(2026, 9, 10, 12); // 10 Oct 2026
const range = monthRange(now);

describe('insights', () => {
  const txs = [
    tx(1, 'CREDIT', 10_000),
    tx(2, 'DEBIT', 1_000, { counterparty: 'Tomoca Coffee', bucket: 'WANTS' }),
    tx(3, 'DEBIT', 500, { counterparty: 'tomoca coffee' }),
    tx(5, 'DEBIT', 2_000, { counterparty: 'Landlord', provider: 'TELEBIRR' }),
    tx(6, 'DEBIT', 3_000, { isInternal: true }),
    tx(15, 'DEBIT', 800, { counterparty: 'Sep Shop' }, 8),
    tx(20, 'CREDIT', 4_000, {}, 8),
  ];
  const i = computeInsights(txs, range, undefined, now);

  it('excludes internal transfers and computes totals', () => {
    expect(i.current.income).toBe(1_000_000);
    expect(i.current.expenses).toBe(350_000);
    expect(i.savingsRate).toBeCloseTo(0.65);
  });

  it('computes pace and projection from elapsed days', () => {
    expect(i.avgDailySpend).toBe(35_000);
    expect(i.projectedSpend).toBe(35_000 * 31);
    expect(i.today).toBe(10);
  });

  it('compares with the previous month', () => {
    expect(i.expenseChange).toBeCloseTo((350_000 - 80_000) / 80_000);
    expect(i.incomeChange).toBeCloseTo((1_000_000 - 400_000) / 400_000);
  });

  it('builds a daily series and merges payees case-insensitively', () => {
    expect(i.dailySpend).toHaveLength(31);
    expect(i.dailySpend[1]).toBe(100_000);
    expect(i.dailySpend[5]).toBe(0);
    expect(i.topPayees[0]).toMatchObject({ name: 'Landlord', total: 200_000 });
    expect(i.topPayees[1]).toMatchObject({ total: 150_000, count: 2 });
  });

  it('splits by provider and finds the biggest expense', () => {
    expect(i.byProvider.find((p) => p.provider === 'TELEBIRR')?.spent).toBe(200_000);
    expect(i.biggestExpense?.counterparty).toBe('Landlord');
  });

  it('handles finished months and empty previous periods', () => {
    const past = computeInsights(txs, monthRange(now, -1), undefined, now);
    expect(past.isCurrent).toBe(false);
    expect(past.projectedSpend).toBeNull();
    expect(past.avgDailySpend).toBe(Math.round(80_000 / 30));
    const empty = computeInsights([], range, undefined, now);
    expect(empty.savingsRate).toBeNull();
    expect(empty.expenseChange).toBeNull();
    expect(empty.biggestExpense).toBeNull();
  });
});
