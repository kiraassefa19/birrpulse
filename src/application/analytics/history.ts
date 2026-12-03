import { BucketConfig, BucketId, BucketMove, SAVINGS_BUCKET_ID } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { accountKeyOf } from '../accounts';
import { bucketParts } from '../splits';
import { BudgetBase, summarizePeriod } from './analytics-service';

/**
 * The longer view: how each bucket did month after month, a year at a glance, the share of income kept, and the money
 * across all accounts over time. Calendar months throughout, so months are comparable whatever the budget period is.
 */
const monthStart = (now: Date, back: number): Date => new Date(now.getFullYear(), now.getMonth() - back, 1);
const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
};

export interface HistoryOpts {
  base?: BudgetBase;
  savingsFromSalaryOnly?: boolean;
  moves?: readonly BucketMove[];
}

export interface BucketMonth {
  month: Date;
  allocated: Santim;
  spent: Santim;
  /** The budget base that month's limits came from. */
  base: Santim;
  over: boolean;
  /** Anything happened in the month at all; months before the app had any data are not judged. */
  active: boolean;
  /** The month is still going. */
  partial: boolean;
}

export interface BucketHistoryRow {
  id: BucketId;
  label: string;
  color: string;
  icon: string;
  fixed: boolean;
  months: BucketMonth[];
  /** Completed months the bucket went over its limit, out of `judged`. */
  overCount: number;
  judged: number;
  /** The usual spend in a month it was used. */
  typical: Santim;
  avgSpent: Santim;
}

export interface BucketHistory {
  months: Date[];
  rows: BucketHistoryRow[];
}

/** Each bucket's limit and spending for the last `count` completed months and the current one. */
export function bucketHistory(txs: readonly Transaction[], buckets: readonly BucketConfig[], now: Date = new Date(), count = 6, opts: HistoryOpts = {}): BucketHistory {
  const { base = 'ALL', savingsFromSalaryOnly = true, moves = [] } = opts;
  const months = Array.from({ length: count + 1 }, (_, i) => monthStart(now, count - i));
  const summaries = months.map((from, i) => {
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
    const active = txs.some((t) => t.occurredAt >= from && t.occurredAt < to);
    return { from, active, partial: i === count, summary: summarizePeriod(txs, from, to, buckets, base, savingsFromSalaryOnly, new Date(from.getFullYear(), from.getMonth() - 1, 1), moves) };
  });
  const rows = buckets.map<BucketHistoryRow>((b) => {
    const row = summaries.map<BucketMonth>(({ from, active, partial, summary }) => {
      const s = summary.buckets.find((x) => x.id === b.id)!;
      return { month: from, allocated: s.allocated, spent: s.spent, base: summary.budgetBase, over: !!s.overspent, active, partial };
    });
    const judged = row.filter((m) => m.active && !m.partial && b.id !== SAVINGS_BUCKET_ID);
    const used = judged.filter((m) => m.spent > 0).map((m) => m.spent);
    return {
      id: b.id,
      label: b.label,
      color: b.color,
      icon: b.icon ?? 'tag',
      fixed: !!b.fixed,
      months: row,
      overCount: judged.filter((m) => m.over).length,
      judged: judged.length,
      typical: median(used),
      avgSpent: used.length > 0 ? Math.round(used.reduce((s, v) => s + v, 0) / used.length) : 0,
    };
  });
  return { months, rows };
}

export interface MoneyFlow {
  /** Money earned: income without equb payouts, which are the member's own savings coming back. */
  income: Santim;
  /** Spending: not counting savings, equb contributions or moves between the member's own accounts. */
  spent: Santim;
}

/** Income and spending for a stretch of time, defined the same way everywhere on the longer view. */
export function moneyFlow(txs: readonly Transaction[], from: Date, to: Date): MoneyFlow {
  let income = 0;
  let spent = 0;
  for (const t of txs) {
    if (t.isInternal || t.occurredAt < from || t.occurredAt >= to) continue;
    if (t.direction === 'CREDIT') {
      if (!t.equbPayout) income += netAmount(t);
    } else if (!t.equb) {
      for (const p of bucketParts(t)) if (p.bucket !== SAVINGS_BUCKET_ID) spent += p.amount;
    }
  }
  return { income, spent };
}

export interface RateMonth {
  month: Date;
  income: Santim;
  spent: Santim;
  /** The share of income kept, from below zero (spent more than came in) to 1; null when nothing came in. */
  rate: number | null;
}

const monthsFlow = (txs: readonly Transaction[], months: readonly Date[]): Array<RateMonth & { active: boolean }> =>
  months.map((month) => {
    const to = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    const { income, spent } = moneyFlow(txs, month, to);
    return { month, income, spent, rate: income > 0 ? (income - spent) / income : null, active: txs.some((t) => t.occurredAt >= month && t.occurredAt < to) };
  });

