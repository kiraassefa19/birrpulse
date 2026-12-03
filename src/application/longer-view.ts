import { BucketConfig, SAVINGS_BUCKET_ID } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { BucketHistoryRow, NetWorthPoint, RateMonth, YearSummary } from './analytics/history';
import { bucketState } from './bucket-state';
import { Subscription, SubscriptionList } from './subscriptions';

import { fmtDate } from '@/application/dates';
/**
 * What the longer view of Insights says and how its charts are scaled: labels, summaries and which months to show,
 * kept out of the screens so they can be tested. Money is turned into text by a `fmt` the screen passes in, so every
 * sentence masks amounts when the user hides them.
 */
export type MoneyText = (santim: Santim) => string;

/** Finished months shown in the bucket grid; with the current month that is a window of six. */
export const HISTORY_COUNT = 5;

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;
const SHORT = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short' });
export const monthShort = SHORT;
export const monthLong = (d: Date) => d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
/** One letter for a chart axis; the spoken labels carry the full name. */
export const monthLetter = (d: Date) => d.toLocaleDateString('en-GB', { month: 'narrow' });
const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

/** A bar's height for `value` against the tallest, never thinner than `min` unless there is nothing. */
export function barHeight(value: number, max: number, height: number, min = 3): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.max(Math.round((value / max) * height), min);
}

// ---- Year ----

export interface YearBar {
  month: Date;
  letter: string;
  name: string;
  income: Santim;
  spent: Santim;
  incomeHeight: number;
  spentHeight: number;
  active: boolean;
}

export function yearBars(summary: YearSummary, height: number): YearBar[] {
  const max = Math.max(...summary.months.flatMap((m) => [m.income, m.spent]), 1);
  return summary.months.map((m) => ({ month: m.month, letter: monthLetter(m.month), name: monthShort(m.month), income: m.income, spent: m.spent, incomeHeight: barHeight(m.income, max, height), spentHeight: barHeight(m.spent, max, height), active: m.active }));
}

/** The year picked first: this one if there is data for it, else the latest year with data. */
export function defaultYear(years: readonly number[], now: Date = new Date()): number {
  return years.includes(now.getFullYear()) ? now.getFullYear() : (years[0] ?? now.getFullYear());
}

/** "Up 12% on 2025", or null when there is nothing to compare, so the screen says nothing. */
export function yearChangeText(noun: string, change: number | null, year: number): string | null {
  if (change === null) return null;
  if (Math.abs(change) < 0.005) return `${noun} the same as in ${year - 1}`;
  return `${noun} ${change > 0 ? 'up' : 'down'} ${pct(change)} on ${year - 1}`;
}

export function yearSpoken(summary: YearSummary, fmt: MoneyText): string {
  const activeMonths = summary.months.filter((m) => m.active).length;
  return `Income and spending for each month of ${summary.year}. ${activeMonths} ${plural(activeMonths, 'month')} with messages. Income ${fmt(summary.income)}, spent ${fmt(summary.spent)}.`;
}

/** The share of income kept as "18% kept", or "spent more than came in" when it is below zero. */
export function keptText(rate: number | null): string {
  if (rate === null) return 'No income yet';
  return rate < 0 ? 'Spent more than came in' : `${pct(rate)} of income kept`;
}

export function bestWorstText(kind: 'best' | 'worst', m: RateMonth | undefined, fmt: MoneyText): string | null {
  if (!m || m.rate === null) return null;
  const share = m.rate < 0 ? `spent ${pct(m.rate)} more than came in` : `${pct(m.rate)} kept`;
  return `${kind === 'best' ? 'Best' : 'Hardest'} month: ${monthLong(m.month).replace(/ \d{4}$/, '')}, ${share} (${fmt(m.income)} in, ${fmt(m.spent)} out)`;
}

export interface YearBucket {
  id: string | undefined;
  label: string;
  color: string | undefined;
  icon: string;
  spent: Santim;
  /** Share of the year's spending, 0 to 1. */
  share: number;
}

