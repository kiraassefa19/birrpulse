import { spokenAmount } from './format';
import { Santim } from '@/domain/money';

/** Wording for the plan card's Today / This week switch and its "Spent today" list, kept pure so it can be tested. */

export type PlanView = 'TODAY' | 'WEEK';

/** The most payments the "Spent today" list draws before it says "and N more". */
export const SPENT_TODAY_MAX = 8;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export interface HeroWording {
  /** Small label above the number. */
  label: string;
  /** What a screen reader says before the amount. */
  spokenLabel: string;
}

/** The hero's label. A plan that has ended has no days to spread over, so it is "Left in this plan" whatever the view. */
export function heroWording(view: PlanView, live: boolean): HeroWording {
  if (!live) return { label: 'Left in this plan', spokenLabel: 'Left in this plan' };
  return view === 'WEEK' ? { label: 'Safe to spend this week', spokenLabel: 'Safe to spend this week' } : { label: 'Safe to spend today', spokenLabel: 'Safe to spend today' };
}

/** The whole hero read aloud as one sentence, e.g. "Safe to spend this week: 3,500 birr". */
export function heroSpoken(view: PlanView, live: boolean, amount: Santim, hidden: boolean): string {
  return `${heroWording(view, live).spokenLabel}: ${hidden ? 'amount hidden' : spokenAmount(Math.max(amount, 0))}`;
}

export interface WeekLine {
  over: boolean;
  /** Text before the amount. */
  before: string;
  /** The amount to draw (always positive; the wording says over or about). */
  amount: Santim;
  /** Text after the amount. */
  after: string;
}

/** "About X a day for N days left this week", or, when the week is overspent, "Over this week's plan by X". */
export function weekLine(weekLeft: Santim, weekDays: number): WeekLine {
  const days = Math.max(1, Math.round(weekDays));
  if (weekLeft < 0) return { over: true, before: "Over this week's plan by ", amount: -weekLeft, after: '' };
  return { over: false, before: 'About ', amount: Math.round(weekLeft / days), after: ` a day for ${plural(days, 'day')} left this week` };
}

/** The same line as plain words for a screen reader. */
export function weekLineSpoken(weekLeft: Santim, weekDays: number, hidden: boolean): string {
  const l = weekLine(weekLeft, weekDays);
  const amount = hidden ? 'amount hidden' : spokenAmount(l.amount);
  return `${l.before}${amount}${l.after}`;
}

export interface SpentTodaySummary {
  /** "Spent today · 3 payments", without the amount (drawn with Amount so hide-amounts masks it). */
  text: string;
  /** Read aloud, with the amount masked when hidden. */
  spoken: string;
}

/** The collapsed row. Null when nothing was spent. */
export function spentTodaySummary(count: number, total: Santim, hidden: boolean): SpentTodaySummary | null {
  if (count <= 0) return null;
  const text = `Spent today · ${plural(count, 'payment')}`;
  return { text, spoken: `Spent today, ${plural(count, 'payment')}, ${hidden ? 'amount hidden' : spokenAmount(total)}` };
}

/** Splits the list into what is drawn and what is left out: `{ shown: 8, more: 2 }`. */
export function spentTodayRows(count: number, max: number = SPENT_TODAY_MAX): { shown: number; more: number } {
  const shown = Math.max(0, Math.min(count, max));
  return { shown, more: Math.max(0, count - shown) };
}

/** "and 2 more" under a list that was cut short. */
export const moreLabel = (more: number) => `and ${more} more`;
