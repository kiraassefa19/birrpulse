import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';
import { startOfDay } from './date-ranges';

const DAY = 24 * 60 * 60 * 1000;

export interface RecurringPayment {
  name: string;
  /** Typical amount of one payment. */
  amount: Santim;
  /** Days between payments. */
  everyDays: number;
  count: number;
  lastPaid: Date;
  nextExpected: Date;
  /** Rough cost per 30 days. */
  monthlyCost: Santim;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/**
 * Payments to the same payee that repeat on a steady rhythm with a similar amount: rent, subscriptions, bills.
 * Needs at least 3 payments, roughly weekly or monthly, within 15% of the usual amount, and still going recently.
 */
export function detectRecurring(txs: readonly Transaction[], now: Date = new Date()): RecurringPayment[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    const key = counterpartyKey(t.counterparty);
    if (!key || t.direction !== 'DEBIT' || t.isInternal) continue;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }

  const found: RecurringPayment[] = [];
  for (const list of groups.values()) {
    if (list.length < 3) continue;
    const sorted = [...list].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    const gaps = sorted.slice(1).map((t, i) => Math.round((startOfDay(t.occurredAt).getTime() - startOfDay(sorted[i]!.occurredAt).getTime()) / DAY));
    const every = median(gaps);
    const weekly = every >= 6 && every <= 8;
    const monthly = every >= 26 && every <= 35;
    if (!weekly && !monthly) continue;
    if (gaps.some((g) => Math.abs(g - every) > Math.max(3, every * 0.2))) continue;

    const amount = median(sorted.map((t) => netAmount(t)));
    if (amount <= 0 || sorted.some((t) => Math.abs(netAmount(t) - amount) > amount * 0.15)) continue;

    const last = sorted[sorted.length - 1]!;
    const next = new Date(startOfDay(last.occurredAt).getTime() + every * DAY);
    if (now.getTime() - last.occurredAt.getTime() > every * 2.5 * DAY) continue; // stopped

    found.push({
      name: last.counterparty!.trim(),
      amount: Math.round(amount),
      everyDays: every,
      count: sorted.length,
      lastPaid: last.occurredAt,
      nextExpected: next,
      monthlyCost: Math.round((amount * 30) / every),
    });
  }
  return found.sort((a, b) => b.monthlyCost - a.monthlyCost);
}
