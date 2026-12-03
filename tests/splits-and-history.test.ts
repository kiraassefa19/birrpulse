import { matchesFilter, bucketFilter } from '@/application/activity-filter';
import { summarizePeriod } from '@/application/analytics/analytics-service';
import { bucketHistory, moneyFlow, netWorthSeries, savingsRateSeries, yearSummary } from '@/application/analytics/history';
import { Bill } from '@/application/bills';
import { raiseLimit, suggestLimitRaises } from '@/application/bucket-suggestions';
import { assignBucket, EMPTY_RULES } from '@/application/categorization';
import { planCycle } from '@/application/pay-cycle';
import { applySplits, bucketParts, cleanSplit, inBucket, sanitizeSplits, setSplit, splitOf, splitRemaining } from '@/application/splits';
import { subscriptions } from '@/application/subscriptions';
import { cloneBuckets, DEFAULT_BUCKETS, totalPercent } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({ id: `s${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `s${n}`, isInternal: false, ...o });
const at = (y: number, m: number, d: number) => new Date(y, m, d, 12);
const salary = (y: number, m: number, d: number, birr = 30_000) => tx({ direction: 'CREDIT', isSalary: true, amount: birr * 100, counterparty: 'EMPLOYER', occurredAt: at(y, m, d) });
const spend = (y: number, m: number, d: number, birr: number, bucket: string, o: Partial<Transaction> = {}) => tx({ amount: birr * 100, occurredAt: at(y, m, d), bucket, counterparty: 'Shop', ...o });
const buckets = cloneBuckets(DEFAULT_BUCKETS).map((b) => ({ ...b, fixed: false }));

describe('a payment shared between buckets', () => {
  const shop = tx({ amount: 1_000_000, fee: 5_000, counterparty: 'Shoa Supermarket' }); // 10,050 net with the fee

  it('goes to each bucket by part, and the parts always add up to what it cost', () => {
    const parts = [{ bucket: 'GROCERIES', amount: 600_000 }, { bucket: 'SHOPPING', amount: 405_000 }];
    const split = { ...shop, splits: parts };
    const got = bucketParts(split);
    expect(got).toEqual([{ bucket: 'GROCERIES', amount: 600_000 }, { bucket: 'SHOPPING', amount: 405_000 }]);
    // Someone paid back 2,000 of it: the parts follow the lower cost and still add up.
    const repaid = bucketParts({ ...split, repaid: 200_000 });
    expect(repaid.reduce((s, p) => s + p.amount, 0)).toBe(805_000);
    expect(repaid[0]!.amount).toBeLessThan(600_000);
  });

  it('is one piece in its own bucket when not split, and nothing special for credits', () => {
    expect(bucketParts(tx({ amount: 5_000, bucket: 'FOOD' }))).toEqual([{ bucket: 'FOOD', amount: 5_000 }]);
    expect(bucketParts(tx({ amount: 5_000, direction: 'CREDIT', splits: [{ bucket: 'A', amount: 1 }, { bucket: 'B', amount: 1 }] }))[0]!.bucket).toBeUndefined();
  });

  it('is only a split when two buckets remain and the parts match the payment exactly', () => {
    expect(cleanSplit([{ bucket: 'A', amount: 600 }, { bucket: 'B', amount: 400 }], 1_000)).toEqual([{ bucket: 'A', amount: 600 }, { bucket: 'B', amount: 400 }]);
    expect(cleanSplit([{ bucket: 'A', amount: 300 }, { bucket: 'A', amount: 700 }], 1_000)).toBeUndefined(); // one bucket after merging
    expect(cleanSplit([{ bucket: 'A', amount: 600 }, { bucket: 'B', amount: 300 }], 1_000)).toBeUndefined(); // 100 short
    expect(cleanSplit([{ bucket: 'A', amount: 600 }, { bucket: 'B', amount: 0 }, { bucket: 'C', amount: 400 }], 1_000)).toHaveLength(2);
    expect(splitRemaining([{ bucket: 'A', amount: 600 }], 1_000)).toBe(400);
  });

  it('is saved with the other choices, shown with the biggest part as its bucket, and cleared by choosing one bucket', () => {
    const parts = [{ bucket: 'GROCERIES', amount: 600_000 }, { bucket: 'SHOPPING', amount: 405_000 }];
    const rules = setSplit(EMPTY_RULES, shop, parts);
    expect(splitOf(rules, shop)).toEqual(parts);
    const [shown] = applySplits([shop], rules);
    expect(shown).toMatchObject({ bucket: 'GROCERIES', splits: parts });
    expect(applySplits([tx({ direction: 'CREDIT', id: shop.id })], rules)[0]!.splits).toBeUndefined();
    const cleared = assignBucket(rules, shop, 'FOOD', false);
    expect(splitOf(cleared, shop)).toBeUndefined();
    expect(cleared.byTx[shop.id]).toBe('FOOD');
    expect(setSplit(rules, shop, null).splits).toEqual({});
  });

  it('counts in each bucket, in summaries and in Activity filters', () => {
    const split = { ...shop, bucket: 'GROCERIES', splits: [{ bucket: 'GROCERIES', amount: 600_000 }, { bucket: 'SHOPPING', amount: 405_000 }] };
    const s = summarizePeriod([salary(2026, 9, 1), split], at(2026, 9, 1), at(2026, 10, 1), buckets);
    expect(s.buckets.find((b) => b.id === 'GROCERIES')!.spent).toBe(600_000);
    expect(s.buckets.find((b) => b.id === 'SHOPPING')!.spent).toBe(405_000);
    expect(s.uncategorizedSpend).toBe(0);
    expect(inBucket(split, 'SHOPPING')).toBe(true);
    expect(matchesFilter(split, bucketFilter('SHOPPING'))).toBe(true);
    expect(matchesFilter(split, bucketFilter('FOOD'))).toBe(false);
  });

  it('keeps the rent half of a shared payment fixed and the food half day to day', () => {
    const fixedBuckets = cloneBuckets(DEFAULT_BUCKETS); // Housing is a monthly bucket
    const trip = tx({ amount: 1_000_000, counterparty: 'Landlord and shop', occurredAt: at(2026, 9, 3), bucket: 'HOUSING', splits: [{ bucket: 'HOUSING', amount: 700_000 }, { bucket: 'FOOD', amount: 300_000 }] });
    const plan = planCycle([salary(2026, 9, 1), trip], { buckets: fixedBuckets, now: at(2026, 9, 6) });
    expect(plan.fixedSpent).toBe(700_000);
    expect(plan.flexibleSpent).toBe(300_000);
  });

  it('survives a damaged file', () => {
    expect(sanitizeSplits({ a: [{ bucket: 'X', amount: 5 }, { bucket: 'Y', amount: 7.4 }], b: [{ bucket: 'X', amount: 5 }], c: 'nope', d: [{ bucket: '', amount: 5 }, { bucket: 'Z', amount: -3 }] })).toEqual({ a: [{ bucket: 'X', amount: 5 }, { bucket: 'Y', amount: 7 }] });
    expect(sanitizeSplits(null)).toEqual({});
  });
});

describe('what happened in each bucket, month by month', () => {
  const now = at(2026, 9, 20); // 20 Oct
  const monthly = [5, 6, 7, 8, 9].flatMap((m) => [salary(2026, m, 1)]);
  const food = [[5, 2_600], [6, 2_800], [7, 2_000], [8, 3_000], [9, 500]].map(([m, birr]) => spend(2026, m!, 5, birr!, 'FOOD'));
  const txs = [...monthly, ...food];

  it('lists the last months with the current one marked as unfinished', () => {
    const h = bucketHistory(txs, buckets, now, 4);
    expect(h.months).toHaveLength(5);
    const row = h.rows.find((r) => r.id === 'FOOD')!;
    expect(row.months.map((m) => m.partial)).toEqual([false, false, false, false, true]);
    expect(row.months.slice(0, 4).map((m) => m.spent)).toEqual([260_000, 280_000, 200_000, 300_000]); // June to September
    expect(row.months[4]!.spent).toBe(50_000); // October, still going
  });

  it('counts the months a bucket went over, judging only finished months with data', () => {
    const row = bucketHistory(txs, buckets, now, 4).rows.find((r) => r.id === 'FOOD')!;
    expect(row.judged).toBe(4);
    expect(row.overCount).toBe(3); // 2,600 / 2,800 / 3,000 against a limit of 2,100; 2,000 was fine
    expect(row.typical).toBe(270_000); // the middle of 2,000 / 2,600 / 2,800 / 3,000
    const empty = bucketHistory([], buckets, now, 4).rows.find((r) => r.id === 'FOOD')!;
    expect(empty.judged).toBe(0);
  });

  it('offers to raise a limit that is missed again and again, only when it fits inside 100%', () => {
    expect(totalPercent(buckets)).toBe(100);
    expect(suggestLimitRaises(bucketHistory(txs, buckets, now, 4), buckets, [])).toEqual([]); // no room left
    const roomy = buckets.map((b) => (b.id === 'OTHER' ? { ...b, share: 0.02 } : b));
    const [s] = suggestLimitRaises(bucketHistory(txs, roomy, now, 4), roomy, []);
    expect(s).toMatchObject({ kind: 'raiseLimit', bucketId: 'FOOD', mode: 'PERCENT', from: 7, to: 10, overCount: 3, months: 4 });
    expect(totalPercent(raiseLimit(roomy, s as never))).toBe(100);
    expect(suggestLimitRaises(bucketHistory(txs, roomy, now, 4), roomy, [s!.id])).toEqual([]);
  });

  it('never suggests raising a monthly bucket or Savings', () => {
    const housing = [5, 6, 7, 8].map((m) => spend(2026, m, 3, 9_000, 'HOUSING'));
    const fixed = cloneBuckets(DEFAULT_BUCKETS).map((b) => (b.id === 'OTHER' ? { ...b, share: 0.02 } : b));
    expect(suggestLimitRaises(bucketHistory([...monthly, ...housing], fixed, now, 4), fixed, []).filter((s) => s.kind === 'raiseLimit' && s.bucketId === 'HOUSING')).toEqual([]);
  });
});

describe('the year and the share of income kept', () => {
  const eq = (id: string) => tx({ amount: 500_000, equb: id, bucket: 'SAVINGS', occurredAt: at(2026, 5, 10) });
  const payout = tx({ direction: 'CREDIT', amount: 6_000_000, equbPayout: true, occurredAt: at(2026, 5, 20) });
  const txs = [
    salary(2025, 5, 1, 20_000), spend(2025, 5, 5, 10_000, 'FOOD'),
    salary(2026, 5, 1), spend(2026, 5, 5, 12_000, 'FOOD'), eq('e'), payout,
    salary(2026, 6, 1), spend(2026, 6, 5, 27_000, 'FOOD'), spend(2026, 6, 6, 1_000, 'SAVINGS'),
  ];

  it('does not count an equb payout as income or a contribution as spending', () => {
    expect(moneyFlow(txs, at(2026, 5, 1), at(2026, 6, 1))).toEqual({ income: 3_000_000, spent: 1_200_000 });
    expect(moneyFlow(txs, at(2026, 6, 1), at(2026, 7, 1))).toEqual({ income: 3_000_000, spent: 2_700_000 }); // the savings bucket is not spending
  });

  it('keeps a rate for each month with data, below zero when more was spent than came in', () => {
    const series = savingsRateSeries([...txs, spend(2026, 7, 5, 40_000, 'FOOD'), salary(2026, 7, 1, 30_000)], at(2026, 7, 20), 12);
    expect(series.map((m) => m.rate!.toFixed(2))).toEqual(['0.60', '0.10', '-0.33']); // June, July, August; 2025 is outside the 12 months
  });

  it('sums a year, picks the best and worst month, and compares with the year before', () => {
    const y = yearSummary(txs, 2026);
    expect(y.income).toBe(6_000_000);
    expect(y.spent).toBe(3_900_000);
    expect(y.kept).toBe(2_100_000);
    expect(y.best?.month.getMonth()).toBe(5);
    expect(y.worst?.month.getMonth()).toBe(6);
    expect(y.incomeChange).toBeCloseTo((6_000_000 - 2_000_000) / 2_000_000);
    expect(y.spentChange).toBeCloseTo((3_900_000 - 1_000_000) / 1_000_000);
    expect(y.buckets[0]).toEqual({ id: 'FOOD', spent: 3_900_000 });
    expect(y.years).toEqual([2026, 2025]);
    expect(yearSummary(txs, 2025).incomeChange).toBeNull();
  });
});

describe('the money across all accounts', () => {
  const bal = (accountHint: string, month: number, day: number, balance: number) => tx({ accountHint, provider: 'CBE', balanceAfter: balance * 100, occurredAt: at(2026, month, day) });

  it('adds each account\'s last known balance at the end of each month, from the month it first appears', () => {
    const txs = [bal('1111', 6, 5, 10_000), bal('1111', 7, 20, 12_000), bal('2222', 7, 3, 3_000), bal('1111', 8, 28, 9_000)];
    const series = netWorthSeries(txs, at(2026, 8, 30), 4);
    expect(series.map((p) => [p.month.getMonth(), p.total / 100, p.accounts])).toEqual([[6, 10_000, 1], [7, 15_000, 2], [8, 12_000, 2]]);
  });

  it('says nothing without balances', () => {
    expect(netWorthSeries([tx({})], at(2026, 8, 30), 4)).toEqual([]);
  });
});

describe('everything that repeats', () => {
  const now = at(2026, 9, 20);
  const water: Bill = { id: 'w', name: 'Water', amount: 80_000, dayFrom: 10, dayTo: 12, payee: 'AAWSA' };
  const monthly = (name: string, birr: number) => [6, 7, 8, 9].map((m) => tx({ amount: birr * 100, counterparty: name, occurredAt: at(2026, m, 5) }));

  it('merges bills, marked payments and guesses into one list, each costing so much a month and a year', () => {
    const txs = [...monthly('Netflix', 400), ...monthly('AAWSA', 800), ...monthly('Tutor Sara', 3_000)];
    const list = subscriptions(txs, ['payee:tutor sara'], [water], now);
    const by = (name: string) => list.items.find((i) => i.name === name)!;
    expect(by('Water')).toMatchObject({ source: 'BILL', monthlyCost: 80_000 }); // the bill outranks the guess about AAWSA
    expect(by('Tutor Sara')).toMatchObject({ source: 'MARKED', marked: true }); // paid monthly and marked: the mark outranks the guess
    expect(by('Netflix')).toMatchObject({ source: 'DETECTED', marked: false, monthlyCost: 40_000, yearlyCost: 480_000 });
    expect(list.items.filter((i) => i.name === 'AAWSA' || i.name === 'Water')).toHaveLength(1);
    expect(list.items[0]!.name).toBe('Tutor Sara'); // biggest first
    expect(list.yearlyTotal).toBe(list.monthlyTotal * 12);
  });

  it('leaves out equb contributions and savings, which are not subscriptions', () => {
    const equb = [6, 7, 8, 9].map((m) => tx({ amount: 500_000, counterparty: 'Selam Equb', equb: 'e', occurredAt: at(2026, m, 5) }));
    expect(subscriptions(equb, [], [], now).items).toEqual([]);
  });

  it('lists a marked payee even before three payments show a pattern', () => {
    const list = subscriptions([tx({ amount: 300_000, counterparty: 'Tutor Sara', occurredAt: at(2026, 9, 5) })], ['payee:tutor sara'], [], now);
    expect(list.items).toEqual([expect.objectContaining({ source: 'MARKED', monthlyCost: 300_000 })]);
  });
});

describe('the plan, for today and this week', () => {
  const base = [salary(2026, 9, 1)];

  it('lists what was spent today, payment by payment, leaving out fixed costs', () => {
    const now = at(2026, 9, 7); // a Wednesday
    const today = spend(2026, 9, 7, 150, 'FOOD', { counterparty: 'Tomoca' });
    const rent = spend(2026, 9, 7, 6_000, 'HOUSING', { counterparty: 'Landlord' });
    const plan = planCycle([...base, today, rent, spend(2026, 9, 6, 300, 'FOOD')], { buckets: cloneBuckets(DEFAULT_BUCKETS), now });
    expect(plan.todayItems.map((i) => [i.tx.counterparty, i.amount])).toEqual([['Tomoca', 15_000]]);
    expect(plan.spentToday).toBe(15_000);
  });

  it('works out what is safe for the rest of the week, Monday to Sunday', () => {
    const wed = planCycle(base, { buckets, now: at(2026, 9, 7) });
    expect(wed.weekDays).toBe(5); // Wed to Sun
    expect(wed.weekLeft).toBe(wed.dailyAllowance * 5);
    const mon = planCycle(base, { buckets, now: at(2026, 9, 5) });
    expect(mon.weekDays).toBe(7);
    const sun = planCycle(base, { buckets, now: at(2026, 9, 11) });
    expect(sun.weekDays).toBe(1);
  });

  it('never runs a week past the end of the plan', () => {
    const lastDay = planCycle(base, { buckets, now: at(2026, 9, 31) });
    expect(lastDay.weekDays).toBeLessThanOrEqual(Math.max(1, lastDay.cycle.daysLeft));
  });
});
