import { SAVINGS_BUCKET_ID } from '@/domain/budget';
import { formatEtb, Santim } from '@/domain/money';
import { netAmount } from '@/domain/transaction';
import { Insights } from './insights';

export type StoryTone = 'good' | 'warn' | 'bad' | 'info';

export interface StoryLine {
  id: string;
  tone: StoryTone;
  icon: 'arrowUp' | 'arrowDown' | 'alert' | 'check' | 'clock' | 'target' | 'piggy' | 'calendar' | 'tag';
  text: string;
}

const DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;
/** Ignore movements too small to mean anything: under 5% of the month's spending and under 100 birr. */
const meaningful = (amount: Santim, spent: Santim) => Math.abs(amount) >= Math.max(10_000, spent * 0.05);

/** Equb money in the period, which the summary counts as ordinary income and spending but people think of as savings. */
export interface StoryExtras {
  /** Equb pots taken: the member's own contributions coming back. */
  equbPayout?: Santim;
  /** Paid into equbs. */
  equbContributed?: Santim;
}

/**
 * A few plain sentences about what stood out in the month, most useful first: how spending moved, what drove it,
 * buckets over or near their limit, the pace for the rest of the month, a day-of-week habit, one big payment, and
 * how much was kept. Nothing is said when there is nothing notable. At most `max` lines.
 * An equb payout is left out of what was kept, since it is savings coming back rather than earnings.
 */
