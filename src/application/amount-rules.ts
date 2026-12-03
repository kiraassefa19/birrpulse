import { BucketConfig, BucketId } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';

/**
 * "A payment of 5,000 ETB or more goes in Family". For the transfers to people that no keyword can place, the size of
 * the payment is often the only clue. A rule only decides when nothing better does: the user's own choice, their
 * keywords and the known merchants all come first.
 */
export interface AmountRule {
  id: string;
  /** The smallest payment the rule applies to, in santim. */
  min: Santim;
  /** The largest, or undefined for no upper limit. */
  max?: Santim;
  bucket: BucketId;
}

export const MAX_AMOUNT_RULES = 10;

type Sized = Pick<Transaction, 'direction' | 'isInternal' | 'amount' | 'fee' | 'repaid'>;

/** The bucket a rule gives a payment, if any applies. The biggest minimum wins, so "over 20,000" beats "over 5,000". */
export function ruleFor(tx: Partial<Sized> & Pick<Sized, 'direction' | 'amount'>, rules: readonly AmountRule[], buckets: readonly BucketConfig[]): BucketId | undefined {
  if (tx.direction !== 'DEBIT' || tx.isInternal || rules.length === 0) return undefined;
  const cost = netAmount({ direction: 'DEBIT', amount: tx.amount, fee: tx.fee, repaid: tx.repaid, paybackApplied: undefined });
  return [...rules]
    .sort((a, b) => b.min - a.min)
    .find((r) => cost >= r.min && (r.max === undefined || cost <= r.max) && buckets.some((b) => b.id === r.bucket))?.bucket;
}

export function sanitizeAmountRules(raw: unknown): AmountRule[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AmountRule[] = [];
  for (const r of raw as Partial<AmountRule>[]) {
    const min = Math.round(Number(r?.min));
    const max = r?.max === undefined ? undefined : Math.round(Number(r.max));
    if (!r || typeof r.id !== 'string' || seen.has(r.id) || typeof r.bucket !== 'string' || !r.bucket || !(min >= 0) || (max !== undefined && !(max >= min))) continue;
    seen.add(r.id);
    out.push({ id: r.id, min, ...(max !== undefined ? { max } : {}), bucket: r.bucket });
  }
  return out.slice(0, MAX_AMOUNT_RULES);
}

/** "5,000 ETB or more", "1,000 to 5,000 ETB", for a list. */
export function describeRule(rule: AmountRule, money: (s: Santim) => string): string {
  return rule.max === undefined ? `${money(rule.min)} or more` : `${money(rule.min)} to ${money(rule.max)}`;
}
