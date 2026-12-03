import { formatEtb } from '@/domain/money';
import { Insights } from './insights';

export type InsightTone = 'good' | 'warn' | 'info';

export interface InsightCard {
  id: string;
  tone: InsightTone;
  /** One short, plain sentence. */
  title: string;
  /** What it means or what to do, in everyday words. */
  body: string;
}

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;

/**
 * Plain-language highlights for a month: what stands out, in the order worth reading. Saving is always described as
 * saving, never as spending. At most `max` cards, so the screen stays calm.
 */
export function insightCards(i: Insights, max = 4): InsightCard[] {
  const cards: InsightCard[] = [];
  const { current: c } = i;
  const unit = i.unit === 'month' ? 'last month' : 'the last pay cycle';

  if (c.saved > 0) {
    const share = c.income > 0 ? ` That is ${pct(c.saved / c.income)} of what came in.` : '';
    cards.push({ id: 'saved', tone: 'good', title: `You put ${formatEtb(c.saved)} aside`, body: `Equb contributions and savings are kept apart from spending, so they never count against you.${share}` });
  }

  if (c.income > 0 && c.expenses > c.income) {
    cards.push({ id: 'overspent', tone: 'warn', title: `You spent ${formatEtb(c.expenses - c.income)} more than came in`, body: 'Look at the biggest payees below to see where it went.' });
  } else if (c.income > 0 && i.savingsRate !== null && i.savingsRate >= 0.2) {
    cards.push({ id: 'kept', tone: 'good', title: `You kept ${pct(i.savingsRate)} of your income`, body: 'That is a healthy cushion. Moving some of it into Savings or an equb makes it harder to spend by accident.' });
  }

  if (i.expenseChange !== null && Math.abs(i.expenseChange) >= 0.15) {
    const up = i.expenseChange > 0;
    cards.push({ id: 'trend', tone: up ? 'warn' : 'good', title: `Spending is ${up ? 'up' : 'down'} ${pct(i.expenseChange)} on ${unit}`, body: up ? 'Check which bucket grew the most.' : 'Nice, keep going.' });
  }

  if (i.isCurrent && i.projectedSpend !== null && c.income > 0 && i.projectedSpend > c.income) {
    cards.push({ id: 'pace', tone: 'warn', title: `At this pace you will spend about ${formatEtb(i.projectedSpend)}`, body: 'That is more than you have received this period. Slowing down a little now makes a big difference.' });
  }

  const over = c.buckets.filter((b) => b.overspent).length;
  if (over > 0) cards.push({ id: 'over', tone: 'warn', title: `${over} bucket${over === 1 ? ' is' : 's are'} over its limit`, body: 'Open Plan to move money between buckets or raise a limit.' });

  if (c.uncategorizedSpend > 0) cards.push({ id: 'unsorted', tone: 'info', title: `${formatEtb(c.uncategorizedSpend)} is not in a bucket yet`, body: 'Sorting it makes every number on this page more accurate.' });

  const top = i.topPayees[0];
  if (top && c.expenses > 0 && top.total / c.expenses >= 0.3) cards.push({ id: 'top', tone: 'info', title: `${top.name} is ${pct(top.total / c.expenses)} of your spending`, body: `${formatEtb(top.total)} over ${top.count} payment${top.count === 1 ? '' : 's'}.` });

  return cards.slice(0, max);
}
