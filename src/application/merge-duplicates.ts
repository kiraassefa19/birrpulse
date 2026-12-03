import { sameAccountHint } from '@/domain/accounts';
import { Transaction } from '@/domain/transaction';

const MINUTE = 60 * 1000;

const sameName = (a?: string, b?: string): boolean => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
const key = (s?: string): string => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Is `b` the same payment as `a`, reported a second time? Banks often send a message and then a receipt, or repeat a
 * message. Two payments of the same amount are told apart by what a bank states about each: a reference number, or the
 * balance afterwards (which differs between two real payments). With neither, only messages seconds apart count.
 */
export function isDuplicate(a: Transaction, b: Transaction): boolean {
  if (a.provider !== b.provider || a.direction !== b.direction || a.amount !== b.amount) return false;
  const gap = Math.abs(a.occurredAt.getTime() - b.occurredAt.getTime());

  if (a.reference && b.reference) return a.reference === b.reference && gap <= 24 * 60 * MINUTE;

  if (a.balanceAfter !== undefined && b.balanceAfter !== undefined) {
    return a.balanceAfter === b.balanceAfter && sameAccountHint(a.accountHint, b.accountHint) && gap <= 5 * MINUTE;
  }

  return sameName(a.counterparty, b.counterparty) && gap <= MINUTE;
}

/** The two ways a payment can be counted: the amount alone, or with the bank's charges added (a total that is what left the account). */
const figures = (t: Transaction): number[] => [t.amount, t.amount + (t.fee ?? 0)];

/** Banks round, and split charges differently: 999.99 plus 4.32 of charges and a round 1,000.00 plus 4.31 are one payment. */
const amountsAgree = (a: Transaction, b: Transaction): boolean => figures(a).some((x) => figures(b).some((y) => Math.abs(x - y) <= 1));

/** Within a few minutes, a payment the bank reports and the same payment its app reports (the app's clock and detail differ). */
const ACROSS = 3 * MINUTE;

/**
 * Is `b` the same payment as `a`, reported once by a bank's text message and once by its app? They come from different
 * senders, so unlike a repeated message they may state the amount a little differently, leave out the balance, the account
 * or who it went to. It is the same payment only if nothing they both say disagrees: same bank and direction, amounts that
 * agree, close in time, and no conflicting reference, balance, account or name.
 */
export function isSamePaymentAcrossSenders(a: Transaction, b: Transaction): boolean {
  if (a.direction !== b.direction) return false;
  // The same bank can arrive under two provider names (the Super App added by hand next to the built-in bank). That only
  // counts as one payment when both messages state the same amount and balance (and the same account, where both name one), which two payments never do.
  const identical = a.amount === b.amount && a.balanceAfter !== undefined && a.balanceAfter === b.balanceAfter && (!a.accountHint || !b.accountHint || sameAccountHint(a.accountHint, b.accountHint));
  if (a.provider !== b.provider && !identical) return false;
  if (!a.via || !b.via || key(a.via) === key(b.via)) return false;
  if (Math.abs(a.occurredAt.getTime() - b.occurredAt.getTime()) > ACROSS || !amountsAgree(a, b)) return false;
  if (a.reference && b.reference && a.reference !== b.reference) return false;
  if (a.balanceAfter !== undefined && b.balanceAfter !== undefined && a.balanceAfter !== b.balanceAfter) return false;
  if (a.accountHint && b.accountHint && !sameAccountHint(a.accountHint, b.accountHint)) return false;
  if (a.counterparty?.trim() && b.counterparty?.trim() && !sameName(a.counterparty, b.counterparty)) return false;
  return true;
}

/** How complete a report is: one that states the balance and the charges describes the payment exactly. */
const detail = (t: Transaction): number => (t.balanceAfter !== undefined ? 2 : 0) + (t.fee !== undefined ? 1 : 0) + (t.accountHint ? 1 : 0) + (t.reference ? 1 : 0);

/**
 * Combines a bank message and an app message about one payment. The fuller report supplies the amount, the charges and
 * the time (they add up to what left the account); the other adds what it knows, such as who the money went to. The
 * earlier message keeps its id, so an alert already sent for it is not repeated.
 */
function absorbAcross(keep: Transaction, other: Transaction): Transaction {
  const fuller = detail(other) > detail(keep) ? other : keep;
  const rest = fuller === keep ? other : keep;
  return {
    ...fuller,
    id: keep.id,
    sourceSmsId: keep.sourceSmsId,
    via: keep.via,
    counterparty: fuller.counterparty ?? rest.counterparty,
    counterpartyAccount: fuller.counterpartyAccount ?? rest.counterpartyAccount,
    counterpartyBank: fuller.counterpartyBank ?? rest.counterpartyBank,
    reference: fuller.reference ?? rest.reference,
    balanceAfter: fuller.balanceAfter ?? rest.balanceAfter,
    accountHint: fuller.accountHint ?? rest.accountHint,
    fee: fuller.fee ?? rest.fee,
    duplicateCount: (keep.duplicateCount ?? 1) + (other.duplicateCount ?? 1),
    alsoIds: [...(keep.alsoIds ?? []), other.id, ...(other.alsoIds ?? [])],
  };
}

/** Fills what the kept transaction is missing from the duplicate, and notes the merge. */
function absorb(keep: Transaction, other: Transaction): Transaction {
  return {
    ...keep,
    counterparty: keep.counterparty ?? other.counterparty,
    counterpartyAccount: keep.counterpartyAccount ?? other.counterpartyAccount,
    counterpartyBank: keep.counterpartyBank ?? other.counterpartyBank,
    reference: keep.reference ?? other.reference,
    balanceAfter: keep.balanceAfter ?? other.balanceAfter,
    accountHint: keep.accountHint ?? other.accountHint,
    fee: keep.fee ?? other.fee,
    duplicateCount: (keep.duplicateCount ?? 1) + (other.duplicateCount ?? 1),
    alsoIds: [...(keep.alsoIds ?? []), other.id, ...(other.alsoIds ?? [])],
  };
}

/**
 * Combines messages that report the same payment into one transaction. The earliest message is kept (so its id stays
 * stable and an alert already sent for it is not repeated), enriched with whatever the others add.
 */
export function mergeDuplicates(txs: readonly Transaction[]): { txs: Transaction[]; merged: number } {
  const ordered = [...txs].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id));
  const kept: Transaction[] = [];
  // Which senders each kept payment has already heard from, so a bank's text and its app's report pair up one to one:
  // two real payments of the same amount, each reported twice, stay two payments.
  const heardFrom: Array<Set<string>> = [];
  let merged = 0;

  for (const t of ordered) {
    // Only recent kept transactions can be duplicates, so look back until the gap is too big.
    let target = -1;
    let across = false;
    for (let i = kept.length - 1; i >= 0; i--) {
      const k = kept[i]!;
      if (t.occurredAt.getTime() - k.occurredAt.getTime() > 24 * 60 * MINUTE) break;
      if (isDuplicate(k, t)) {
        target = i;
        break;
      }
      if (!heardFrom[i]!.has(key(t.via)) && isSamePaymentAcrossSenders(k, t)) {
        target = i;
        across = true;
        break;
      }
    }
    if (target >= 0) {
      kept[target] = across ? absorbAcross(kept[target]!, t) : absorb(kept[target]!, t);
      heardFrom[target]!.add(key(t.via));
      merged++;
    } else {
      kept.push(t);
      heardFrom.push(new Set([key(t.via)]));
    }
  }
  return { txs: kept, merged };
}
