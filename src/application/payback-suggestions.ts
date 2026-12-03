import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';
import { expenseCandidates, NEAR_REACH } from './paybacks';
import { isSalarySender } from './salary';

const DAY = 24 * 60 * 60 * 1000;
/** Only deposits from the last month are offered; older ones are for the manual picker. */
const RECENT_DAYS = 30;
/** What it takes to be offered: an even split or a friend who has paid back before, plus being close in time. */
const MIN_SCORE = 4;

export interface PaybackSuggestion {
  /** Stable per expense, so saying No once keeps it away. */
  id: string;
  expense: Transaction;
  /** The deposits that look like repayments, oldest first. */
  credits: Transaction[];
  total: Santim;
}

/** Whole friends splitting a bill: the deposit times 2 to 8 comes to the expense, give or take a birr or 2%. */
function isEvenShare(credit: Santim, expense: Santim): boolean {
  const slack = Math.max(100, expense * 0.02);
  for (let people = 2; people <= 8; people++) if (Math.abs(credit * people - expense) <= slack) return true;
  return false;
}

/**
 * Finds deposits that look like friends paying you back, so you can answer yes instead of linking them by hand.
 * A deposit is matched to an expense close to it in time, before or after, when:
 *  - it is an even share of the expense (a quarter of a lunch for four, a third of a taxi for three), and/or
 *  - the sender has paid you back before (you linked one of their deposits earlier),
 * and, either way, it is within a few days of the expense. Salary, transfers between your own accounts and deposits
 * already linked are never offered. Several deposits for the same expense are offered together.
 */
export function suggestPaybacks(
  txs: readonly Transaction[],
  options: { dismissed: readonly string[]; salarySenders: readonly string[]; now?: Date },
): PaybackSuggestion[] {
  const { dismissed, salarySenders, now = new Date() } = options;
  const since = now.getTime() - RECENT_DAYS * DAY;

  // Who has paid you back before, from the links you made.
  const paidBefore = new Set(txs.filter((t) => t.direction === 'CREDIT' && t.paybackFor).map((t) => counterpartyKey(t.counterparty)).filter((k): k is string => !!k));

  const credits = txs.filter(
    (t) => t.direction === 'CREDIT' && !t.isInternal && !t.isSalary && !t.paybackFor && netAmount(t) > 0 && t.occurredAt.getTime() >= since && !isSalarySender(t.counterparty, salarySenders),
  );

  const remaining = (e: Transaction): Santim => e.amount - (e.repaid ?? 0);
  const groups = new Map<string, { expense: Transaction; credits: Transaction[] }>();

  for (const credit of credits) {
    const sender = counterpartyKey(credit.counterparty);
    let best: { expense: Transaction; score: number; gap: number } | undefined;
    for (const expense of expenseCandidates(credit, txs, NEAR_REACH)) {
      if (expense.kind === 'AIRTIME' || remaining(expense) < credit.amount || dismissed.includes(`payback:${expense.id}`)) continue;
      const gap = Math.abs(expense.occurredAt.getTime() - credit.occurredAt.getTime()) / DAY;
      const score = (isEvenShare(credit.amount, expense.amount) ? 3 : 0) + (sender && paidBefore.has(sender) ? 3 : 0) + (gap <= 1 ? 2 : gap <= 3 ? 1 : 0);
      if (score < MIN_SCORE) continue;
      if (!best || score > best.score || (score === best.score && gap < best.gap)) best = { expense, score, gap };
    }
    if (!best) continue;
    const group = groups.get(best.expense.id) ?? { expense: best.expense, credits: [] };
    group.credits.push(credit);
    groups.set(best.expense.id, group);
  }

  const out: PaybackSuggestion[] = [];
  for (const { expense, credits: list } of groups.values()) {
    // Offer deposits oldest first, only as many as the expense can still absorb.
    let room = remaining(expense);
    const fit: Transaction[] = [];
    for (const c of [...list].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())) {
      if (c.amount > room) continue;
      fit.push(c);
      room -= c.amount;
    }
    if (fit.length > 0) out.push({ id: `payback:${expense.id}`, expense, credits: fit, total: fit.reduce((s, c) => s + c.amount, 0) });
  }
  return out.sort((a, b) => Math.max(...b.credits.map((c) => c.occurredAt.getTime())) - Math.max(...a.credits.map((c) => c.occurredAt.getTime())));
}