/** The year's biggest buckets with their share of spending, and what is left over folded into one line. */
export function topYearBuckets(summary: YearSummary, buckets: readonly Pick<BucketConfig, 'id' | 'label' | 'color' | 'icon'>[], limit = 5): { items: YearBucket[]; rest?: { count: number; spent: Santim; share: number } } {
  const total = summary.buckets.reduce((s, b) => s + b.spent, 0);
  const share = (v: number) => (total > 0 ? v / total : 0);
  const all = summary.buckets.filter((b) => b.spent > 0).map<YearBucket>((b) => {
    const cfg = buckets.find((c) => c.id === b.id);
    return { id: b.id, label: cfg?.label ?? 'Unsorted', color: cfg?.color, icon: cfg?.icon ?? 'tag', spent: b.spent, share: share(b.spent) };
  });
  const items = all.slice(0, limit);
  const rest = all.slice(limit);
  return { items, rest: rest.length > 0 ? { count: rest.length, spent: rest.reduce((s, b) => s + b.spent, 0), share: share(rest.reduce((s, b) => s + b.spent, 0)) } : undefined };
}

// ---- Bucket history ----

export type CellKind = 'OVER' | 'WITHIN' | 'UNUSED' | 'PAID' | 'PART_PAID' | 'UNPAID' | 'UNFINISHED' | 'NO_DATA';

export interface BucketCell {
  kind: CellKind;
  /** Counts towards "went over in N of M months". */
  judged: boolean;
  /** Said aloud and written in the sheet: never left to colour. */
  label: string;
  icon?: 'alert' | 'check' | 'clock' | 'calendar';
  /** Written in the cell when there is no icon. */
  glyph?: string;
}

const KIND: Record<CellKind, Pick<BucketCell, 'label' | 'icon' | 'glyph'>> = {
  OVER: { label: 'Over its limit', icon: 'alert' },
  WITHIN: { label: 'Within its limit', icon: 'check' },
  UNUSED: { label: 'Nothing spent', glyph: '-' },
  PAID: { label: 'Paid', icon: 'check' },
  PART_PAID: { label: 'Part paid', icon: 'clock' },
  UNPAID: { label: 'Not paid', icon: 'calendar' },
  UNFINISHED: { label: 'Month not finished, not judged', icon: 'clock' },
  NO_DATA: { label: 'No messages that month', glyph: '·' },
};

/** A cell of a given kind with nothing behind it, for the key under the grid. */
export const cellOfKind = (kind: CellKind): BucketCell => ({ kind, judged: false, ...KIND[kind] });

/** How one bucket did in one month. A monthly (fixed) bucket is paid or not, like on Home; the current month is not judged. */
export function bucketCell(row: BucketHistoryRow, index: number): BucketCell {
  const m = row.months[index]!;
  const make = (kind: CellKind, judged: boolean): BucketCell => ({ kind, judged, ...KIND[kind] });
  if (!m.active) return make('NO_DATA', false);
  if (m.partial) return make('UNFINISHED', false);
  if (row.fixed) {
    const state = bucketState({ id: row.id, spent: m.spent, saved: 0, allocated: m.allocated, overspent: false, fixed: true });
    return make(state === 'PAID' ? 'PAID' : state === 'PART_PAID' ? 'PART_PAID' : 'UNPAID', true);
  }
  if (m.over) return make('OVER', true);
  return make(m.spent > 0 ? 'WITHIN' : 'UNUSED', true);
}

/** Rows for the grid: buckets with spending in the window, and those with none, which fold away. Savings is not judged, so it is left out. */
export function splitHistoryRows(rows: readonly BucketHistoryRow[]): { shown: BucketHistoryRow[]; unused: BucketHistoryRow[] } {
  const own = rows.filter((r) => r.id !== SAVINGS_BUCKET_ID);
  const used = (r: BucketHistoryRow) => r.months.some((m) => m.spent > 0);
  return { shown: own.filter(used), unused: own.filter((r) => !used(r)) };
}

/** Finished months a monthly bucket was paid in. */
export function paidMonths(row: BucketHistoryRow): number {
  return row.months.reduce((n, _m, i) => n + (bucketCell(row, i).kind === 'PAID' ? 1 : 0), 0);
}

/** The short line on a grid row: "over in 3 of 4 months", "paid 4 of 4 months", or what is missing. */
export function rowHeadline(row: BucketHistoryRow): string {
  if (row.judged === 0) return 'Not enough months yet';
  if (row.fixed) return `Paid ${paidMonths(row)} of ${row.judged} ${plural(row.judged, 'month')}`;
  return row.overCount === 0 ? `Within limit ${row.judged} of ${row.judged} ${plural(row.judged, 'month')}` : `Over in ${row.overCount} of ${row.judged} ${plural(row.judged, 'month')}`;
}

