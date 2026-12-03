import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { Bill } from './bills';
import { counterpartyKey } from './categorization';
import { startOfDay } from './date-ranges';
import { detectRecurring } from './recurring';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Everything that costs the same on a rhythm: bills the user set up, payments they marked as monthly, and ones
 * BirrPulse spotted repeating by itself. One list with what each costs a month and a year, because "it is only 400 a
 * month" is how a year of 4,800 goes unnoticed.
 */
export type SubscriptionSource = 'BILL' | 'MARKED' | 'DETECTED';

export interface Subscription {
  key: string;
  name: string;
  amount: Santim;
  everyDays: number;
  monthlyCost: Santim;
  yearlyCost: Santim;
  lastPaid?: Date;
  nextExpected?: Date;
  source: SubscriptionSource;
  /** Already marked as a monthly payment, so it stays out of the daily plan. */
  marked: boolean;
}

export interface SubscriptionList {
  items: Subscription[];
  monthlyTotal: Santim;
  yearlyTotal: Santim;
}

/**
 * What a payment costs per month. A payment made every month costs its full amount (twelve a year, whatever the month's
 * length); a weekly one costs 52 a year; anything else is spread by the days between payments.
 */
export const monthlyOf = (amount: Santim, everyDays: number): Santim =>
  everyDays >= 26 && everyDays <= 35 ? amount : everyDays >= 6 && everyDays <= 8 ? Math.round((amount * 52) / 12) : Math.round((amount * 30.44) / Math.max(1, everyDays));

export function subscriptions(txs: readonly Transaction[], marks: readonly string[], bills: readonly Bill[], now: Date = new Date()): SubscriptionList {
  const found = new Map<string, Subscription>();
  const add = (s: Subscription) => {
    const existing = found.get(s.key);
    // A bill the user set up outranks a mark, which outranks a guess.
    const rank = { BILL: 0, MARKED: 1, DETECTED: 2 } as const;
    if (!existing || rank[s.source] < rank[existing.source]) found.set(s.key, s);
  };
  const spend = txs.filter((t) => t.direction === 'DEBIT' && !t.isInternal && !t.equb && t.bucket !== 'SAVINGS');
  const lastTo = (key: string): Transaction | undefined =>
    spend.filter((t) => counterpartyKey(t.counterparty) === key).sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())[0];

  for (const r of detectRecurring(spend, now)) {
    const key = counterpartyKey(r.name);
    if (!key) continue;
    add({ key, name: r.name, amount: r.amount, everyDays: r.everyDays, monthlyCost: monthlyOf(r.amount, r.everyDays), yearlyCost: monthlyOf(r.amount, r.everyDays) * 12, lastPaid: r.lastPaid, nextExpected: r.nextExpected, source: 'DETECTED', marked: marks.includes(`payee:${key}`) });
  }
  for (const m of marks) {
    if (!m.startsWith('payee:')) continue;
    const key = m.slice('payee:'.length);
    const last = lastTo(key);
    if (!last) continue;
    const amount = netAmount(last);
    add({ key, name: last.counterparty!.trim(), amount, everyDays: 30, monthlyCost: amount, yearlyCost: amount * 12, lastPaid: last.occurredAt, nextExpected: new Date(startOfDay(last.occurredAt).getTime() + 30 * DAY), source: 'MARKED', marked: true });
  }
  for (const b of bills) {
    const key = counterpartyKey(b.payee) ?? `bill:${b.id}`;
    const last = counterpartyKey(b.payee) ? lastTo(key) : undefined;
    add({ key, name: b.name, amount: b.amount, everyDays: 30, monthlyCost: b.amount, yearlyCost: b.amount * 12, lastPaid: last?.occurredAt, source: 'BILL', marked: counterpartyKey(b.payee) ? marks.includes(`payee:${key}`) : true });
  }
  const items = [...found.values()].sort((a, b) => b.monthlyCost - a.monthlyCost || a.name.localeCompare(b.name));
  return { items, monthlyTotal: items.reduce((s, i) => s + i.monthlyCost, 0), yearlyTotal: items.reduce((s, i) => s + i.yearlyCost, 0) };
}

