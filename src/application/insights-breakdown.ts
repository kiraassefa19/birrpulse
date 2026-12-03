import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { Bill, matchesBill } from './bills';
import { counterpartyKey } from './categorization';
import { detectRecurring } from './recurring';

/**
 * Display-only figures for Insights that the period summary does not keep apart. Nothing here changes a budget: the
 * plan on Home works its own numbers out in pay-cycle.ts, and these follow the same idea so the two read alike.
 */

export interface SpendingMix {
  /** Bills, equb contributions and payments that recur about monthly at the usual amount (rent, school fees). */
  fixed: Santim;
  /** Everything else: what day-to-day choices decide. */
  dayToDay: Santim;
  /** Day-to-day spending per day over the days counted. */
  dayToDayPerDay: Santim;
  fixedCount: number;
}

const inside = (t: Transaction, from: Date, to: Date) => t.occurredAt >= from && t.occurredAt < to;

/**
 * Splits a period's spending into fixed costs and day-to-day spending. `days` is how many days to average over (the
 * days so far for the current period). Recurring payments are found from everything up to `now`, so a rent paid for
 * the third month running counts as fixed even when the period being viewed is the first.
 */
export function spendingMix(txs: readonly Transaction[], range: { from: Date; to: Date }, days: number, opts: { bills?: readonly Bill[]; now?: Date } = {}): SpendingMix {
  const now = opts.now ?? new Date();
  const monthly = detectRecurring(txs, now)
    .filter((r) => r.everyDays >= 26)
    .flatMap((r) => {
      const key = counterpartyKey(r.name);
      return key ? [{ key, amount: r.amount }] : [];
    });
  const bills = opts.bills ?? [];
  const isFixed = (t: Transaction) =>
    !!t.equb || bills.some((b) => matchesBill(b, t)) || monthly.some((r) => counterpartyKey(t.counterparty) === r.key && Math.abs(netAmount(t) - r.amount) <= r.amount * 0.15);

  let fixed = 0;
  let dayToDay = 0;
  let fixedCount = 0;
  for (const t of txs) {
    if (t.isInternal || t.direction !== 'DEBIT' || !inside(t, range.from, range.to)) continue;
    if (isFixed(t)) {
      fixed += netAmount(t);
      fixedCount += 1;
    } else dayToDay += netAmount(t);
  }
  return { fixed, dayToDay, dayToDayPerDay: Math.round(dayToDay / Math.max(days, 1)), fixedCount };
}

export interface EqubFlow {
  /** Paid into equbs in the period. Counted as saving, not as spending on anything. */
  contributed: Santim;
  contributions: number;
  /** Equb pots taken in the period: the member's own money coming back, not earnings. */
  payout: Santim;
  payouts: number;
  /** Payer keys (see counterpartyKey) whose money in the period was an equb pot, to label them among income sources. */
  payoutPayers: string[];
}

/** What went into and came out of equbs in a period. */
export function equbFlow(txs: readonly Transaction[], range: { from: Date; to: Date }): EqubFlow {
  const flow: EqubFlow = { contributed: 0, contributions: 0, payout: 0, payouts: 0, payoutPayers: [] };
  for (const t of txs) {
    if (t.isInternal || !inside(t, range.from, range.to)) continue;
    if (t.direction === 'DEBIT' && t.equb) {
      flow.contributed += netAmount(t);
      flow.contributions += 1;
    } else if (t.direction === 'CREDIT' && t.equbPayout) {
      flow.payout += netAmount(t);
      flow.payouts += 1;
      const key = counterpartyKey(t.counterparty);
      if (key && !flow.payoutPayers.includes(key)) flow.payoutPayers.push(key);
    }
  }
  return flow;
}

/** Buckets with spending first (biggest first), then the empty ones in their usual order, so long lists stay readable. */
export function orderBuckets<T extends { spent: Santim }>(buckets: readonly T[]): { used: T[]; empty: T[] } {
  const used = buckets.filter((b) => b.spent > 0).sort((a, b) => b.spent - a.spent);
  return { used, empty: buckets.filter((b) => b.spent <= 0) };
}