/** The plain-language read of one bucket's history, for the sheet. */
export function bucketSummary(row: BucketHistoryRow, fmt: MoneyText): string {
  const current = row.months[row.months.length - 1];
  const limit = current ? current.allocated : 0;
  if (row.judged === 0) return `${row.label} has no finished month to look at yet. This needs at least one full month of messages.`;
  const span = row.judged === 1 ? 'last month' : `${row.judged === 2 ? 'both' : 'all'} ${row.judged} finished months`;
  const usual = row.typical > 0 ? ` It usually needs about ${fmt(row.typical)}; its limit is ${fmt(limit)}.` : ` Its limit is ${fmt(limit)}.`;
  if (row.fixed) {
    const paid = paidMonths(row);
    if (row.judged === 1) return `${row.label} was ${paid === 1 ? 'paid' : 'not paid'} last month.${usual}`;
    return paid === row.judged ? `${row.label} was paid in ${span}.${usual}` : `${row.label} was paid in ${paid} of the last ${row.judged} months.${usual}`;
  }
  if (row.overCount === 0) return `${row.label} stayed within its limit ${row.judged === 1 ? 'last month' : `in ${span}`}.${usual}`;
  if (row.judged === 1) return `${row.label} went over its limit last month.${usual}`;
  return `${row.label} went over in ${row.overCount} of the last ${row.judged} months.${usual}`;
}

/** The grid row read aloud: the headline, then each month's state. */
export function rowSpoken(row: BucketHistoryRow): string {
  const months = row.months.map((m, i) => `${monthShort(m.month)} ${bucketCell(row, i).label.toLowerCase()}`).join(', ');
  return `${row.label}. ${rowHeadline(row)}. ${months}.`;
}

// ---- Share of income kept, and money over time ----

export interface RateBar {
  month: Date;
  letter: string;
  name: string;
  rate: number | null;
  /** The bar rises above the zero line by `up`, or hangs below it by `down`. */
  up: number;
  down: number;
  negative: boolean;
  /** The rate was beyond what the chart can draw and has been cut off. */
  clipped: boolean;
}

/**
 * Bars for the share of income kept: above zero when something was kept, below when more was spent than came in.
 * The scale is cut at 100% either side, so one wild month cannot flatten the rest. Returns the room above and below
 * the zero line so the chart can place it.
 */
export function rateBars(series: readonly RateMonth[], height: number): { bars: RateBar[]; upSpace: number; downSpace: number } {
  const rates = series.map((m) => m.rate).filter((r): r is number => r !== null);
  const top = Math.min(1, Math.max(0.1, ...rates.filter((r) => r > 0)));
  const low = Math.min(1, Math.max(...rates.filter((r) => r < 0).map((r) => -r), 0));
  const span = top + low;
  const upSpace = Math.round((height * top) / span);
  const downSpace = height - upSpace;
  const bars = series.map<RateBar>((m) => {
    const r = m.rate;
    const clipped = r !== null && (r > 1 || r < -1);
    return {
      month: m.month,
      letter: monthLetter(m.month),
      name: monthShort(m.month),
      rate: r,
      up: r !== null && r > 0 ? barHeight(Math.min(r, top), top, upSpace) : 0,
      down: r !== null && r < 0 && low > 0 ? barHeight(Math.min(-r, low), low, downSpace) : 0,
      negative: r !== null && r < 0,
      clipped,
    };
  });
  return { bars, upSpace, downSpace };
}

/** Months with a share to show; the chart needs two. */
export const enoughForRate = (series: readonly RateMonth[]): boolean => series.filter((m) => m.rate !== null).length >= 2;

export function rateReading(m: RateMonth, fmt: MoneyText): string {
  if (m.rate === null) return `${monthShort(m.month)} · no income`;
  return `${monthShort(m.month)} · ${m.rate < 0 ? `spent ${pct(m.rate)} more than came in` : `${pct(m.rate)} kept`} · in ${fmt(m.income)}, out ${fmt(m.spent)}`;
}

/** One spoken summary for the whole chart. */
export function rateSummary(series: readonly RateMonth[]): string {
  const withRate = series.filter((m) => m.rate !== null);
  if (withRate.length === 0) return 'No income in these months yet.';
  const latest = withRate[withRate.length - 1]!;
  const negative = withRate.filter((m) => m.rate! < 0);
  const average = withRate.reduce((s, m) => s + m.rate!, 0) / withRate.length;
  const lead = `In ${monthShort(latest.month)} you ${latest.rate! < 0 ? `spent ${pct(latest.rate!)} more than came in` : `kept ${pct(latest.rate!)} of your income`}.`;
  const usual = ` Over ${withRate.length} months the average is ${average < 0 ? `${pct(average)} below zero` : `${pct(average)} kept`}.`;
  const bad = negative.length > 0 ? ` In ${negative.length} ${plural(negative.length, 'month')} you spent more than came in: ${negative.map((m) => monthShort(m.month)).join(', ')}.` : '';
  return lead + usual + bad;
}

