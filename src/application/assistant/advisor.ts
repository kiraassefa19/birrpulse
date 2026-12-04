import { SAVINGS_BUCKET_ID } from '@/domain/budget';
import { formatEtb } from '@/domain/money';
import { fmtDate } from '@/application/dates';
import { Insights } from '../analytics/insights';
import { BudgetPlan } from '../pay-cycle';
import { explainSafeToSpend } from './explain-plan';
import { GENERAL_ADVICE_NOTE, Point } from './types';

export type QuestionId = 'safe_today' | 'where_went' | 'saving_enough' | 'this_week' | 'cut_back' | 'cushion' | 'coming_up';

export const QUESTIONS: ReadonlyArray<{ id: QuestionId; label: string }> = [
  { id: 'safe_today', label: 'Why is this my safe-to-spend number?' },
  { id: 'where_went', label: 'Where did my money go?' },
  { id: 'saving_enough', label: 'Am I saving enough?' },
  { id: 'this_week', label: 'How should I plan this week?' },
  { id: 'cut_back', label: 'Where can I cut back?' },
  { id: 'cushion', label: 'How long would my money last?' },
  { id: 'coming_up', label: 'What bills are coming up?' },
];

export interface AdvisorInput {
  plan: BudgetPlan;
  insights: Insights;
  /** The balance across the user's accounts, when known. */
  balance?: number;
}

