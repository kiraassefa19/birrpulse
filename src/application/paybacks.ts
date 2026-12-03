import { Santim } from '@/domain/money';
import { idsOf, Transaction } from '@/domain/transaction';

/** Which expense each incoming payment pays back. Keyed by the credit's id. */
export interface PaybackRules {
  byCredit: Record<string, string>;
}

export const EMPTY_PAYBACK_RULES: PaybackRules = { byCredit: {} };

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How far from an expense a payback may be. Friends usually pay back after, within a month, but sometimes send the
 * money first ("here is my share, you pay the bill"). `LATE` is how long after the expense, `EARLY` how long before.
 */
export interface PaybackReach {
  earlyDays: number;
  lateDays: number;
}
export const NEAR_REACH: PaybackReach = { earlyDays: 14, lateDays: 30 };
export const WIDE_REACH: PaybackReach = { earlyDays: 60, lateDays: 90 };

/** `changes[creditId] = null` removes a link. Returns new rules. */
export function updatePaybackLinks(rules: PaybackRules, changes: Record<string, string | null>): PaybackRules {
  const byCredit = { ...rules.byCredit };
  for (const [credit, debit] of Object.entries(changes)) {
    if (debit) byCredit[credit] = debit;
    else delete byCredit[credit];
  }
  return { byCredit };
}

/**
 * Applies the user's links: each payback reduces its expense (never below zero); whatever a
 * payback exceeds the remaining cost by stays ordinary income. Links to missing, internal or
 * wrong-direction transactions are ignored. Returns new objects in the original order.
 */
export function applyPaybacks(txs: readonly Transaction[], rules: PaybackRules): Transaction[] {
  const result = txs.map((t) => ({ ...t }));
  // A choice made on any of the merged duplicate messages counts, so index every id a transaction answers to.
  const byId = new Map(result.flatMap((t) => idsOf(t).map((id) => [id, t] as const)));
  const linkOf = (t: Transaction): string | undefined => idsOf(t).map((id) => rules.byCredit[id]).find(Boolean);
  const credits = result.filter((t) => t.direction === 'CREDIT' && !t.isInternal && linkOf(t)).sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  for (const credit of credits) {
    const debit = byId.get(linkOf(credit)!);
    if (!debit || debit.direction !== 'DEBIT' || debit.isInternal) continue;
    const applied: Santim = Math.min(credit.amount, debit.amount - (debit.repaid ?? 0));
    debit.repaid = (debit.repaid ?? 0) + applied;
    credit.paybackFor = debit.id;
    credit.paybackApplied = applied;
  }
  return result;
}

const gap = (a: Transaction, b: Transaction) => Math.abs(a.occurredAt.getTime() - b.occurredAt.getTime());

/** Whole days from the expense to the payback; negative when the payback came first. */
export const paybackOffsetDays = (expense: Transaction, payback: Transaction): number =>
  Math.round((payback.occurredAt.getTime() - expense.occurredAt.getTime()) / DAY_MS);

/**
 * Expenses a payback could be for, closest in time first: ones before it (the usual case) and ones after it
 * (it was paid in advance), within `reach`.
 */
export function expenseCandidates(credit: Transaction, txs: readonly Transaction[], reach: PaybackReach = NEAR_REACH): Transaction[] {
  const at = credit.occurredAt.getTime();
  return txs
    .filter((t) => {
      if (t.direction !== 'DEBIT' || t.isInternal || t.amount < credit.amount) return false;
      const days = (at - t.occurredAt.getTime()) / DAY_MS; // positive: expense came first
      return days <= reach.lateDays && days >= -reach.earlyDays;
    })
    .sort((a, b) => gap(a, credit) - gap(b, credit));
}

/**
 * Incoming payments that could repay an expense, closest in time first: those after it and those sent before it,
 * within `reach`, that aren't already linked to a different expense.
 */
export function incomeCandidates(debit: Transaction, txs: readonly Transaction[], reach: PaybackReach = NEAR_REACH): Transaction[] {
  const at = debit.occurredAt.getTime();
  return txs
    .filter((t) => {
      if (t.direction !== 'CREDIT' || t.isInternal || (t.paybackFor && t.paybackFor !== debit.id)) return false;
      const days = (t.occurredAt.getTime() - at) / DAY_MS; // positive: payback came after
      return days <= reach.lateDays && days >= -reach.earlyDays;
    })
    .sort((a, b) => gap(a, debit) - gap(b, debit));
}
