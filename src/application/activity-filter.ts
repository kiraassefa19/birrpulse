import { inBucket } from './splits';
import { isUnsorted, netAmount, Transaction } from '@/domain/transaction';
import { savingOf, spendingOf } from './splits';

import { fmtDate } from '@/application/dates';
export type Filter = 'ALL' | 'INCOME' | 'SPENT' | 'SAVED' | 'INTERNAL' | 'UNSORTED' | 'SPLITS' | 'SALARY' | 'EQUB' | `BUCKET:${string}` | `TAG:${string}`;

/** The filter that shows one bucket's payments, opened by tapping the bucket on Home. */
export const bucketFilter = (bucketId: string): Filter => `BUCKET:${bucketId}`;
export const filterBucketId = (f: Filter): string | undefined => (f.startsWith('BUCKET:') ? f.slice('BUCKET:'.length) : undefined);


/** The filter that shows the payments carrying one tag (tags are stored lower case, see normalizeTag). */
export const tagFilter = (tag: string): Filter => `TAG:${tag}`;
export const filterTag = (f: Filter): string | undefined => (f.startsWith('TAG:') ? f.slice('TAG:'.length) : undefined);

export const FILTERS: ReadonlyArray<{ key: Filter; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'INCOME', label: 'Income' },
  { key: 'SPENT', label: 'Spent' },
  { key: 'SAVED', label: 'Saved' },
  { key: 'SALARY', label: 'Salary' },
  { key: 'UNSORTED', label: 'Unsorted' },
  { key: 'INTERNAL', label: 'Transfers' },
  { key: 'SPLITS', label: 'Splits' },
];

/** Shown only once there is something in it, so people without an equb never see the chip. */
export const EQUB_FILTER: { key: Filter; label: string } = { key: 'EQUB', label: 'Equb' };

export const matchesFilter = (t: Transaction, f: Filter): boolean => {
  const tag = filterTag(f);
  if (tag) return !!t.tags?.includes(tag);
  const bucket = filterBucketId(f);
  if (bucket) return !t.isInternal && t.direction === 'DEBIT' && inBucket(t, bucket);
  switch (f) {
    case 'INCOME': return !t.isInternal && t.direction === 'CREDIT' && netAmount(t) > 0;
    case 'SALARY': return !!t.isSalary;
    case 'SPLITS': return !!t.paybackFor || (t.repaid ?? 0) > 0;
    case 'SPENT': return spendingOf(t) > 0;
    case 'SAVED': return savingOf(t) > 0;
    case 'UNSORTED': return isUnsorted(t);
    case 'INTERNAL': return t.isInternal;
    case 'EQUB': return !t.isInternal && (!!t.equb || !!t.equbPayout);
    default: return true;
  }
};

/** "Today", "Yesterday", or a short date (with the year when it isn't this year). */
export function dayLabel(d: Date, now: Date = new Date()): string {
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}
