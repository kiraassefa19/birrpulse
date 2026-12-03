import { BucketHistoryRow, NetWorthPoint, RateMonth, YearSummary } from '@/application/analytics/history';
import { barHeight, bucketCell, bucketSummary, defaultYear, enoughForNetWorth, enoughForRate, everyLabel, keptText, markAction, netWorthLine, netWorthSummary, nextText, paidMonths, rateBars, rateSummary, rowHeadline, rowSpoken, splitHistoryRows, subscriptionsSummary, topYearBuckets, yearBars, yearChangeText } from '@/application/longer-view';

const fmt = (v: number) => `${Math.round(v / 100).toLocaleString('en-US')} ETB`;
const months = Array.from({ length: 6 }, (_, i) => new Date(2026, 4 + i, 1));
const row = (o: Partial<BucketHistoryRow> & { spent?: number[]; limit?: number }): BucketHistoryRow => {
  const spent = o.spent ?? [0, 0, 0, 0, 0, 0];
  const limit = o.limit ?? 210_000;
  return {
    id: 'eat', label: 'Eating out', color: '#fff', icon: 'cup', fixed: false, overCount: 0, judged: 5, typical: 270_000, avgSpent: 0,
    ...o,
    months: months.map((month, i) => ({ month, allocated: limit, spent: spent[i]!, base: 0, over: spent[i]! > limit, active: true, partial: i === 5 })),
  };
};

describe('bucket history cells', () => {
  it('marks over, within, unused, unfinished and months without data, each with a label', () => {
    const r = row({ spent: [300_000, 100_000, 0, 100_000, 100_000, 50_000] });
    expect(bucketCell(r, 0)).toMatchObject({ kind: 'OVER', judged: true, icon: 'alert' });
    expect(bucketCell(r, 1)).toMatchObject({ kind: 'WITHIN', icon: 'check' });
    expect(bucketCell(r, 2)).toMatchObject({ kind: 'UNUSED', glyph: '-' });
    expect(bucketCell(r, 5)).toMatchObject({ kind: 'UNFINISHED', judged: false });
    r.months[1]!.active = false;
    expect(bucketCell(r, 1)).toMatchObject({ kind: 'NO_DATA', judged: false });
  });

  it('reads a fixed bucket as paid or not paid, never over', () => {
    const r = row({ fixed: true, limit: 500_000, spent: [500_000, 0, 250_000, 600_000, 500_000, 0] });
    expect(bucketCell(r, 0).kind).toBe('PAID');
    expect(bucketCell(r, 1).kind).toBe('UNPAID');
    expect(bucketCell(r, 2).kind).toBe('PART_PAID');
    expect(bucketCell(r, 3).kind).toBe('PAID');
    expect(paidMonths(r)).toBe(3);
    expect(rowHeadline({ ...r, judged: 5 })).toBe('Paid 3 of 5 months');
  });

  it('folds buckets with no spending in the window and leaves savings out', () => {
    const rows = [row({ id: 'a', spent: [0, 0, 0, 0, 0, 1] }), row({ id: 'b' }), row({ id: 'SAVINGS', spent: [1, 1, 1, 1, 1, 1] })];
    const { shown, unused } = splitHistoryRows(rows);
    expect(shown.map((r) => r.id)).toEqual(['a']);
    expect(unused.map((r) => r.id)).toEqual(['b']);
  });

  it('speaks the headline and every month', () => {
    const r = row({ overCount: 3, judged: 4 });
    expect(rowHeadline(r)).toBe('Over in 3 of 4 months');
    expect(rowSpoken(r)).toContain('Eating out. Over in 3 of 4 months.');
    expect(rowSpoken(r)).toContain('Oct month not finished, not judged');
  });
});

