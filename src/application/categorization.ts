import type { IncomeRules } from './income';
import { AIRTIME_BUCKET_IDS, BucketConfig, BucketId, DEFAULT_BUCKETS, OTHER_BUCKET_ID } from '@/domain/budget';
import { KNOWN_MERCHANTS, KnownMerchant } from '@/domain/merchants';
import { AmountRule, ruleFor } from './amount-rules';
import { idsOf, Transaction } from '@/domain/transaction';

type Categorizable = Pick<Transaction, 'id' | 'direction' | 'kind' | 'counterparty' | 'isInternal' | 'alsoIds'> & Partial<Pick<Transaction, 'amount' | 'fee' | 'repaid'>>;

/** Keywords this long may also match inside a word ("shoasupermarket"); shorter ones must start a word. */
const INSIDE_WORD_MIN = 6;

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

/**
 * How well one keyword fits a lower-case name, or 0 for no match. Starting a word beats sitting inside one, and a
 * longer keyword beats a shorter one, so "barber" wins over "bar" and "Mubarek" matches neither.
 */
export function keywordScore(name: string, keyword: string): number {
  if (!keyword) return 0;
  let best = 0;
  for (let at = name.indexOf(keyword); at >= 0; at = name.indexOf(keyword, at + 1)) {
    if (!isWordChar(name[at - 1])) return 1000 + keyword.length;
    if (keyword.length >= INSIDE_WORD_MIN) best = keyword.length;
  }
  return best;
}

/** The bucket whose keywords best fit a payee name. Ties go to the bucket listed first. */
export function bucketForName(name: string | undefined, buckets: readonly BucketConfig[] = DEFAULT_BUCKETS): BucketId | undefined {
  const lower = name?.toLowerCase().trim() ?? '';
  if (!lower) return undefined;
  let best: { id: BucketId; score: number } | undefined;
  for (const b of buckets) {
    const score = Math.max(0, ...b.keywords.map((k) => keywordScore(lower, k)));
    if (score > 0 && (!best || score > best.score)) best = { id: b.id, score };
  }
  return best?.id;
}

/** The known merchant a payee name belongs to, if any (see domain/merchants.ts). */
export function knownMerchant(name: string | undefined): KnownMerchant | undefined {
  const lower = name?.toLowerCase().trim() ?? '';
  if (!lower) return undefined;
  // Names may carry a trailing space ("noc ") to mean a whole word; a payee name never ends in one, so pad it.
  return KNOWN_MERCHANTS.find((m) => m.names.some((n) => keywordScore(`${lower} `, n) >= 1000));
}

/** The first of a known merchant's buckets that the user has. */
export function merchantBucket(name: string | undefined, buckets: readonly BucketConfig[]): BucketId | undefined {
  return knownMerchant(name)?.buckets.find((id) => buckets.some((b) => b.id === id));
}

/**
 * Bucket suggestion for debits. The user's keywords come first, since they can see and change them; well-known
 * merchants fill the gaps. Returns undefined when unsure.
 */
export function suggestBucket(
  tx: Omit<Categorizable, 'id'>,
  buckets: readonly BucketConfig[] = DEFAULT_BUCKETS,
): BucketId | undefined {
  if (tx.direction !== 'DEBIT' || tx.isInternal) return undefined;
  if (tx.kind === 'AIRTIME') return AIRTIME_BUCKET_IDS.find((id) => buckets.some((b) => b.id === id)) ?? bucketForName('airtime', buckets);
  // A bank's own charge (SMS fee, account maintenance) has no payee to go by; it belongs with the odds and ends.
  if (tx.kind === 'FEE') return buckets.find((b) => b.id === OTHER_BUCKET_ID)?.id;
  return bucketForName(tx.counterparty, buckets) ?? merchantBucket(tx.counterparty, buckets);
}

