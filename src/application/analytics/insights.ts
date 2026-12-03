import { incomeByCategory } from '../income';
import { BucketConfig, DEFAULT_BUCKETS } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { spendingOf } from '../splits';
import { counterpartyKey } from '../categorization';
import { startOfDay } from '../date-ranges';
import { currentCycle, detectPaydays, PayWindow } from '../pay-cycle';
import { BudgetBase, PeriodSummary, summarizePeriod } from './analytics-service';

import { fmtDate } from '@/application/dates';
/** A stretch of time the Insights screen looks at: a calendar month, or a pay cycle from one salary to the next. */
export interface MonthRange {
  from: Date;
  to: Date;
  label: string;
  /** Short name for charts, e.g. "Oct" or "26 Sep". */
  short?: string;
  kind?: 'MONTH' | 'CYCLE';
  /** What to compare with; the month before for a calendar month. */
  previous?: { from: Date; to: Date };
}

export type PeriodRange = MonthRange;

const DAY = 24 * 60 * 60 * 1000;
const dayDiff = (a: Date, b: Date): number => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);
const shortDate = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short' }, 'en-US');

/** The calendar month `offset` months away from `ref` (0 = this month, -1 = last month). */
export function monthRange(ref: Date, offset = 0): MonthRange {
  const from = new Date(ref.getFullYear(), ref.getMonth() + offset, 1);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
  return { from, to, label: from.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), short: from.toLocaleDateString('en-US', { month: 'short' }), kind: 'MONTH' };
}

/**
 * The pay cycles seen so far, oldest first: each runs from one salary to the next, and the latest to when the next is
 * expected. Empty when no salary has been recognised, which is when only calendar months make sense.
 */
export function cycleRanges(txs: readonly Transaction[], now: Date = new Date(), window: PayWindow | null = null): MonthRange[] {
  const starts = detectPaydays(txs.filter((t) => t.occurredAt <= now)).map((p) => startOfDay(p.at));
  if (starts.length === 0) return [];
  const today = startOfDay(now);
  const expectedEnd = currentCycle(txs, now, 'PAYDAY', window).end;
  return starts.map((from, i) => {
    const to = i + 1 < starts.length ? starts[i + 1]! : expectedEnd > today ? expectedEnd : new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
    return {
      from,
      to,
      label: `${shortDate(from)} – ${shortDate(last)}`,
      short: shortDate(from),
      kind: 'CYCLE' as const,
      // The first cycle has nothing before it to compare with.
      previous: i > 0 ? { from: starts[i - 1]!, to: from } : { from, to: from },
    };
  });
}

export interface PayeeTotal {
  name: string;
  total: Santim;
  count: number;
}

export interface SourceTotal {
  name: string;
  total: Santim;
  count: number;
  /** Counted as salary. */
  salary: boolean;
}

export interface IncomeTypeTotal {
  category?: string;
  total: Santim;
  count: number;
  /** The same type's total in the period before. */
  previous: Santim;
  /** Fractional change vs the period before, or null when there was none of it then. */
  change: number | null;
}

export interface ProviderTotal {
  provider: string;
  income: Santim;
  spent: Santim;
}

export interface AccountTotal {
  /** The user's account id, or `provider:<id>` when the transaction isn't tied to a named account. */
  key: string;
  income: Santim;
  spent: Santim;
}