describe('bucket summary', () => {
  it('says how often it went over, what it usually needs and its limit', () => {
    expect(bucketSummary(row({ overCount: 3, judged: 4 }), fmt)).toBe('Eating out went over in 3 of the last 4 months. It usually needs about 2,700 ETB; its limit is 2,100 ETB.');
  });
  it('handles none over, one month, and nothing to judge', () => {
    expect(bucketSummary(row({ overCount: 0, judged: 4 }), fmt)).toContain('stayed within its limit in all 4 finished months');
    expect(bucketSummary(row({ overCount: 1, judged: 1 }), fmt)).toContain('went over its limit last month');
    expect(bucketSummary(row({ judged: 0 }), fmt)).toContain('at least one full month');
  });
  it('reads a fixed bucket as paid', () => {
    const r = row({ fixed: true, limit: 500_000, spent: [500_000, 500_000, 0, 500_000, 500_000, 0], judged: 5, typical: 500_000 });
    expect(bucketSummary(r, fmt)).toBe('Eating out was paid in 4 of the last 5 months. It usually needs about 5,000 ETB; its limit is 5,000 ETB.');
  });
  it('masks amounts through the formatter it is given', () => {
    expect(bucketSummary(row({ overCount: 2, judged: 4 }), () => '•••• ETB')).not.toMatch(/\d{2},/);
  });
});

describe('year view', () => {
  const rm = (i: number, income: number, spent: number): YearSummary['months'][number] => ({ month: new Date(2026, i, 1), income, spent, rate: income > 0 ? (income - spent) / income : null, active: income + spent > 0 });
  const summary = { year: 2026, months: Array.from({ length: 12 }, (_, i) => rm(i, i < 3 ? 1000 : 0, i < 3 ? 400 : 0)), income: 3000, spent: 1200, kept: 1800, rate: 0.6, buckets: [{ id: 'a', spent: 700 }, { id: undefined, spent: 300 }, { id: 'b', spent: 200 }], incomeChange: null, spentChange: 0.25, years: [2026] } as unknown as YearSummary;

  it('scales bars against the tallest and keeps stubs visible', () => {
    const bars = yearBars(summary, 100);
    expect(bars).toHaveLength(12);
    expect(bars[0]).toMatchObject({ incomeHeight: 100, spentHeight: 40, letter: 'J' });
    expect(bars[5]).toMatchObject({ incomeHeight: 0, spentHeight: 0 });
    expect(barHeight(1, 1000, 100)).toBe(3);
  });
  it('says nothing without a comparison and words the change otherwise', () => {
    expect(yearChangeText('Income', null, 2026)).toBeNull();
    expect(yearChangeText('Spending', 0.25, 2026)).toBe('Spending up 25% on 2025');
    expect(yearChangeText('Spending', -0.1, 2026)).toBe('Spending down 10% on 2025');
  });
  it('picks this year when it has data, else the latest', () => {
    expect(defaultYear([2026, 2025], new Date(2026, 5, 1))).toBe(2026);
    expect(defaultYear([2025, 2024], new Date(2026, 5, 1))).toBe(2025);
    expect(defaultYear([], new Date(2026, 5, 1))).toBe(2026);
  });
  it('lists top buckets with shares, names unsorted spending and folds the rest', () => {
    const { items, rest } = topYearBuckets(summary, [{ id: 'a', label: 'Food', color: '#1', icon: 'cart' }, { id: 'b', label: 'Fun', color: '#2', icon: 'heart' }], 2);
    expect(items.map((b) => b.label)).toEqual(['Food', 'Unsorted']);
    expect(items[0]!.share).toBeCloseTo(700 / 1200);
    expect(rest).toMatchObject({ count: 1, spent: 200 });
  });
  it('words the share kept', () => {
    expect(keptText(0.18)).toBe('18% of income kept');
    expect(keptText(-0.2)).toBe('Spent more than came in');
    expect(keptText(null)).toBe('No income yet');
  });
});