export function monthStory(ins: Insights, max = 5, extras: StoryExtras = {}): StoryLine[] {
  const { current, previous } = ins;
  const payout = Math.max(0, extras.equbPayout ?? 0);
  const lines: StoryLine[] = [];

  if (ins.expenseChange !== null && meaningful(current.expenses - previous.expenses, previous.expenses) && Math.abs(ins.expenseChange) >= 0.05) {
    const up = ins.expenseChange > 0;
    lines.push({
      id: 'change',
      tone: up ? 'bad' : 'good',
      icon: up ? 'arrowUp' : 'arrowDown',
      text: `You spent ${pct(ins.expenseChange)} ${up ? 'more' : 'less'} than last ${ins.unit} (${up ? '+' : '−'}${formatEtb(Math.abs(current.expenses - previous.expenses))}).`,
    });

    // The bucket that moved the most explains the change.
    const movers = current.buckets
      .filter((b) => b.id !== SAVINGS_BUCKET_ID)
      .map((b) => ({ b, delta: b.spent - (previous.buckets.find((p) => p.id === b.id)?.spent ?? 0) }))
      .filter((m) => (up ? m.delta > 0 : m.delta < 0))
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const top = movers[0];
    if (top && meaningful(top.delta, current.expenses)) {
      lines.push({ id: 'driver', tone: up ? 'bad' : 'good', icon: 'tag', text: `${top.b.label} ${up ? 'rose' : 'fell'} the most: ${up ? '+' : '−'}${formatEtb(Math.abs(top.delta))} compared with last ${ins.unit}.` });
    }
  }

  const over = current.buckets.filter((b) => b.id !== SAVINGS_BUCKET_ID && b.overspent && b.allocated > 0);
  for (const b of over.slice(0, 2)) lines.push({ id: `over-${b.id}`, tone: 'bad', icon: 'alert', text: `${b.label} went over its limit by ${formatEtb(b.spent - b.allocated)}.` });
  // A paid rent sits near its limit by design, so monthly buckets are only mentioned once they go over.
  const close = current.buckets.filter((b) => b.id !== SAVINGS_BUCKET_ID && !b.fixed && !b.overspent && b.allocated > 0 && b.spent / b.allocated >= 0.8);
  if (close.length > 0) lines.push({ id: 'close', tone: 'warn', icon: 'clock', text: `${close.map((b) => b.label).join(' and ')} ${close.length === 1 ? 'is' : 'are'} close to ${close.length === 1 ? 'its' : 'their'} limit.` });

  if (ins.isCurrent && ins.projectedSpend !== null) {
    const plan = current.buckets.filter((b) => b.id !== SAVINGS_BUCKET_ID).reduce((s, b) => s + b.allocated, 0);
    if (plan > 0 && current.expenses > 0) {
      const diff = ins.projectedSpend - plan;
      lines.push(
        diff > plan * 0.05
          ? { id: 'pace', tone: 'warn', icon: 'target', text: `At this pace you will spend about ${formatEtb(ins.projectedSpend)}, ${formatEtb(diff)} over your plan.` }
          : { id: 'pace', tone: 'good', icon: 'check', text: `You are on pace to stay within your plan of ${formatEtb(plan)}.` },
      );
    }
  }

  const days = ins.weekdaySpend;
  const busiest = days.reduce((best, v, i) => (v > days[best]! ? i : best), 0);
  if (current.expenses > 0 && ins.dailySpend.filter((v) => v > 0).length >= 6 && days[busiest]! / current.expenses >= 0.25) {
    lines.push({ id: 'weekday', tone: 'info', icon: 'calendar', text: `${pct(days[busiest]! / current.expenses)} of your spending happens on ${DAYS[busiest]}.` });
  }

  const big = ins.biggestExpense;
  // An equb contribution is saving, so a big one is not a spending habit worth pointing out.
  if (big && !big.equb && current.expenses > 0 && netAmount(big) / current.expenses >= 0.3 && ins.transactionCount >= 5) {
    lines.push({ id: 'big', tone: 'info', icon: 'arrowUp', text: `One payment${big.counterparty ? `, ${big.counterparty},` : ''} made up ${pct(netAmount(big) / current.expenses)} of the ${ins.unit}'s spending.` });
  }

  if (payout > 0) {
    lines.push({ id: 'equb-payout', tone: 'info', icon: 'piggy', text: `${formatEtb(payout)} of the money in was your equb payout: your own savings coming back, so it is not counted as earnings below.` });
  } else if ((extras.equbContributed ?? 0) > 0) {
    lines.push({ id: 'equb-in', tone: 'good', icon: 'piggy', text: `You put ${formatEtb(extras.equbContributed!)} into your equb, counted as savings.` });
  }

  const earned = current.income - payout;
  const kept = current.net - payout;
  const rate = earned > 0 ? kept / earned : null;
  if (rate !== null) {
    lines.push(
      rate >= 0.1
        ? { id: 'kept', tone: 'good', icon: 'piggy', text: `You kept ${pct(rate)} of your income (${formatEtb(kept)}).` }
        : rate < 0
          ? { id: 'kept', tone: 'bad', icon: 'alert', text: `You spent ${formatEtb(-kept)} more than you earned.` }
          : { id: 'kept', tone: 'info', icon: 'piggy', text: `You kept ${pct(rate)} of your income.` },
    );
  }

  // Problems first, then good news, then neutral notes.
  const order: Record<StoryTone, number> = { bad: 0, warn: 1, good: 2, info: 3 };
  return lines.map((l, i) => ({ l, i })).sort((a, b) => order[a.l.tone] - order[b.l.tone] || a.i - b.i).map((x) => x.l).slice(0, max);
}

/** A plain-text summary of a period to send to someone or keep: the totals, then the notable points. */
export function summaryText(ins: Insights, label: string, format: (amount: Santim) => string = formatEtb, extras: StoryExtras = {}): string {
  const { current } = ins;
  const lines = [
    `BirrPulse · ${label}`,
    `In ${format(current.income)} · Out ${format(current.expenses)} · ${current.net >= 0 ? 'Kept' : 'Short by'} ${format(Math.abs(current.net))}`,
    ...monthStory(ins, 5, extras).map((l) => `• ${l.text}`),
  ];
  if (ins.topPayees.length > 0) lines.push('', 'Biggest payees:', ...ins.topPayees.slice(0, 3).map((p) => `${p.name}: ${format(p.total)}`));
  return lines.join('\n');
}
