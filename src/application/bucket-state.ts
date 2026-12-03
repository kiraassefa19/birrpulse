import { SAVINGS_BUCKET_ID } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { BucketStatus } from './analytics/analytics-service';

export type BucketState = 'ON_TRACK' | 'FAST' | 'CLOSE' | 'OVER' | 'SAVING' | 'UNPAID' | 'PART_PAID' | 'PAID';

type Shape = Pick<BucketStatus, 'id' | 'spent' | 'saved' | 'allocated' | 'overspent'> & Partial<Pick<BucketStatus, 'fixed'>>;

/**
 * Where a bucket stands: over its limit, close to it (80% used), spending faster than the period is passing, or on
 * track. `elapsed` is how much of the budget period has gone (0 to 1); with it, a bucket that has used far more than
 * its share of time is flagged early. Savings just shows progress, and a monthly fixed bucket (rent) is simply not
 * paid yet, part paid, or paid.
 */
export function bucketState(bucket: Shape, elapsed?: number): BucketState {
  if (bucket.id === SAVINGS_BUCKET_ID) return 'SAVING';
  if (bucket.overspent) return 'OVER';
  const ratio = bucket.allocated > 0 ? (bucket.spent + bucket.saved) / bucket.allocated : 0;
  // Rent and utilities are paid in one go: using most of the limit is the plan working, not a warning.
  if (bucket.fixed) return ratio === 0 ? 'UNPAID' : ratio >= 0.9 ? 'PAID' : 'PART_PAID';
  if (ratio >= 0.8) return 'CLOSE';
  // Too early in the period to judge, or too little spent to matter, so nobody is nagged on day 2.
  if (elapsed !== undefined && elapsed >= 0.15 && ratio >= 0.3 && ratio > elapsed * 1.25) return 'FAST';
  return 'ON_TRACK';
}

/**
 * Splits buckets for Home: those with something in them stay in the user's order, the untouched ones fold away so a
 * long list of categories doesn't push everything else down. With few buckets nothing is folded.
 */
export function splitQuietBuckets<T extends Pick<BucketStatus, 'spent' | 'saved'>>(buckets: readonly T[], keepAll = 4): { active: T[]; quiet: T[] } {
  if (buckets.length <= keepAll) return { active: [...buckets], quiet: [] };
  const busy = (b: T) => b.spent > 0 || b.saved > 0;
  return { active: buckets.filter(busy), quiet: buckets.filter((b) => !busy(b)) };
}

/** The `count` buckets nearest their limit, kept in the user's order, for places with room for only a few. */
export function busiestBuckets<T extends Pick<BucketStatus, 'spent' | 'saved' | 'allocated'>>(buckets: readonly T[], count: number): T[] {
  const used = (b: T) => (b.allocated > 0 ? (b.spent + b.saved) / b.allocated : 0);
  const keep = new Set([...buckets].sort((a, b) => used(b) - used(a)).slice(0, count));
  return buckets.filter((b) => keep.has(b));
}

/** How much a bucket can take each remaining day without going over, or null when it is over, a savings bucket, or the period is done. */
export function dailyRoom(bucket: Pick<BucketStatus, 'id' | 'remaining' | 'overspent'> & Partial<Pick<BucketStatus, 'fixed'>>, daysLeft: number): Santim | null {
  // A monthly bucket is paid in one go, so "X a day" would mean nothing.
  if (bucket.id === SAVINGS_BUCKET_ID || bucket.fixed || bucket.overspent || bucket.remaining <= 0 || daysLeft <= 0) return null;
  return Math.round(bucket.remaining / daysLeft);
}
