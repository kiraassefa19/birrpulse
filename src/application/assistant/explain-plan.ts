import { formatEtb } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { fmtDate } from '../dates';
import { BudgetPlan } from '../pay-cycle';
import { Point, Step } from './types';

export interface FixedLine {
  name: string;
  amount: number;
  paid: number;
  state: 'PAID' | 'PART' | 'DUE' | 'LATE' | 'UPCOMING';
  /** Short context: due date, usual amount. */
  note?: string;
}

export interface BigPayment {
  tx: Transaction;
  amount: number;
  /** Large next to the day-to-day money and counted as everyday spending: it may really be a monthly payment. */
  maybeMonthly: boolean;
}

export interface PlanExplanation {
  headline: string;
  /** What period the plan covers and how monthly payments are treated in it, in a sentence or two. */
  period: string;
  steps: Step[];
  /** What is inside the fixed costs, biggest first. */
  fixed: FixedLine[];
  /** The biggest payments counted as day-to-day, so a monthly payment hiding there can be moved out. */
  bigPayments: BigPayment[];
  points: Point[];
}

const day = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short' });

/** The plan period in words: payday to payday or a calendar month, and what that means for monthly payments. */
function periodText(plan: BudgetPlan): string {
  const c = plan.cycle;
  if (c.source === 'SALARY') {
    if (c.overdue) return `Your plan started on payday (${day(c.start)}). Your next salary has not arrived yet, so there is no daily figure until it does.`;
    return `Your plan runs from payday (${day(c.start)}) to the next one (${day(c.end)}), ${c.daysTotal} days. A monthly payment is set aside once in this period, even if it falls late in the month; one paid before payday belongs to the last period.`;
  }
  return `Your plan is the calendar month (${day(c.start)} to ${day(c.end)}), ${c.daysLeft} day${c.daysLeft === 1 ? '' : 's'} left. A monthly payment is set aside once in the month, whichever day it is paid.`;
}

/** How "safe to spend today" is worked out, as the actual sum with the app's own numbers. */
export function explainSafeToSpend(plan: BudgetPlan): PlanExplanation {
  const fixedTotal = Math.max(0, plan.spendBudget - plan.flexibleBudget);
  // Today's own spending is taken off last, so the sum reads top to bottom: what was left before today, shared over the days.
  const leftBeforeToday = plan.flexibleBudget - (plan.flexibleSpent - plan.spentToday);
  const days = plan.cycle.daysLeft;
  const points: Point[] = [];
  const fixedPaid = plan.fixedSpent;
  const fixedToPay = Math.max(0, plan.reserved);

  const steps: Step[] = [
    { label: 'Your plan for this period', amount: plan.spendBudget, kind: 'in', note: 'The limits of every bucket except Savings' },
    { label: 'Fixed costs', amount: fixedTotal, kind: 'out', note: `${formatEtb(fixedPaid)} paid, ${formatEtb(fixedToPay)} still to pay. Rent, bills, equb and monthly payments are never divided across days` },
    { label: 'Day-to-day money', amount: plan.flexibleBudget, kind: 'result', note: 'What is left for food, transport and everyday things' },
    { label: 'Spent before today', amount: plan.flexibleSpent - plan.spentToday, kind: 'out' },
    { label: 'Left before today', amount: leftBeforeToday, kind: 'result', note: leftBeforeToday < 0 ? 'Already used up, so the daily allowance cannot go below zero' : undefined },
  ];

  let headline: string;
  if (days <= 0) {
    headline = 'Your payday window has passed, so there is no daily figure until your next salary arrives.';
    points.push({ tone: 'info', text: 'When your salary arrives, the plan starts again.' });
  } else {
    steps.push({ label: `Shared over ${days} day${days === 1 ? '' : 's'} left`, amount: plan.dailyAllowance, kind: 'result', note: 'Your daily allowance' });
    steps.push({ label: 'Spent today', amount: plan.spentToday, kind: 'out' });
    steps.push({ label: 'Safe to spend today', amount: plan.leftToday, kind: 'result' });
    headline = plan.leftToday >= 0
      ? `You can spend about ${formatEtb(plan.leftToday)} more today.`
      : `You are ${formatEtb(-plan.leftToday)} over today's allowance.`;
    if (plan.leftToday < 0) points.push({ tone: 'warn', text: 'Spending less on the next days brings it back. Tomorrow the allowance is worked out again.' });
  }

  if (leftBeforeToday < 0 && days > 0) points.push({ tone: 'warn', text: `Your day-to-day money for this period is already ${formatEtb(-leftBeforeToday)} over, so every day's allowance is 0 until your next payday.` });
  points.push({ tone: 'good', text: 'Saving (equb, Savings and money moved to savings) is kept out of this sum, so it never shrinks your daily money.' });
  if (plan.reserved > 0) points.push({ tone: 'info', text: `${formatEtb(plan.reserved)} is set aside for fixed costs not paid yet, so it is not counted as free money.` });
  if (plan.pace === 'AHEAD') points.push({ tone: 'warn', text: 'Day-to-day spending is running faster than the plan.' });
  if (plan.runsOutBeforePayday) points.push({ tone: 'warn', text: 'At this pace your balance may run out before payday.' });
  const fixed: FixedLine[] = plan.commitments
    .slice(0, 8)
    .map((x) => ({ name: x.name, amount: x.amount, paid: x.paid, state: x.state, note: x.state === 'PAID' ? undefined : x.due ? `due ${day(x.due)}` : x.note }));

  // A payment this big, counted as everyday spending, is most likely rent, a loan or a fee that simply has not repeated yet.
  const bigPayments: BigPayment[] = plan.topFlexible.map((p) => ({ tx: p.tx, amount: p.amount, maybeMonthly: plan.flexibleBudget > 0 ? p.amount >= plan.flexibleBudget * 0.3 : p.amount > 0 }));
  const suspect = bigPayments.find((b) => b.maybeMonthly);
  if (suspect) points.push({ tone: 'info', text: `${suspect.tx.counterparty?.trim() || 'One payment'} (${formatEtb(suspect.amount)}) is counted as everyday spending. If it repeats every month, mark it as a monthly payment and it moves out of your daily money.` });

  return { headline, period: periodText(plan), steps, fixed, bigPayments, points };
}
