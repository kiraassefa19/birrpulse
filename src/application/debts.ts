import { Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';

/**
 * Loans in both directions are moves of money, not income or spending:
 * - LOAN: you borrowed (money in) and pay it back (money out). Borrowing isn't income; paying back isn't spending,
 *   because what you bought with the money already counted.
 * - LENT: you lent (money out) and are paid back (money in). Lending isn't spending; getting it back isn't income.
 */
type Movable = Pick<Transaction, 'direction' | 'isInternal' | 'transferKind'>;
export const isBorrowed = (t: Movable): boolean => t.isInternal && t.transferKind === 'LOAN' && t.direction === 'CREDIT';
export const isDebtRepayment = (t: Movable): boolean => t.isInternal && t.transferKind === 'LOAN' && t.direction === 'DEBIT';
export const isLent = (t: Movable): boolean => t.isInternal && t.transferKind === 'LENT' && t.direction === 'DEBIT';
export const isLoanReturned = (t: Movable): boolean => t.isInternal && t.transferKind === 'LENT' && t.direction === 'CREDIT';

/** Lenders named in money you receive: a payer containing one of these is a loan being paid out to you. */
const LENDER_WORDS = ['loan', 'endekise', 'michu', 'credit facility'];

/**
 * Money from a lender (a loan app or "LOAN DISBURSEMENT") is borrowed, unless the user already decided what it is.
 * Runs after the user's own transfer choices, so "Not a transfer" on it always wins.
 */
export function detectBorrowing(txs: readonly Transaction[]): Transaction[] {
  return txs.map((t) => {
    if (t.direction !== 'CREDIT' || t.isInternal || t.internalLocked) return t;
    const name = t.counterparty?.toLowerCase() ?? '';
    return LENDER_WORDS.some((w) => name.includes(w)) ? { ...t, isInternal: true, transferKind: 'LOAN' as const } : t;
  });
}

export interface Debt {
  /** The other person or lender, as the bank printed them. */
  name: string;
  /** What changed hands at the start: borrowed by you (LOAN) or lent by you (LENT). */
  principal: Santim;
  /** What has been paid back so far. */
  repaid: Santim;
  /** What is still outstanding, never below zero. */
  outstanding: Santim;
  /** When the money last changed hands at the start, to order settled debts. */
  last: Date;
}

function summarize(txs: readonly Transaction[], isStart: (t: Movable) => boolean, isBack: (t: Movable) => boolean, fallbackName: string): Debt[] {
  const people = new Map<string, Debt>();
  for (const t of txs) {
    if (!isStart(t)) continue;
    const key = counterpartyKey(t.counterparty) ?? 'unknown';
    const d = people.get(key) ?? { name: t.counterparty?.trim() || fallbackName, principal: 0, repaid: 0, outstanding: 0, last: t.occurredAt };
    d.principal += t.amount;
    if (t.occurredAt > d.last) d.last = t.occurredAt;
    people.set(key, d);
  }
  for (const t of txs) {
    if (!isBack(t)) continue;
    const d = people.get(counterpartyKey(t.counterparty) ?? 'unknown');
    if (d) d.repaid += t.amount;
  }
  return [...people.values()]
    .map((d) => ({ ...d, outstanding: Math.max(0, d.principal - d.repaid) }))
    .sort((a, b) => b.outstanding - a.outstanding || b.last.getTime() - a.last.getTime());
}

/**
 * What you owe each lender: borrowed minus paid back (matched by name), biggest first, settled ones last. Repayments
 * to a lender you never borrowed from in these messages (a loan app that pays shops directly) are not listed.
 */
export const summarizeDebts = (txs: readonly Transaction[]): Debt[] => summarize(txs, isBorrowed, isDebtRepayment, 'Unknown lender');

/** What each person owes you: lent minus paid back to you (matched by name), biggest first, settled ones last. */
export const summarizeLent = (txs: readonly Transaction[]): Debt[] => summarize(txs, isLent, isLoanReturned, 'Unknown');

/** Everything still outstanding in a list. */
export const totalOutstanding = (debts: readonly Debt[]): Santim => debts.reduce((s, d) => s + d.outstanding, 0);
