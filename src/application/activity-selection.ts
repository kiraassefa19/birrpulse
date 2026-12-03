import { Transaction } from '@/domain/transaction';

/** Only spending can sit in a spending bucket: not money in, and not a move between the person's own accounts. */
export const canHoldBucket = (t: Pick<Transaction, 'direction' | 'isInternal'>): boolean => !t.isInternal && t.direction === 'DEBIT';

/** Splits a selection into the payments a bucket can take and how many have to be left out. */
export function splitForBucket<T extends Pick<Transaction, 'direction' | 'isInternal'>>(txs: readonly T[]): { eligible: T[]; skipped: number } {
  const eligible = txs.filter(canHoldBucket);
  return { eligible, skipped: txs.length - eligible.length };
}

/** A new set with the id added or removed, so a row's selected state can be compared by identity. */
export function toggleId(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** The selected payments that still exist, in the order of `txs`. Ids of payments that vanished (a re-sync) are dropped. */
export const selectedOf = <T extends Pick<Transaction, 'id'>>(txs: readonly T[], selected: ReadonlySet<string>): T[] => txs.filter((t) => selected.has(t.id));

/** "1 payment" / "5 payments". */
export const paymentCount = (n: number): string => `${n} payment${n === 1 ? '' : 's'}`;

/** What to say once a bulk choice was applied, including how many payments could not take it. */
export function assignedMessage(done: number, skipped: number, bucketLabel: string | null): string {
  const what = bucketLabel === null ? `${paymentCount(done)} back to automatic` : `${paymentCount(done)} in ${bucketLabel}`;
  return skipped > 0 ? `${what}, ${skipped} skipped` : what;
}
