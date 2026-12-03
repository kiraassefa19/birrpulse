import { Commitment, CommitmentState, sortCommitments } from './commitments';
import { startOfDay } from './date-ranges';
import { Forecast, ForecastDay, ForecastEvent } from './forecast';
import { GoalState } from './goals';

/** Small pure helpers for the Home cards: "Coming up", the fixed-costs line and the goals tags. */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 24 * 60 * 60 * 1000;

/** "Today", "Tomorrow", or "Fri 7 Nov". */
export function dayLabel(date: Date, now: Date = new Date()): string {
  const diff = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / DAY);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

export interface ComingUpRow {
  id: string;
  name: string;
  when: string;
  amount: number;
  /** Money in (the salary) rather than out. */
  income: boolean;
  /** The money may not arrive on that day. */
  expected: boolean;
}

/** The next few rows of the forecast's highlights. A daily equb carries its count ("Market equb · 9 days"), the salary reads "Salary expected". */
export function comingUpRows(fc: Forecast, now: Date = new Date(), max = 5): ComingUpRow[] {
  return fc.highlights.slice(0, max).map((e: ForecastEvent) => ({
    id: e.id,
    name: e.kind === 'SALARY' ? 'Salary expected' : e.count && e.count > 1 ? `${e.name} · ${e.count} days` : e.name,
    when: dayLabel(e.at, now),
    amount: e.amount,
    income: e.amount > 0,
    expected: !e.certain,
  }));
}

export interface Outlook {
  short: boolean;
  /** "You may run short on Thu 14 Nov", or "Balance stays above" (the amount and date follow). */
  text: string;
  /** Where the balance is lowest. */
  lowest: { when: string; balance: number };
}

export function outlook(fc: Forecast, now: Date = new Date()): Outlook {
  const lowest = { when: dayLabel(fc.lowest.date, now), balance: fc.lowest.balance };
  return fc.shortOn
    ? { short: true, text: `You may run short on ${dayLabel(fc.shortOn, now)}`, lowest }
    : { short: false, text: 'Balance stays above', lowest };
}

export interface TrendBar {
  /** 0 to 1 of the strip's height; never 0, so every day shows. */
  height: number;
  negative: boolean;
}

/** One bar per forecast day, scaled between the lowest and highest balance. Bars below zero are flagged. */
export function trendBars(days: readonly ForecastDay[], floor = 0.12): TrendBar[] {
  if (days.length === 0) return [];
  const values = days.map((d) => d.balance);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  return days.map((d) => ({ height: span <= 0 ? 0.6 : floor + (1 - floor) * ((d.balance - min) / span), negative: d.balance < 0 }));
}

const dayMonth = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

const stateWord = (c: Commitment): string => {
  const map: Record<CommitmentState, string> = { PAID: 'paid', PART: 'part paid', DUE: 'to pay', LATE: 'late', UPCOMING: c.due ? `due ${dayMonth(c.due)}` : 'coming up' };
  return map[c.state];
};

/** The most pressing fixed costs as one line: "Rent late · Water due 20 Nov · +2 more". "All paid" once nothing is left. */
export function fixedCostsLine(items: readonly Commitment[], max = 3): string {
  if (items.length === 0) return '';
  const open = sortCommitments(items).filter((c) => c.state !== 'PAID');
  if (open.length === 0) return 'All paid this period';
  const parts = open.slice(0, max).map((c) => `${c.name} ${stateWord(c)}`);
  return [...parts, ...(open.length > max ? [`+${open.length - max} more`] : [])].join(' · ');
}

/** "Due in 5 months", "Due in 12 days", "Due tomorrow", "Overdue by 3 days". */
export function goalDueLabel(daysLeft: number): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (daysLeft < 0) return `Overdue by ${plural(-daysLeft, 'day')}`;
  if (daysLeft === 0) return 'Due today';
  if (daysLeft === 1) return 'Due tomorrow';
  if (daysLeft < 45) return `Due in ${daysLeft} days`;
  return `Due in ${plural(Math.round(daysLeft / 30.4), 'month')}`;
}

export type GoalTagTone = 'warning' | 'danger' | 'accent' | 'muted';

export function goalTag(state: GoalState): { label: string; tone: GoalTagTone } {
  switch (state) {
    case 'BEHIND': return { label: 'Behind', tone: 'warning' };
    case 'OVERDUE': return { label: 'Overdue', tone: 'danger' };
    case 'FUNDED': return { label: 'Funded', tone: 'accent' };
    case 'DONE': return { label: 'Done', tone: 'accent' };
    default: return { label: 'On track', tone: 'muted' };
  }
}
