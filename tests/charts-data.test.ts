import { computeInsights, monthRange, monthTrend } from '@/application/analytics/insights';
import { cumulative, paceComparison } from '@/application/analytics/pace';
import { Transaction } from '@/domain/transaction';

const tx = (y: number, m: number, d: number, birr: number, o: Partial<Transaction> = {}): Transaction => ({
  id: `t${Math.random()}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: birr * 100, occurredAt: new Date(y, m, d, 12), sourceSmsId: 'x', isInternal: false, ...o,
});

describe('pace', () => {
  it('adds up a series', () => {
    expect(cumulative([10, 0, 5])).toEqual([10, 10, 15]);
    expect(cumulative([])).toEqual([]);
  });

  it('compares with last month at the same day', () => {
    expect(paceComparison([100, 0, 50, 0], [20, 20, 20, 20, 20], 3)).toEqual({ spent: 150, before: 60, difference: 90, day: 3 });
    expect(paceComparison([10, 10], [100, 0, 0], 2).difference).toBe(20 - 100);
  });

  it('carries a shorter previous month from its last day, and clamps the day', () => {
    expect(paceComparison(new Array(31).fill(1), new Array(28).fill(2), 31)).toMatchObject({ before: 56, spent: 31 });
    expect(paceComparison([5, 5], [1], 99)).toMatchObject({ day: 2, spent: 10, before: 1 });
    expect(paceComparison([5], [], 1).before).toBe(0);
  });

  it('is fed by the month before in the insights', () => {
    const ins = computeInsights([tx(2026, 8, 2, 100), tx(2026, 9, 1, 50)], monthRange(new Date(2026, 9, 15), 0), undefined, new Date(2026, 9, 15));
    expect(ins.previousDailySpend).toHaveLength(30);
    expect(ins.previousDailySpend[1]).toBe(10_000);
    expect(ins.dailySpend[0]).toBe(5_000);
  });
});

describe('six month trend', () => {
  it('lists months oldest first with income and spending, leaving out own transfers', () => {
    const txs = [
      tx(2026, 9, 5, 100), tx(2026, 9, 6, 200, { direction: 'CREDIT' }), tx(2026, 9, 7, 999, { isInternal: true }),
      tx(2026, 7, 5, 40), tx(2026, 4, 1, 10), tx(2026, 2, 1, 777),
    ];
    const t = monthTrend(txs, monthRange(new Date(2026, 9, 15), 0), 6);
    expect(t.map((m) => m.label)).toEqual(['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']);
    expect(t[5]).toMatchObject({ spent: 10_000, income: 20_000 });
    expect(t[3]).toMatchObject({ spent: 4_000 });
    expect(t[0]).toMatchObject({ spent: 1_000 });
    expect(t.reduce((s, m) => s + m.spent, 0)).toBe(10_000 + 4_000 + 1_000); // March is outside the window
  });

  it('ends on the month being viewed, so past months can be browsed', () => {
    const t = monthTrend([tx(2026, 8, 3, 70)], monthRange(new Date(2026, 9, 15), -1), 3);
    expect(t.map((m) => m.label)).toEqual(['Jul', 'Aug', 'Sep']);
    expect(t[2]!.spent).toBe(7_000);
  });
});

describe('export range', () => {
  const { exportSince } = require('@/application/csv-export');
  const now = new Date(2026, 9, 15, 12);
  it('starts where the choice says', () => {
    expect(exportSince('ALL', now)).toBeUndefined();
    expect(exportSince('MONTH', now)).toEqual(new Date(2026, 9, 1));
    expect(exportSince('90D', now)).toEqual(new Date(2026, 6, 17));
  });
});