export interface Insights {
  current: PeriodSummary;
  previous: PeriodSummary;
  /** net / income, or null when there was no income. */
  savingsRate: number | null;
  avgDailySpend: Santim;
  /** Month-end spend at the current pace; null for finished months. */
  projectedSpend: Santim | null;
  /** Fractional change vs the previous month, or null when the previous month had none. */
  expenseChange: number | null;
  incomeChange: number | null;
  dailySpend: Santim[];
  /** The month before, day by day, to compare the pace against. */
  previousDailySpend: Santim[];
  /** Spending by day of the week, Monday first. */
  weekdaySpend: Santim[];
  /** How many days the period has (28 to 31 for a month, whatever the pay cycle is). */
  periodDays: number;
  /** The period contains today. */
  isCurrent: boolean;
  /** "month" or "pay cycle", for sentences that compare with the one before. */
  unit: 'month' | 'pay cycle';
  /** 1-based day within the period to highlight, only for the current one. */
  today: number | null;
  /** Where money came from: payers of income, biggest first. */
  topSources: SourceTotal[];
  /** Income per type (Salary, Gift, ...), biggest first; untyped income has no `category`. */
  incomeByType: IncomeTypeTotal[];
  topPayees: PayeeTotal[];
  byProvider: ProviderTotal[];
  byAccount: AccountTotal[];
  biggestExpense: Transaction | null;
  transactionCount: number;
}

const change = (cur: number, prev: number): number | null => (prev === 0 ? null : (cur - prev) / prev);