/** Months where more was spent than came in, for the line under the chart. */
export const negativeMonths = (series: readonly RateMonth[]): string[] => series.filter((m) => m.rate !== null && m.rate < 0).map((m) => monthShort(m.month));

export interface Line {
  points: Array<{ x: number; y: number }>;
  min: Santim;
  max: Santim;
}

/** A line across `width` by `height` for the totals, with the lowest at the bottom; a flat series sits in the middle. */
export function netWorthLine(points: readonly NetWorthPoint[], width: number, height: number, pad = 6): Line {
  const totals = points.map((p) => p.total);
  const min = Math.min(...totals);
  const max = Math.max(...totals);
  const x = (i: number) => pad + (points.length > 1 ? (i / (points.length - 1)) * Math.max(width - pad * 2, 1) : 0);
  const y = (v: number) => (max === min ? height / 2 : height - pad - ((v - min) / (max - min)) * (height - pad * 2));
  return { points: points.map((p, i) => ({ x: x(i), y: y(p.total) })), min, max };
}

/** The net-worth chart needs at least two months with a known balance. */
export const enoughForNetWorth = (points: readonly NetWorthPoint[]): boolean => points.length >= 2;

export function netWorthSummary(points: readonly NetWorthPoint[], fmt: MoneyText): string {
  if (points.length < 2) return 'Needs at least two months of messages that show a balance.';
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const diff = last.total - first.total;
  const move = diff === 0 ? `the same as in ${monthShort(first.month)}` : `${diff > 0 ? 'up' : 'down'} ${fmt(Math.abs(diff))} since ${monthShort(first.month)}`;
  return `Across your accounts you have ${fmt(last.total)}, ${move}.`;
}

// ---- Repeating payments ----

export const sourceLabel = (s: Subscription['source']): string => (s === 'BILL' ? 'Bill' : s === 'MARKED' ? 'Marked monthly' : 'Found');

/** How often, in words: "monthly", "weekly", "every 45 days". */
export function everyLabel(everyDays: number): string {
  if (everyDays >= 26 && everyDays <= 35) return 'monthly';
  if (everyDays >= 6 && everyDays <= 8) return 'weekly';
  if (everyDays >= 13 && everyDays <= 16) return 'every 2 weeks';
  if (everyDays >= 85 && everyDays <= 95) return 'every 3 months';
  if (everyDays >= 355 && everyDays <= 375) return 'yearly';
  return `every ${everyDays} days`;
}

export function nextText(item: Pick<Subscription, 'nextExpected'>, now: Date = new Date()): string {
  if (!item.nextExpected) return 'Next date not known';
  const day = fmtDate(item.nextExpected, { day: 'numeric', month: 'short' }, 'en-GB');
  const days = Math.round((item.nextExpected.getTime() - now.getTime()) / 86_400_000);
  return days < 0 ? `Was expected around ${day}` : `Next around ${day}`;
}

/** What the row offers: mark it monthly, take a mark back, or nothing (a bill stands on its own). */
export function markAction(item: Pick<Subscription, 'marked' | 'source'>): 'MARK' | 'UNMARK' | null {
  if (!item.marked) return 'MARK';
  return item.source === 'BILL' ? null : 'UNMARK';
}

export function subscriptionsSummary(list: Pick<SubscriptionList, 'items' | 'monthlyTotal' | 'yearlyTotal'>, fmt: MoneyText): string {
  if (list.items.length === 0) return 'Nothing repeating found yet.';
  return `Costs you ${fmt(list.monthlyTotal)} a month, ${fmt(list.yearlyTotal)} a year.`;
}

export function subscriptionSpoken(item: Subscription, fmt: MoneyText, now: Date = new Date()): string {
  return `${item.name}. ${sourceLabel(item.source)}. ${fmt(item.amount)} ${everyLabel(item.everyDays)}. ${fmt(item.monthlyCost)} a month, ${fmt(item.yearlyCost)} a year. ${nextText(item, now)}.`;
}