export interface Answer {
  id: QuestionId;
  question: string;
  headline: string;
  points: Point[];
  /** Concrete next steps, shortest first. */
  tips: string[];
  note: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const label = (id: QuestionId) => QUESTIONS.find((q) => q.id === id)!.label;

/** What people tend to want to know first, given where their money stands right now. */
export function suggestedQuestions({ plan, insights }: AdvisorInput): QuestionId[] {
  const urgent: QuestionId[] = [];
  if (plan.leftToday < 0 || plan.runsOutBeforePayday) urgent.push('safe_today', 'cut_back');
  if (plan.commitments.some((c) => c.state === 'LATE' || c.state === 'DUE')) urgent.push('coming_up');
  if (insights.current.income > 0 && insights.current.saved === 0) urgent.push('saving_enough');
  const order = [...urgent, 'safe_today', 'where_went', 'saving_enough', 'this_week', 'cut_back', 'cushion', 'coming_up'] as QuestionId[];
  return [...new Set(order)];
}

/** A plain answer built only from the user's own numbers. Nothing leaves the phone. */
export function answerQuestion(id: QuestionId, { plan, insights, balance }: AdvisorInput): Answer {
  const c = insights.current;
  const points: Point[] = [];
  const tips: string[] = [];
  let headline = '';
  const spending = c.buckets.filter((b) => b.id !== SAVINGS_BUCKET_ID && b.spent > 0).sort((a, b) => b.spent - a.spent);

  switch (id) {
    case 'safe_today': {
      const e = explainSafeToSpend(plan);
      headline = e.headline;
      points.push(...e.points);
      tips.push('Open Plan to see every fixed cost that is taken out first.');
      break;
    }
    case 'where_went': {
      if (c.expenses <= 0) {
        headline = 'No spending in this period yet.';
        break;
      }
      headline = `You spent ${formatEtb(c.expenses)} this period.`;
      for (const b of spending.slice(0, 3)) points.push({ tone: 'info', text: `${b.label}: ${formatEtb(b.spent)} (${pct(b.spent / c.expenses)}).` });
      const top = insights.topPayees[0];
      if (top) points.push({ tone: 'info', text: `Most paid to ${top.name}: ${formatEtb(top.total)} in ${top.count} payment${top.count === 1 ? '' : 's'}.` });
      if (c.saved > 0) points.push({ tone: 'good', text: `Separately, you put ${formatEtb(c.saved)} aside. That is saving, not spending.` });
      if (c.uncategorizedSpend > 0) tips.push(`Sort the ${formatEtb(c.uncategorizedSpend)} that is not in a bucket for a clearer picture.`);
      break;
    }
    case 'saving_enough': {
      if (c.income <= 0) {
        headline = 'No income recorded yet this period, so there is nothing to compare.';
        break;
      }
      const rate = c.saved / c.income;
      headline = c.saved > 0 ? `You saved ${formatEtb(c.saved)}, which is ${pct(rate)} of what came in.` : 'You have not put anything aside this period.';
      if (rate >= 0.2) points.push({ tone: 'good', text: 'That is a strong saving rate. Many people aim for 10% to 20%.' });
      else if (rate >= 0.1) points.push({ tone: 'good', text: 'That is within the usual 10% to 20% target.' });
      else points.push({ tone: 'warn', text: 'Many people aim to save at least 10% of income.' });
      if (plan.goalsShort > 0) points.push({ tone: 'warn', text: `Your goals need ${formatEtb(plan.goalsShort)} more each month than your Savings share covers.` });
      points.push({ tone: 'info', text: 'Equb contributions count as saving here.' });
      tips.push(`Setting aside ${formatEtb(Math.round(c.income * 0.1))} (10%) on the day salary arrives makes saving automatic.`);
      break;
    }
    case 'this_week': {
      headline = plan.cycle.daysLeft > 0
        ? `About ${formatEtb(Math.max(0, plan.weekLeft))} is safe to spend over the next ${plan.weekDays} day${plan.weekDays === 1 ? '' : 's'}.`
        : 'Your payday window has passed, so there is no weekly figure yet.';
      const due = plan.commitments.filter((x) => x.state === 'LATE' || x.state === 'DUE');
      for (const x of due.slice(0, 3)) points.push({ tone: 'warn', text: `${x.name}: ${formatEtb(x.amount - x.paid)} ${x.state === 'LATE' ? 'is late' : 'is due'}${x.due ? ` (${fmtDate(x.due, { day: 'numeric', month: 'short' })})` : ''}.` });
      if (plan.equbDue > 0) points.push({ tone: 'info', text: `${formatEtb(plan.equbDue)} of equb contributions still to pay before payday.` });
      if (plan.weekLeft < 0) tips.push('You are over for the week. Skip optional spending until the allowance catches up.');
      else tips.push('Plan the big costs of the week first, then spread what is left.');
      break;
    }
    case 'cut_back': {
      const over = c.buckets.filter((b) => b.overspent && b.id !== SAVINGS_BUCKET_ID);
      if (over.length === 0 && spending.length === 0) {
        headline = 'There is nothing to cut back yet.';
        break;
      }
      headline = over.length > 0 ? `${over.length} bucket${over.length === 1 ? ' is' : 's are'} over its limit.` : 'No bucket is over its limit.';
      for (const b of over.slice(0, 3)) points.push({ tone: 'warn', text: `${b.label} is ${formatEtb(Math.max(0, -b.remaining))} over.` });
      const flexible = spending.find((b) => !over.includes(b));
      if (flexible) points.push({ tone: 'info', text: `${flexible.label} is your biggest everyday cost at ${formatEtb(flexible.spent)}.` });
      tips.push('Pick one bucket and give it a smaller weekly limit instead of cutting everywhere.');
      if (plan.pace === 'AHEAD') tips.push('Daily spending is running ahead of plan. Even a small cut each day helps.');
      break;
    }
    case 'cushion': {
      const monthly = insights.projectedSpend ?? c.expenses;
      if (balance === undefined || monthly <= 0) {
        headline = 'There is not enough information yet to work this out.';
        break;
      }
      const months = balance / monthly;
      headline = `Your ${formatEtb(balance)} would cover about ${months.toFixed(1)} month${months === 1 ? '' : 's'} at your current spending.`;
      if (months >= 3) points.push({ tone: 'good', text: 'Three months or more is a solid emergency cushion.' });
      else points.push({ tone: 'warn', text: 'Aim for at least three months of spending as an emergency cushion.' });
      if (plan.runwayDays !== null) points.push({ tone: plan.runsOutBeforePayday ? 'warn' : 'info', text: `Until payday it would last about ${plan.runwayDays} day${plan.runwayDays === 1 ? '' : 's'}.` });
      tips.push(`A cushion of three months is about ${formatEtb(Math.round(monthly * 3))}.`);
      break;
    }
    case 'coming_up': {
      const open = plan.commitments.filter((x) => x.state !== 'PAID');
      if (open.length === 0) {
        headline = 'Nothing is waiting to be paid this period.';
        break;
      }
      headline = `${open.length} payment${open.length === 1 ? ' is' : 's are'} still to pay, ${formatEtb(open.reduce((s, x) => s + (x.amount - x.paid), 0))} in total.`;
      for (const x of open.slice(0, 5)) points.push({ tone: x.state === 'LATE' ? 'warn' : 'info', text: `${x.name}: ${formatEtb(x.amount - x.paid)}${x.due ? `, ${fmtDate(x.due, { day: 'numeric', month: 'short' })}` : ''}${x.state === 'LATE' ? ' (late)' : ''}.` });
      tips.push('These are already set aside from your daily money, so paying them will not change your safe-to-spend number.');
      break;
    }
  }
  return { id, question: label(id), headline, points, tips, note: GENERAL_ADVICE_NOTE };
}
