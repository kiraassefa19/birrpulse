import { accountDigits } from '@/domain/accounts';
import { Transaction } from '@/domain/transaction';

export interface BalanceCheck {
  /** Transactions that could be compared with the balance before them. */
  checked: number;
  /** Where the balance moved by exactly the amount, in the stated direction. */
  matched: number;
  /** Transactions whose direction was flipped because the balance moved the other way. */
  corrected: number;
  /** Transactions where a charge nobody printed was worked out from the balance. */
  feesInferred: number;
  /** Transactions whose amount was absurd next to what the balance did, so the balance's figure was used. */
  amountsFixed: number;
}

/** A payment this big, in santim (1,000,000 ETB), is the least that is ever doubted against the balance. */
const DOUBTED_FROM = 100_000_000;
/** Doubted only when it is this many times bigger than anything the balance did: a misread, never a real payment. */
const ABSURD_RATIO = 1000;

const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Every bank message states the balance afterwards, so each transaction can be checked against the one before it on the
 * same account: the balance should move by exactly the amount. That check fixes mistakes the wording-based readers can
 * make. A credit that actually lowered the balance by its amount was a debit (and the other way round), and a debit
 * that lowered it by slightly more than its amount shows a charge the message did not print. If the amount itself is
 * absurd next to what the balance did (billions against a balance that moved by 200 birr), the balance is believed.
 */
export function reconcileBalances(txs: readonly Transaction[]): { txs: Transaction[]; check: BalanceCheck } {
  const result = txs.map((t) => ({ ...t }));
  const groups = new Map<string, Transaction[]>();
  for (const t of result) {
    if (t.balanceAfter === undefined) continue;
    const key = `${t.provider}|${accountDigits(t.accountHint)}|${/[a-z]/i.test(t.accountHint ?? '') && !/[*x]/i.test(t.accountHint ?? '') ? t.accountHint : ''}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }

  const check: BalanceCheck = { checked: 0, matched: 0, corrected: 0, feesInferred: 0, amountsFixed: 0 };
  for (const list of groups.values()) {
    list.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id));
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1]!;
      const t = list[i]!;
      if (t.occurredAt.getTime() - prev.occurredAt.getTime() > WEEK) continue; // too far apart to trust the chain
      const delta = t.balanceAfter! - prev.balanceAfter!;
      const fee = t.fee ?? 0;
      check.checked++;

      // A reference number taken for the amount is billions against a balance that moved by hundreds. Missing messages can
      // make the balance move differently from the amount, but never this much, so only this extreme case is repaired.
      const moved = Math.max(Math.abs(delta), Math.max(prev.balanceAfter!, 0), 100_000);
      if (t.amount >= DOUBTED_FROM && t.amount > ABSURD_RATIO * moved) {
        const real = t.direction === 'CREDIT' ? delta : -delta - fee;
        if (real > 0) {
          t.amount = real;
          t.checked = 'amount';
          check.amountsFixed++;
          check.matched++;
          continue;
        }
      }

      const expected = t.direction === 'CREDIT' ? t.amount : -(t.amount + fee);
      if (delta === expected) {
        check.matched++;
        continue;
      }
      if (t.direction === 'CREDIT' && delta === -t.amount) {
        t.direction = 'DEBIT';
        t.checked = 'direction';
        check.corrected++;
      } else if (t.direction === 'DEBIT' && delta === t.amount) {
        t.direction = 'CREDIT';
        t.fee = undefined;
        t.checked = 'direction';
        check.corrected++;
      } else if (t.direction === 'DEBIT' && t.fee === undefined && delta < 0) {
        const extra = -delta - t.amount;
        // A charge is a small extra on top of the amount; anything bigger is a missing message, not a fee.
        if (extra > 0 && extra <= Math.max(1000, Math.round(t.amount * 0.05))) {
          t.fee = extra;
          t.checked = 'fee';
          check.feesInferred++;
        }
      }
    }
  }
  return { txs: result, check };
}