/** Pure analytics over a month. Internal transfers are excluded everywhere so they never inflate income or spending. */
export function computeInsights(
  txs: readonly Transaction[],
  range: MonthRange,
  buckets: readonly BucketConfig[] = DEFAULT_BUCKETS,
  now: Date = new Date(),
  base: BudgetBase = 'ALL',
  savingsFromSalaryOnly = true,
): Insights {
  const { from, to } = range;
  // A calendar month is compared with the month before; a pay cycle with the cycle before.
  const prev = range.previous ?? { from: new Date(from.getFullYear(), from.getMonth() - 1, 1), to: from };
  const current = summarizePeriod(txs, from, to, buckets, base, savingsFromSalaryOnly, prev.from);
  const previous = summarizePeriod(txs, prev.from, prev.to, buckets, base, savingsFromSalaryOnly);

  const periodDays = Math.max(1, dayDiff(from, to));
  const dayIndex = (d: Date) => Math.min(periodDays - 1, Math.max(0, dayDiff(from, d)));
  const isCurrent = now >= from && now < to;
  const elapsed = isCurrent ? dayIndex(now) + 1 : periodDays;

  const external = txs.filter((t) => !t.isInternal && t.occurredAt >= from && t.occurredAt < to);
  // Only what was spent: equb contributions and money put in Savings are saving, shown on their own.
  const debits = external.filter((t) => spendingOf(t) > 0);

  const dailySpend: Santim[] = new Array<Santim>(periodDays).fill(0);
  for (const t of debits) dailySpend[dayIndex(t.occurredAt)]! += spendingOf(t);

  const prevDays = Math.max(dayDiff(prev.from, prev.to), 0);
  const previousDailySpend: Santim[] = new Array<Santim>(prevDays).fill(0);
  for (const t of txs) {
    if (spendingOf(t) > 0 && t.occurredAt >= prev.from && t.occurredAt < prev.to) previousDailySpend[Math.min(prevDays - 1, dayDiff(prev.from, t.occurredAt))]! += spendingOf(t);
  }

  const sources = new Map<string, SourceTotal>();
  for (const t of external) {
    if (t.direction !== 'CREDIT') continue;
    const key = counterpartyKey(t.counterparty) ?? (t.counterpartyBank ? `bank:${t.counterpartyBank.toLowerCase()}` : 'unknown');
    const name = t.counterparty?.trim() || t.counterpartyBank || 'Unknown';
    const entry = sources.get(key) ?? { name, total: 0, count: 0, salary: false };
    entry.total += netAmount(t);
    entry.count += 1;
    entry.salary = entry.salary || !!t.isSalary;
    sources.set(key, entry);
  }

  const before = new Map(incomeByCategory(txs.filter((t) => t.occurredAt >= prev.from && t.occurredAt < prev.to)).map((e) => [e.category, e.total]));
  const incomeByType: IncomeTypeTotal[] = incomeByCategory(external).map((e) => {
    const previousTotal = before.get(e.category) ?? 0;
    return { ...e, previous: previousTotal, change: change(e.total, previousTotal) };
  });

  const weekdaySpend: Santim[] = new Array<Santim>(7).fill(0);
  for (const t of debits) weekdaySpend[(t.occurredAt.getDay() + 6) % 7]! += spendingOf(t);

  const payees = new Map<string, PayeeTotal>();
  for (const t of debits) {
    const key = counterpartyKey(t.counterparty) ?? (t.kind === 'AIRTIME' ? 'airtime' : 'unknown');
    const name = t.counterparty?.trim() || (t.kind === 'AIRTIME' ? 'Airtime' : 'Unknown');
    const entry = payees.get(key) ?? { name, total: 0, count: 0 };
    entry.total += spendingOf(t);
    entry.count += 1;
    payees.set(key, entry);
  }

  const providers = new Map<string, ProviderTotal>();
  for (const t of external) {
    const entry = providers.get(t.provider) ?? { provider: t.provider, income: 0, spent: 0 };
    if (t.direction === 'CREDIT') {
      if (!t.equbPayout) entry.income += netAmount(t);
    } else entry.spent += spendingOf(t);
    providers.set(t.provider, entry);
  }

  const accountsMap = new Map<string, AccountTotal>();
  for (const t of external) {
    const key = t.accountId ?? `provider:${t.provider}`;
    const entry = accountsMap.get(key) ?? { key, income: 0, spent: 0 };
    if (t.direction === 'CREDIT') {
      if (!t.equbPayout) entry.income += netAmount(t);
    } else entry.spent += spendingOf(t);
    accountsMap.set(key, entry);
  }

  const avgDailySpend = Math.round(current.expenses / Math.max(elapsed, 1));
  return {
    current,
    previous,
    savingsRate: current.income > 0 ? current.net / current.income : null,
    avgDailySpend,
    projectedSpend: isCurrent ? avgDailySpend * periodDays : null,
    expenseChange: change(current.expenses, previous.expenses),
    incomeChange: change(current.income, previous.income),
    dailySpend,
    previousDailySpend,
    weekdaySpend,
    periodDays,
    isCurrent,
    unit: range.kind === 'CYCLE' ? 'pay cycle' : 'month',
    today: isCurrent ? dayIndex(now) + 1 : null,
    topSources: [...sources.values()].filter((x) => x.total > 0).sort((a, b) => b.total - a.total).slice(0, 5),
    incomeByType,
    topPayees: [...payees.values()].filter((p) => p.total > 0).sort((a, b) => b.total - a.total).slice(0, 5),
    byProvider: [...providers.values()].sort((a, b) => b.spent + b.income - (a.spent + a.income)),
    byAccount: [...accountsMap.values()].sort((a, b) => b.spent + b.income - (a.spent + a.income)),
    biggestExpense: debits.reduce<Transaction | null>((max, t) => (!max || spendingOf(t) > spendingOf(max) ? t : max), null),
    transactionCount: external.length,
  };
}

export interface MonthTotal {
  from: Date;
  /** Short name, e.g. "Oct" or "26 Sep". */
  label: string;
  income: Santim;
  spent: Santim;
}

/** Income and spending for each range, in the order given. Own-account transfers are left out. */
export function periodTrend(txs: readonly Transaction[], ranges: readonly { from: Date; to: Date; short?: string; label: string }[]): MonthTotal[] {
  return ranges.map((r) => {
    let income = 0;
    let spent = 0;
    for (const t of txs) {
      if (t.isInternal || t.occurredAt < r.from || t.occurredAt >= r.to) continue;
      if (t.direction === 'CREDIT') {
        if (!t.equbPayout) income += netAmount(t);
      } else spent += spendingOf(t);
    }
    return { from: r.from, label: r.short ?? r.label, income, spent };
  });
}

/** Income and spending for each of the `count` months ending with the month of `range`, oldest first. */
export function monthTrend(txs: readonly Transaction[], range: MonthRange, count = 6): MonthTotal[] {
  return periodTrend(txs, Array.from({ length: count }, (_, i) => monthRange(range.from, i - (count - 1))));
}
