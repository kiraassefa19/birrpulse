import { summarizePeriod } from '@/application/analytics/analytics-service';
import { bucketAlerts } from '@/application/bucket-alerts';
import { addMove, coverOptions, movesFor, removeMove, sanitizeMoves } from '@/application/bucket-moves';
import { bucketState, dailyRoom } from '@/application/bucket-state';
import { setFixedAmount, suggestFixedAmounts, suggestPaydayPeriod } from '@/application/bucket-suggestions';
import { suggestBucket } from '@/application/categorization';
import { planCycle } from '@/application/pay-cycle';
import { sanitizeSettings } from '@/application/settings';
import { cloneBuckets, DEFAULT_BUCKETS, validateBuckets } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `r${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `r${n}`, isInternal: false, ...o,
});
const at = (m: number, d: number) => new Date(2026, m, d, 12);
const salary = (m: number, d: number, birr = 30_000) => tx({ direction: 'CREDIT', isSalary: true, amount: birr * 100, counterparty: 'EMPLOYER', occurredAt: at(m, d) });
const spend = (m: number, d: number, birr: number, bucket: string, o: Partial<Transaction> = {}) => tx({ amount: birr * 100, occurredAt: at(m, d), bucket, ...o });
const buckets = cloneBuckets(DEFAULT_BUCKETS);
const by = (s: { buckets: { id: string }[] }, id: string) => s.buckets.find((b) => b.id === id)! as ReturnType<typeof summarizePeriod>['buckets'][number];

describe('before this month\'s salary arrives', () => {
  // Salary lands on the 25th; on 10 November, November has no salary yet.
  const txs = [salary(9, 25), spend(10, 3, 500, 'GROCERIES')];

  it('plans with last month\'s income instead of leaving every bucket at zero', () => {
    const plan = planCycle(txs, { buckets, now: at(10, 10) });
    expect(plan.summary.baseEstimated).toBe(true);
    expect(plan.summary.budgetBase).toBe(3_000_000);
    expect(by(plan.summary, 'GROCERIES')).toMatchObject({ allocated: 450_000, overspent: false });
    expect(plan.dailyAllowance).toBeGreaterThan(0);
  });

  it('switches to the real salary the day it arrives', () => {
    const plan = planCycle([...txs, salary(10, 25, 32_000)], { buckets, now: at(10, 26) });
    expect(plan.summary.baseEstimated).toBe(false);
    expect(plan.summary.budgetBase).toBe(3_200_000);
  });

  it('suggests budgeting from payday to payday, once, and not for a salary early in the month', () => {
    expect(suggestPaydayPeriod(txs, { budgetPeriod: 'MONTH', dismissed: [] }, at(10, 10))).toMatchObject({ kind: 'paydayPeriod', day: 25 });
    expect(suggestPaydayPeriod(txs, { budgetPeriod: 'PAYDAY', dismissed: [] }, at(10, 10))).toBeUndefined();
    expect(suggestPaydayPeriod(txs, { budgetPeriod: 'MONTH', dismissed: ['period:payday'] }, at(10, 10))).toBeUndefined();
    expect(suggestPaydayPeriod([salary(9, 2)], { budgetPeriod: 'MONTH', dismissed: [] }, at(9, 10))).toBeUndefined();
  });
});

describe('monthly buckets read like bills', () => {
  const housing = { id: 'HOUSING', fixed: true, allocated: 660_000, saved: 0 };

  it('are not paid yet, part paid or paid, never "spending fast" or "getting close"', () => {
    expect(bucketState({ ...housing, spent: 0, overspent: false }, 0.5)).toBe('UNPAID');
    expect(bucketState({ ...housing, spent: 300_000, overspent: false }, 0.5)).toBe('PART_PAID');
    expect(bucketState({ ...housing, spent: 650_000, overspent: false }, 0.2)).toBe('PAID');
    expect(bucketState({ ...housing, spent: 700_000, overspent: true }, 0.2)).toBe('OVER');
    expect(dailyRoom({ ...housing, remaining: 660_000, overspent: false }, 10)).toBeNull();
  });

  it('do not send an "80% used" alert when the rent is paid, only when it goes over', () => {
    const paid = summarizePeriod([salary(9, 1), spend(9, 2, 6_000, 'HOUSING')], at(9, 1), at(10, 1), buckets);
    expect(bucketAlerts(paid, 'c').filter((a) => a.id.includes('HOUSING'))).toEqual([]);
    const over = summarizePeriod([salary(9, 1), spend(9, 2, 7_000, 'HOUSING')], at(9, 1), at(10, 1), buckets);
    expect(bucketAlerts(over, 'c').map((a) => a.id)).toContain('alert:c:HOUSING:100');
  });

  it('offer to become the amount actually paid, once it has been steady for two months', () => {
    const rent = [spend(8, 2, 10_000, 'HOUSING'), spend(9, 2, 10_000, 'HOUSING')];
    const [s] = suggestFixedAmounts(rent, buckets, [], at(10, 5));
    expect(s).toMatchObject({ kind: 'fixedAmount', bucketId: 'HOUSING', amount: 1_000_000 });
    const next = setFixedAmount(buckets, 'HOUSING', 1_000_000);
    expect(() => validateBuckets(next)).not.toThrow();
    expect(suggestFixedAmounts(rent, next, [], at(10, 5))).toEqual([]); // already matches
    expect(suggestFixedAmounts(rent, buckets, [s!.id], at(10, 5))).toEqual([]); // said no
    expect(suggestFixedAmounts([spend(8, 2, 10_000, 'HOUSING'), spend(9, 2, 4_000, 'HOUSING')], buckets, [], at(10, 5))).toEqual([]); // not steady
    expect(suggestFixedAmounts(rent.map((t) => ({ ...t, bucket: 'FOOD' })), buckets, [], at(10, 5))).toEqual([]); // day-to-day bucket
  });
});

describe('covering an overspent bucket', () => {
  const now = at(9, 20);
  const txs = [salary(9, 1), spend(9, 5, 2_600, 'FOOD'), spend(9, 6, 200, 'SHOPPING'), spend(9, 7, 1_000, 'GROCERIES')];
  const base = planCycle(txs, { buckets, now });

  it('offers day-to-day buckets with room first, savings last, and not rent money still to be paid', () => {
    const options = coverOptions(base.summary.buckets, 'FOOD');
    expect(options[0]).toMatchObject({ from: 'GROCERIES', amount: 50_000 }); // Eating out is 500 ETB over its 2,100 limit
    expect(options.map((o) => o.from)).not.toContain('HOUSING');
    expect(options[options.length - 1]!.from).toBe('SAVINGS');
  });

  it('moves the money for this period only, and can be undone', () => {
    const moves = addMove([], base.cycle.start, 'GROCERIES', 'FOOD', 50_000);
    const covered = planCycle(txs, { buckets, now, bucketMoves: moves });
    expect(by(covered.summary, 'FOOD')).toMatchObject({ overspent: false, moved: 50_000, allocated: 260_000 });
    expect(by(covered.summary, 'GROCERIES')).toMatchObject({ moved: -50_000, allocated: 400_000 });
    expect(covered.spendBudget).toBe(base.spendBudget); // nothing new to spend, just moved
    const nextMonth = planCycle([...txs, salary(10, 1)], { buckets, now: at(10, 5), bucketMoves: moves });
    expect(by(nextMonth.summary, 'FOOD').moved).toBe(0);
    expect(movesFor(removeMove(moves, moves[0]!.id), base.cycle.start)).toEqual([]);
  });

  it('adds repeated moves between the same buckets, and survives a reload without moves to deleted buckets', () => {
    const twice = addMove(addMove([], at(9, 1), 'SHOPPING', 'FOOD', 100), at(9, 1), 'SHOPPING', 'FOOD', 200);
    expect(twice).toEqual([expect.objectContaining({ amount: 300, period: '2026-10-01' })]);
    const saved = sanitizeSettings(JSON.parse(JSON.stringify({ bucketMoves: [...twice, { id: 'x', period: '2026-10-01', from: 'GONE', to: 'FOOD', amount: 5 }, { id: 'y', period: 'soon', from: 'SHOPPING', to: 'FOOD', amount: 5 }] })));
    expect(saved.bucketMoves).toEqual(twice);
    expect(sanitizeMoves('nope', buckets)).toEqual([]);
  });
});

describe('bank charges', () => {
  it('go to Other instead of staying unsorted', () => {
    expect(suggestBucket({ direction: 'DEBIT', kind: 'FEE', counterparty: undefined, isInternal: false })).toBe('OTHER');
  });
});