/** User choices. A per-transaction choice always beats a per-counterparty one, which beats the keyword guess. */
export interface BucketRules {
  byTx: Record<string, BucketId>;
  byCounterparty: Record<string, BucketId>;
  /** Income-type choices for money coming in, saved alongside so one store keeps every sorting choice. */
  income?: IncomeRules;
  /** Notes and tags the user wrote on payments, by payment id (see annotations.ts). */
  notes?: Record<string, { note?: string; tags?: string[]; photo?: string }>;
  /** Payments shared between buckets, by payment id (see splits.ts). */
  splits?: Record<string, Array<{ bucket: string; amount: number }>>;
}

export const EMPTY_RULES: BucketRules = { byTx: {}, byCounterparty: {} };

export const counterpartyKey = (name: string | undefined): string | undefined => {
  const key = name?.trim().toLowerCase();
  return key ? key : undefined;
};

/** A manual choice meaning "no bucket": different from clearing the choice, which lets the app suggest one again. */
export const NO_BUCKET = '__none__';

/** True when the user chose, for this payment or its payee, to keep it out of every bucket. */
export function isNoBucket(tx: Pick<Transaction, 'id' | 'alsoIds' | 'counterparty'>, rules: BucketRules): boolean {
  const own = idsOf(tx).map((id) => rules.byTx[id]).find(Boolean);
  if (own) return own === NO_BUCKET;
  const key = counterpartyKey(tx.counterparty);
  return !!key && rules.byCounterparty[key] === NO_BUCKET;
}

/** A manual choice pointing at a bucket the user has since deleted is ignored. */
export function resolveBucket(
  tx: Categorizable,
  rules: BucketRules,
  buckets: readonly BucketConfig[] = DEFAULT_BUCKETS,
  amountRules: readonly AmountRule[] = [],
): BucketId | undefined {
  if (tx.direction !== 'DEBIT' || tx.isInternal) return undefined;
  const exists = (id: BucketId | undefined): id is BucketId => !!id && buckets.some((b) => b.id === id);
  const key = counterpartyKey(tx.counterparty);
  if (isNoBucket(tx, rules)) return undefined;
  const manualTx = idsOf(tx).map((id) => rules.byTx[id]).find(Boolean);
  if (exists(manualTx)) return manualTx;
  const manualGroup = key ? rules.byCounterparty[key] : undefined;
  if (exists(manualGroup)) return manualGroup;
  // Nothing named it: the size of the payment may still say where it belongs.
  return suggestBucket(tx, buckets) ?? (tx.amount !== undefined ? ruleFor({ direction: tx.direction, isInternal: tx.isInternal, amount: tx.amount, fee: tx.fee, repaid: tx.repaid }, amountRules, buckets) : undefined);
}

/**
 * Records a manual choice. `bucket = null` clears the manual choice so the app's own suggestion applies again.
 * With `applyToCounterparty`, every payment to the same name follows the choice, now and in future.
 */
export function assignBucket(
  rules: BucketRules,
  tx: Pick<Transaction, 'id' | 'counterparty' | 'alsoIds'>,
  bucket: BucketId | null,
  applyToCounterparty: boolean,
): BucketRules {
  const byTx = { ...rules.byTx };
  const byCounterparty = { ...rules.byCounterparty };
  const key = counterpartyKey(tx.counterparty);
  // A payment heard twice has two message ids; a choice left on the other one would keep overriding this one.
  for (const id of idsOf(tx)) delete byTx[id];
  // Choosing one bucket for a payment puts a split payment back in one piece.
  const mine = new Set(idsOf(tx));
  const splits = rules.splits && [...mine].some((id) => rules.splits![id]) ? Object.fromEntries(Object.entries(rules.splits).filter(([id]) => !mine.has(id))) : rules.splits;

  if (applyToCounterparty && key) {
    if (bucket) byCounterparty[key] = bucket;
    else delete byCounterparty[key];
  } else if (bucket) {
    byTx[tx.id] = bucket;
  }
  return { ...rules, byTx, byCounterparty, ...(splits ? { splits } : {}) };
}
