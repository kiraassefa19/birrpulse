import { BucketId, SAVINGS_BUCKET_ID } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { idsOf, netAmount, Transaction } from '@/domain/transaction';
import type { BucketRules } from './categorization';

/**
 * One payment shared between buckets, like a supermarket trip with groceries and clothes. The parts are the payment's
 * net cost (what it really cost, fees included, minus anything paid back); if that changes later the parts scale with it.
 */
export interface SplitPart {
  bucket: BucketId;
  amount: Santim;
}

export const MIN_PARTS = 2;
export const MAX_PARTS = 6;

/** Where a payment's cost goes: its parts when it is split, else the whole of it in its bucket (or unsorted). */
export function bucketParts(t: Pick<Transaction, 'bucket' | 'splits' | 'direction' | 'amount' | 'fee' | 'repaid' | 'paybackApplied'>): Array<{ bucket: BucketId | undefined; amount: Santim }> {
  const net = netAmount(t);
  const parts = t.splits;
  if (t.direction !== 'DEBIT' || !parts || parts.length < MIN_PARTS || net <= 0) return [{ bucket: t.bucket, amount: net }];
  const total = parts.reduce((s, p) => s + p.amount, 0);
  if (total <= 0) return [{ bucket: t.bucket, amount: net }];
  // Scale to the current net cost, with the rounding left on the last part so the parts always add up exactly.
  let left = net;
  return parts.map((p, i) => {
    const amount = i === parts.length - 1 ? left : Math.round((p.amount * net) / total);
    left -= amount;
    return { bucket: p.bucket, amount };
  });
}

/** What is still to be given a bucket: positive when the parts fall short of the payment, negative when they go over. */
export const splitRemaining = (parts: readonly SplitPart[], net: Santim): Santim => net - parts.reduce((s, p) => s + p.amount, 0);

/**
 * Cleans a split a person built: drops empty parts, merges parts in the same bucket, and returns undefined unless at
 * least two buckets remain and the parts add up to the payment exactly.
 */
export function cleanSplit(parts: readonly SplitPart[], net: Santim): SplitPart[] | undefined {
  const merged = new Map<BucketId, Santim>();
  for (const p of parts) if (p.bucket && Number.isFinite(p.amount) && p.amount > 0) merged.set(p.bucket, (merged.get(p.bucket) ?? 0) + Math.round(p.amount));
  const out = [...merged.entries()].map(([bucket, amount]) => ({ bucket, amount })).slice(0, MAX_PARTS);
  return out.length >= MIN_PARTS && splitRemaining(out, net) === 0 ? out : undefined;
}

/** Splits a payment (or puts it back in one piece with null). The split is kept with the user's other sorting choices. */
export function setSplit(rules: BucketRules, tx: Pick<Transaction, 'id' | 'alsoIds'>, parts: readonly SplitPart[] | null): BucketRules {
  const splits = { ...(rules.splits ?? {}) };
  for (const id of idsOf(tx)) delete splits[id];
  if (parts && parts.length >= MIN_PARTS) splits[tx.id] = parts.map((p) => ({ ...p }));
  return { ...rules, splits };
}

export const splitOf = (rules: Pick<BucketRules, 'splits'>, tx: Pick<Transaction, 'id' | 'alsoIds'>): SplitPart[] | undefined => {
  for (const id of idsOf(tx)) if (rules.splits?.[id]) return rules.splits[id];
  return undefined;
};

/** Puts every saved split onto its payment. The payment's own bucket becomes the biggest part, so lists still show one. */
export function applySplits<T extends Transaction>(txs: readonly T[], rules: Pick<BucketRules, 'splits'>): T[] {
  if (!rules.splits || Object.keys(rules.splits).length === 0) return [...txs];
  return txs.map((t) => {
    const parts = t.direction === 'DEBIT' && !t.isInternal ? splitOf(rules, t) : undefined;
    if (!parts) return t;
    const biggest = parts.reduce((a, b) => (b.amount > a.amount ? b : a), parts[0]!);
    return { ...t, splits: parts, bucket: biggest.bucket };
  });
}

/** True when any part of the payment is in this bucket. */
export const inBucket = (t: Pick<Transaction, 'bucket' | 'splits'>, bucket: BucketId): boolean => (t.splits && t.splits.length >= MIN_PARTS ? t.splits.some((p) => p.bucket === bucket) : t.bucket === bucket);

/** Keeps only well-formed splits, so a damaged file can never break reading the rules. */
export function sanitizeSplits(raw: unknown): Record<string, SplitPart[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, SplitPart[]> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>).slice(-3000)) {
    if (!Array.isArray(value) || id.length === 0 || id.length > 80) continue;
    const parts = (value as Partial<SplitPart>[]).filter((p): p is SplitPart => !!p && typeof p.bucket === 'string' && p.bucket.length > 0 && p.bucket.length <= 60 && Number.isFinite(p.amount) && p.amount! > 0).map((p) => ({ bucket: p.bucket, amount: Math.round(p.amount) })).slice(0, MAX_PARTS);
    if (parts.length >= MIN_PARTS) out[id] = parts;
  }
  return out;
}

/**
 * What a payment cost as spending: nothing for an equb contribution (that is saving), and for a payment shared between
 * buckets only the parts that are not in Savings. Moves between the user's own accounts and money coming in are zero.
 * Every total that says "spent" is built from this, so money put aside never counts as money spent.
 */
export function spendingOf(t: Pick<Transaction, 'bucket' | 'splits' | 'direction' | 'amount' | 'fee' | 'repaid' | 'paybackApplied' | 'isInternal' | 'equb'>): Santim {
  if (t.direction !== 'DEBIT' || t.isInternal || t.equb) return 0;
  return bucketParts(t).filter((p) => p.bucket !== SAVINGS_BUCKET_ID).reduce((s, p) => s + p.amount, 0);
}

/** What a payment put aside: all of an equb contribution, or the parts of a payment filed under Savings. */
export function savingOf(t: Pick<Transaction, 'bucket' | 'splits' | 'direction' | 'amount' | 'fee' | 'repaid' | 'paybackApplied' | 'isInternal' | 'equb'>): Santim {
  if (t.direction !== 'DEBIT' || t.isInternal) return 0;
  if (t.equb) return netAmount(t);
  return bucketParts(t).filter((p) => p.bucket === SAVINGS_BUCKET_ID).reduce((s, p) => s + p.amount, 0);
}
