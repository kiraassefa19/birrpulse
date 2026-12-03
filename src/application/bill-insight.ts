import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { Bill } from './bills';
import { counterpartyKey } from './categorization';
import type { Suggestion } from './suggestions';

/**
 * Bills that change from month to month (electricity, water, a phone bill): what they usually come to, what the last
 * one was, and whether it was unusually high. Needs the payee's name, since that is how the payments are found.
 */
export interface BillInsight {
  billId: string;
  /** The middle of the last few payments. */
  typical: Santim;
  last: Santim;
  lowest: Santim;
  highest: Santim;
  count: number;
  /** The last payment was well above the usual, which is worth a look. */
  unusuallyHigh: boolean;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
};

const RECENT = 6;
const MONTHS_BACK = 8;

export function billInsight(bill: Bill, txs: readonly Transaction[], now: Date = new Date()): BillInsight | undefined {
  const payee = counterpartyKey(bill.payee);
  if (!payee) return undefined;
  const since = new Date(now.getFullYear(), now.getMonth() - MONTHS_BACK, 1);
  const paid = txs
    .filter((t) => t.direction === 'DEBIT' && !t.isInternal && t.occurredAt >= since && counterpartyKey(t.counterparty) === payee)
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())
    .slice(-RECENT)
    .map((t) => netAmount(t));
  if (paid.length < 2) return undefined;
  const last = paid[paid.length - 1]!;
  const before = paid.slice(0, -1);
  const typical = median(before);
  return { billId: bill.id, typical: median(paid), last, lowest: Math.min(...paid), highest: Math.max(...paid), count: paid.length, unusuallyHigh: before.length >= 2 && last > typical * 1.3 };
}

/** "Electricity usually comes to about 1,100, not 1,000. Update the amount?": offered once three payments agree. */
export function suggestBillAmounts(bills: readonly Bill[], txs: readonly Transaction[], dismissed: readonly string[], now: Date = new Date()): Suggestion[] {
  const out: Suggestion[] = [];
  for (const bill of bills) {
    const insight = billInsight(bill, txs, now);
    if (!insight || insight.count < 3) continue;
    const to = Math.round(insight.typical / 1000) * 1000;
    const id = `bill-amount:${bill.id}:${to}`;
    if (to <= 0 || Math.abs(to - bill.amount) <= bill.amount * 0.1 || dismissed.includes(id)) continue;
    out.push({ kind: 'billAmount', id, billId: bill.id, name: bill.name, from: bill.amount, to });
  }
  return out;
}

/** The bills with one amount changed; a bill that moves like this is marked as varying. */
export const updateBillAmount = (bills: readonly Bill[], billId: string, amount: Santim): Bill[] => bills.map((b) => (b.id === billId ? { ...b, amount, approx: true } : b));
