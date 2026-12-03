import { Santim } from '@/domain/money';
import { DebtView } from './debt-notes';
import { shortDay } from './equb-view';

/**
 * How the Debts page talks: which people are still open and in what order, the totals on top, how much of each loan has
 * been paid back, and the due-day wording. Pure text and ordering; the screen draws the amounts.
 */
export type DebtTone = 'bad' | 'warn' | 'ok';

export const MAX_DEBT_NOTE = 120;

/** What the user typed in the note box: trimmed, cut to the length setDebtNote keeps. */
export const cleanDebtNote = (text: string): string => text.trim().slice(0, MAX_DEBT_NOTE);

export interface DebtSections {
  /** Still outstanding: overdue first, then the soonest due, then those without a due day, biggest first. */
  open: DebtView[];
  /** Settled in cash, or paid back in full. */
  settled: DebtView[];
}

export function debtSections(views: readonly DebtView[]): DebtSections {
  const rank = (d: DebtView) => (d.overdue ? 0 : d.daysToDue !== undefined ? 1 : 2);
  const open = views
    .filter((d) => !d.settled && d.outstanding > 0)
    .map((d, i) => ({ d, i }))
    .sort((a, b) => rank(a.d) - rank(b.d) || (a.d.daysToDue ?? 0) - (b.d.daysToDue ?? 0) || b.d.outstanding - a.d.outstanding || a.i - b.i)
    .map(({ d }) => d);
  return { open, settled: views.filter((d) => d.settled || d.outstanding <= 0) };
}

export interface DebtTotals {
  owe: Santim;
  owed: Santim;
  overdue: number;
}

export function debtTotals(owe: readonly DebtView[], owed: readonly DebtView[]): DebtTotals {
  const sum = (xs: readonly DebtView[]) => xs.reduce((s, d) => s + d.outstanding, 0);
  return { owe: sum(owe), owed: sum(owed), overdue: [...owe, ...owed].filter((d) => d.overdue).length };
}

/** "1 overdue", "3 overdue", or nothing when none are late. */
export const overdueText = (n: number): string | undefined => (n > 0 ? `${n} overdue` : undefined);

/** Share paid back, 0 to 1. */
export const repaidShare = (d: Pick<DebtView, 'principal' | 'repaid'>): number => (d.principal > 0 ? Math.min(1, Math.max(0, d.repaid / d.principal)) : 0);

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** "Due today", "Due tomorrow", "Due in 5 days" or "Overdue by 3 days", with the date; nothing without a due day. */
export function debtDueLabel(d: Pick<DebtView, 'due' | 'daysToDue' | 'overdue' | 'settled' | 'outstanding'>, now: Date = new Date()): string | undefined {
  if (!d.due || d.daysToDue === undefined || d.settled || d.outstanding <= 0) return undefined;
  const day = shortDay(d.due, now);
  if (d.daysToDue < 0) return `Overdue by ${plural(-d.daysToDue, 'day')} · ${day}`;
  if (d.daysToDue === 0) return `Due today · ${day}`;
  if (d.daysToDue === 1) return `Due tomorrow · ${day}`;
  return `Due in ${plural(d.daysToDue, 'day')} · ${day}`;
}

export const debtTone = (d: Pick<DebtView, 'overdue' | 'daysToDue' | 'settled' | 'outstanding'>): DebtTone =>
  d.overdue ? 'bad' : !d.settled && d.outstanding > 0 && d.daysToDue !== undefined && d.daysToDue <= 1 ? 'warn' : 'ok';

/** "Borrowed 3 Nov" or "Lent 3 Nov": when the money last changed hands. */
export const debtActivityLabel = (d: Pick<DebtView, 'side' | 'last'>, now: Date = new Date()): string => `${d.side === 'OWE' ? 'Borrowed' : 'Lent'} ${shortDay(d.last, now)}`;

/** The tag on a folded-away debt: marked by hand or repaid by the messages. */
export const settledTag = (d: Pick<DebtView, 'settled'>): string => (d.settled ? 'Settled in cash' : 'Paid back');