/** The share of income kept in each of the last `count` months (this one included), skipping months with no data. */
export function savingsRateSeries(txs: readonly Transaction[], now: Date = new Date(), count = 12): RateMonth[] {
  return monthsFlow(txs, Array.from({ length: count }, (_, i) => monthStart(now, count - 1 - i))).filter((m) => m.active).map(({ active: _active, ...m }) => m);
}

export interface YearSummary {
  year: number;
  months: Array<RateMonth & { active: boolean }>;
  income: Santim;
  spent: Santim;
  kept: Santim;
  rate: number | null;
  /** The month the most was kept (by share of income), and the month the least, among months with income. */
  best?: RateMonth;
  worst?: RateMonth;
  /** Where the year's spending went, biggest first. */
  buckets: Array<{ id: BucketId | undefined; spent: Santim }>;
  /** Against the year before: null when the year before has nothing to compare with. */
  incomeChange: number | null;
  spentChange: number | null;
  /** Years with any data, so the screen can offer them. */
  years: number[];
}

export function yearSummary(txs: readonly Transaction[], year: number): YearSummary {
  const months = monthsFlow(txs, Array.from({ length: 12 }, (_, i) => new Date(year, i, 1)));
  const income = months.reduce((s, m) => s + m.income, 0);
  const spent = months.reduce((s, m) => s + m.spent, 0);
  const withIncome = months.filter((m) => m.active && m.rate !== null);
  const from = new Date(year, 0, 1);
  const to = new Date(year + 1, 0, 1);
  const byBucket = new Map<BucketId | undefined, Santim>();
  for (const t of txs) {
    if (t.direction !== 'DEBIT' || t.isInternal || t.equb || t.occurredAt < from || t.occurredAt >= to) continue;
    for (const p of bucketParts(t)) if (p.bucket !== SAVINGS_BUCKET_ID) byBucket.set(p.bucket, (byBucket.get(p.bucket) ?? 0) + p.amount);
  }
  const previous = moneyFlow(txs, new Date(year - 1, 0, 1), from);
  const change = (cur: number, prev: number): number | null => (prev === 0 ? null : (cur - prev) / prev);
  const strip = ({ active: _active, ...m }: RateMonth & { active: boolean }): RateMonth => m;
  return {
    year,
    months,
    income,
    spent,
    kept: income - spent,
    rate: income > 0 ? (income - spent) / income : null,
    best: withIncome.length > 0 ? strip(withIncome.reduce((a, b) => (b.rate! > a.rate! ? b : a))) : undefined,
    worst: withIncome.length > 1 ? strip(withIncome.reduce((a, b) => (b.rate! < a.rate! ? b : a))) : undefined,
    buckets: [...byBucket.entries()].map(([id, v]) => ({ id, spent: v })).sort((a, b) => b.spent - a.spent),
    incomeChange: change(income, previous.income),
    spentChange: change(spent, previous.spent),
    years: [...new Set(txs.map((t) => t.occurredAt.getFullYear()))].sort((a, b) => b - a),
  };
}

export interface NetWorthPoint {
  month: Date;
  /** The day the balances are as of: the end of the month, or now for the current month. */
  at: Date;
  total: Santim;
  /** How many accounts had a known balance by then. */
  accounts: number;
}

/**
 * The money across all accounts at the end of each of the last `count` months, from the balance each bank message
 * reported. An account counts from its first message on; between messages its last known balance is carried forward.
 */
export function netWorthSeries(txs: readonly Transaction[], now: Date = new Date(), count = 12): NetWorthPoint[] {
  const byAccount = new Map<string, Array<{ at: number; balance: Santim }>>();
  for (const t of txs) {
    if (t.balanceAfter === undefined) continue;
    const key = accountKeyOf(t);
    byAccount.set(key, [...(byAccount.get(key) ?? []), { at: t.occurredAt.getTime(), balance: t.balanceAfter }]);
  }
  for (const list of byAccount.values()) list.sort((a, b) => a.at - b.at);
  const out: NetWorthPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const month = monthStart(now, i);
    const at = i === 0 ? now : new Date(month.getFullYear(), month.getMonth() + 1, 1, 0, 0, 0, -1);
    let total = 0;
    let accounts = 0;
    for (const list of byAccount.values()) {
      let known: number | undefined;
      for (const p of list) {
        if (p.at > at.getTime()) break;
        known = p.balance;
      }
      if (known !== undefined) {
        total += known;
        accounts += 1;
      }
    }
    if (accounts > 0) out.push({ month, at, total, accounts });
  }
  return out;
}
