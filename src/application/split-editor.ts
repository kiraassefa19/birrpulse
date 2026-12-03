import { BucketId } from '@/domain/budget';
import { parseBirrInput, Santim } from '@/domain/money';
import { cleanSplit, MAX_PARTS, SplitPart, splitRemaining } from './splits';

/** One row of the split editor while it is being filled in: the amount stays text, exactly as typed. */
export interface DraftPart {
  key: number;
  bucket?: BucketId;
  text: string;
}

/** Santim as the text of an amount box: "12" or "12.50". */
export const amountText = (amount: Santim): string => (amount % 100 === 0 ? String(amount / 100) : (amount / 100).toFixed(2));

/** Two parts to start from: the first in the payment's bucket with half the cost, the second in another bucket with the rest. */
export function startDraft(net: Santim, buckets: readonly BucketId[], current?: BucketId, existing?: readonly SplitPart[]): DraftPart[] {
  if (existing && existing.length >= 2) return existing.map((p, key) => ({ key, bucket: p.bucket, text: amountText(p.amount) }));
  const first = current ?? buckets[0];
  const second = buckets.find((b) => b !== first);
  const half = Math.floor(net / 2);
  return [{ key: 0, bucket: first, text: amountText(net - half) }, { key: 1, bucket: second, text: amountText(half) }];
}

/** The parts typed so far; a box that is empty or not a valid amount counts as zero. */
export const draftParts = (drafts: readonly DraftPart[]): SplitPart[] =>
  drafts.flatMap((d) => (d.bucket ? [{ bucket: d.bucket, amount: parseBirrInput(d.text) ?? 0 }] : []));

export const draftRemaining = (drafts: readonly DraftPart[], net: Santim): Santim => splitRemaining(draftParts(drafts), net);

/** The split to save, or undefined while it is not valid (a bucket missing, amounts not adding up, fewer than two buckets). */
export const draftResult = (drafts: readonly DraftPart[], net: Santim): SplitPart[] | undefined => {
  if (drafts.some((d) => !d.bucket || parseBirrInput(d.text) === null)) return undefined;
  return cleanSplit(draftParts(drafts), net);
};

/** Gives whatever is still unassigned to one part (taking from it when the parts go over, never below zero). */
export function giveRest(drafts: readonly DraftPart[], key: number, net: Santim): DraftPart[] {
  const rest = draftRemaining(drafts, net);
  return drafts.map((d) => (d.key === key ? { ...d, text: amountText(Math.max(0, (parseBirrInput(d.text) ?? 0) + rest)) } : d));
}

export const canAddPart = (drafts: readonly DraftPart[]): boolean => drafts.length < MAX_PARTS;

/** A new empty part with its own key and the first bucket not used yet (if any). */
export function addPart(drafts: readonly DraftPart[], buckets: readonly BucketId[], net: Santim): DraftPart[] {
  if (!canAddPart(drafts)) return [...drafts];
  const key = drafts.reduce((m, d) => Math.max(m, d.key), -1) + 1;
  const free = buckets.find((b) => !drafts.some((d) => d.bucket === b));
  const rest = draftRemaining(drafts, net);
  return [...drafts, { key, bucket: free, text: rest > 0 ? amountText(rest) : '' }];
}

/** "Groceries + Shopping" for two, "3 buckets" for more: the compact tag a split payment shows in lists. */
export function splitTag(parts: readonly { bucket?: BucketId }[], labelOf: (id?: BucketId) => string | undefined): string {
  const names = parts.map((p) => labelOf(p.bucket) ?? 'Other');
  return names.length <= 2 ? names.join(' + ') : `${names.length} buckets`;
}

/** What a screen reader hears for the "Left to give" line. */
export const splitText = (left: Santim, hidden: boolean): string => (hidden ? (left === 0 ? 'Left to give: amount hidden. All given' : 'Left to give: amount hidden. Not all given yet') : left === 0 ? 'Left to give: nothing. All given' : left > 0 ? `Left to give: ${(left / 100).toFixed(2)} birr` : `Over by ${(Math.abs(left) / 100).toFixed(2)} birr`);
