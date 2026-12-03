import { BucketConfig, isFixedBucket, SAVINGS_BUCKET_ID } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { idsOf, netAmount, Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';
import { startOfDay } from './date-ranges';
import type { Suggestion } from './suggestions';

/**
 * Payments the user says are paid once a month (rent to a landlord, a tutor, a subscription). The daily plan keeps them
 * out of day-to-day spending and sets their usual amount aside before they are paid, instead of spreading them over the
 * days. A mark is "payee:<name>" for every payment to that name, or "tx:<id>" for one payment that has no name.
 */
const DAY = 24 * 60 * 60 * 1000;
/** A payment smaller than this (200 ETB) is never offered as a monthly payment: it would just be everyday shopping. */
const MIN_SUGGESTED: Santim = 20_000;
/** How far back the usual amount is looked for when the payment has not been made yet this period. */
const LOOKBACK_DAYS = 100;

export const monthlyKey = (tx: Pick<Transaction, 'id' | 'counterparty'>): string => {
  const key = counterpartyKey(tx.counterparty);
  return key ? `payee:${key}` : `tx:${tx.id}`;
};

export const isMarkedMonthly = (tx: Pick<Transaction, 'id' | 'alsoIds' | 'counterparty'>, marks: readonly string[]): boolean => {
  const key = counterpartyKey(tx.counterparty);
  return (!!key && marks.includes(`payee:${key}`)) || idsOf(tx).some((id) => marks.includes(`tx:${id}`));
};

/** Marks (or unmarks) a payment: by payee name when it has one, so future payments follow, else just this payment. */
export function setMonthly(marks: readonly string[], tx: Pick<Transaction, 'id' | 'alsoIds' | 'counterparty'>, on: boolean): string[] {
  const own = new Set([monthlyKey(tx), ...idsOf(tx).map((id) => `tx:${id}`)]);
  const rest = marks.filter((m) => !own.has(m));
  return on ? [...rest, monthlyKey(tx)] : rest;
}

/** Keeps only well-formed marks, so a damaged settings file can never break the plan. */
export function sanitizeMonthly(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set((raw as unknown[]).filter((m): m is string => typeof m === 'string' && /^(payee|tx):\S.{0,118}$/.test(m)))].slice(-300);
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/**
 * "Is Landlord a monthly payment?": a payee paid twice or more, a month apart each time, for about the same amount, and
 * still going. Asked rather than assumed, since two similar payments could be a coincidence. Equb contributions, savings
 * and buckets already treated as monthly are left out.
 */
export function suggestMonthlyPayments(txs: readonly Transaction[], marks: readonly string[], buckets: readonly BucketConfig[], dismissed: readonly string[], now: Date = new Date()): Suggestion[] {
  const fixed = new Set(buckets.filter(isFixedBucket).map((b) => b.id));
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    const key = counterpartyKey(t.counterparty);
    if (!key || t.direction !== 'DEBIT' || t.isInternal || t.equb || t.bucket === SAVINGS_BUCKET_ID || (t.bucket && fixed.has(t.bucket))) continue;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const out: Extract<Suggestion, { kind: 'monthlyPayment' }>[] = [];
  for (const [key, list] of groups) {
    const id = `monthly:${key}`;
    if (list.length < 2 || marks.includes(`payee:${key}`) || dismissed.includes(id)) continue;
    const sorted = [...list].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    const gaps = sorted.slice(1).map((t, i) => Math.round((startOfDay(t.occurredAt).getTime() - startOfDay(sorted[i]!.occurredAt).getTime()) / DAY));
    if (gaps.some((g) => g < 25 || g > 36)) continue;
    const amount = median(sorted.map((t) => netAmount(t)));
    if (amount < MIN_SUGGESTED || sorted.some((t) => Math.abs(netAmount(t) - amount) > amount * 0.1)) continue;
    if (now.getTime() - sorted[sorted.length - 1]!.occurredAt.getTime() > 45 * DAY) continue; // stopped
    out.push({ kind: 'monthlyPayment', id, payee: sorted[sorted.length - 1]!.counterparty!.trim(), payeeKey: key, amount: Math.round(amount), count: sorted.length });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

export interface MonthlyItem {
  key: string;
  name: string;
  /** What was paid this period, or the usual amount still to come. */
  amount: Santim;
  paid: boolean;
  /** The day of the month it was last paid on, so a forecast knows roughly when the next one goes out. */
  day: number;
}

/**
 * The monthly payments the plan knows about for the period [from, to): the ones already paid, and the ones still to pay,
 * at the amount last paid. A payee already covered by a monthly bucket or a bill is left out of the "still to pay" part,
 * because that money is set aside by the bucket or the bill.
 */
export function monthlyItems(
  txs: readonly Transaction[],
  marks: readonly string[],
  buckets: readonly BucketConfig[],
  from: Date,
  to: Date,
  now: Date,
  billPayees: ReadonlySet<string> = new Set(),
): MonthlyItem[] {
  const fixed = new Set(buckets.filter(isFixedBucket).map((b) => b.id));
  const out: MonthlyItem[] = [];
  for (const mark of marks) {
    if (!mark.startsWith('payee:')) continue;
    const key = mark.slice('payee:'.length);
    const mine = txs.filter((t) => t.direction === 'DEBIT' && !t.isInternal && counterpartyKey(t.counterparty) === key).sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    if (mine.length === 0) continue;
    const name = mine[mine.length - 1]!.counterparty!.trim();
    const inPeriod = mine.filter((t) => t.occurredAt >= from && t.occurredAt < to);
    if (inPeriod.length > 0) {
      out.push({ key, name, amount: inPeriod.reduce((s, t) => s + netAmount(t), 0), paid: true, day: inPeriod[inPeriod.length - 1]!.occurredAt.getDate() });
      continue;
    }
    const last = [...mine].reverse().find((t) => t.occurredAt < from && now.getTime() - t.occurredAt.getTime() <= LOOKBACK_DAYS * DAY);
    if (!last || billPayees.has(key) || (last.bucket && fixed.has(last.bucket))) continue;
    out.push({ key, name, amount: netAmount(last), paid: false, day: last.occurredAt.getDate() });
  }
  return out;
}

/** The plan card's one-line list: "Landlord paid · Ethio telecom still to pay · +1 more". */
export function monthlyLine(items: readonly MonthlyItem[], max = 3): string {
  if (items.length === 0) return '';
  const shown = [...items].sort((a, b) => Number(a.paid) - Number(b.paid) || b.amount - a.amount).slice(0, max);
  const parts = shown.map((i) => `${i.name} ${i.paid ? 'paid' : 'to pay'}`);
  return [...parts, ...(items.length > max ? [`+${items.length - max} more`] : [])].join(' · ');
}