describe('share of income kept', () => {
  const s = (rates: Array<number | null>): RateMonth[] => rates.map((rate, i) => ({ month: new Date(2026, i, 1), income: rate === null ? 0 : 1000, spent: 0, rate }));
  it('draws kept months above zero and overspent months below, with no bar for months without income', () => {
    const { bars, upSpace, downSpace } = rateBars(s([0.5, -0.25, null]), 100);
    expect(upSpace + downSpace).toBe(100);
    expect(bars[0]).toMatchObject({ up: upSpace, down: 0, negative: false });
    expect(bars[1]).toMatchObject({ up: 0, negative: true });
    expect(bars[1]!.down).toBeGreaterThan(0);
    expect(bars[2]).toMatchObject({ up: 0, down: 0, rate: null });
  });
  it('cuts a wild month at 100% so it cannot flatten the rest', () => {
    const { bars } = rateBars(s([0.2, -5]), 100);
    expect(bars[1]!.clipped).toBe(true);
    expect(bars[1]!.down).toBeGreaterThan(bars[0]!.up);
  });
  it('needs two months and gives one spoken summary', () => {
    expect(enoughForRate(s([0.1]))).toBe(false);
    expect(enoughForRate(s([0.1, null, -0.2]))).toBe(true);
    expect(rateSummary(s([0.4, -0.1]))).toBe('In Feb you spent 10% more than came in. Over 2 months the average is 15% kept. In 1 month you spent more than came in: Feb.');
  });
});

describe('money over time', () => {
  const p = (i: number, total: number): NetWorthPoint => ({ month: new Date(2026, i, 1), at: new Date(2026, i, 28), total, accounts: 1 });
  it('needs two points and says plainly what moved', () => {
    expect(enoughForNetWorth([p(0, 1)])).toBe(false);
    expect(netWorthSummary([p(0, 100_000), p(1, 250_000)], fmt)).toBe('Across your accounts you have 2,500 ETB, up 1,500 ETB since Jan.');
    expect(netWorthSummary([p(0, 100_000), p(1, 50_000)], fmt)).toContain('down 500 ETB');
  });
  it('lays the line out with the lowest at the bottom and a flat series in the middle', () => {
    const line = netWorthLine([p(0, 0), p(1, 100), p(2, 50)], 100, 50, 0);
    expect(line.points[0]).toEqual({ x: 0, y: 50 });
    expect(line.points[1]).toEqual({ x: 50, y: 0 });
    expect(netWorthLine([p(0, 5), p(1, 5)], 100, 50).points.map((q) => q.y)).toEqual([25, 25]);
  });
});

describe('repeating payments', () => {
  it('words how often and the next date', () => {
    expect(everyLabel(30)).toBe('monthly');
    expect(everyLabel(7)).toBe('weekly');
    expect(everyLabel(45)).toBe('every 45 days');
    expect(nextText({ nextExpected: undefined })).toBe('Next date not known');
    expect(nextText({ nextExpected: new Date(2026, 10, 12) }, new Date(2026, 10, 1))).toBe('Next around 12 Nov');
    expect(nextText({ nextExpected: new Date(2026, 9, 12) }, new Date(2026, 10, 1))).toBe('Was expected around 12 Oct');
  });
  it('offers mark, unmark or nothing', () => {
    expect(markAction({ marked: false, source: 'DETECTED' })).toBe('MARK');
    expect(markAction({ marked: false, source: 'BILL' })).toBe('MARK');
    expect(markAction({ marked: true, source: 'MARKED' })).toBe('UNMARK');
    expect(markAction({ marked: true, source: 'BILL' })).toBeNull();
  });
  it('totals a month and a year', () => {
    expect(subscriptionsSummary({ items: [{} as never], monthlyTotal: 40_000, yearlyTotal: 480_000 }, fmt)).toBe('Costs you 400 ETB a month, 4,800 ETB a year.');
    expect(subscriptionsSummary({ items: [], monthlyTotal: 0, yearlyTotal: 0 }, fmt)).toBe('Nothing repeating found yet.');
  });
});
