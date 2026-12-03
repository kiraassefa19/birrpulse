import { BucketConfig, BucketId, BucketMove, SAVINGS_BUCKET_ID } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { BucketStatus, dayKey } from './analytics/analytics-service';

/**
 * Covering an overspent bucket the way people do with cash envelopes: take the money from a bucket that still has
 * room this period. Moves only change this period's limits, so next period starts from the plan again.
 */
export interface CoverOption {
  from: BucketId;
  label: string;
  /** What the bucket can spare: its room this period. */
  room: Santim;
  /** What moving from it would cover: the overspend, or all of its room when that is less. */
  amount: Santim;
}

/**
 * Buckets that could cover `bucketId`'s overspend, best first: day-to-day buckets with the most room. Savings is
 * offered last (dipping into savings is a choice, not a default), and monthly buckets only once their bill is paid,
 * since money set aside for rent that is still to come is not spare.
 */
export function coverOptions(buckets: readonly BucketStatus[], bucketId: BucketId): CoverOption[] {
  const target = buckets.find((b) => b.id === bucketId);
  if (!target || !target.overspent) return [];
  const over = target.spent - target.allocated;
  const spare = (b: BucketStatus) => (b.fixed && b.spent < b.allocated * 0.9 ? 0 : Math.max(0, b.remaining));
  return buckets
    .filter((b) => b.id !== bucketId && spare(b) > 0)
    .map((b) => ({ from: b.id, label: b.label, room: spare(b), amount: Math.min(over, spare(b)), savings: b.id === SAVINGS_BUCKET_ID }))
    .sort((a, b) => Number(a.savings) - Number(b.savings) || b.room - a.room)
    .map(({ savings: _savings, ...o }) => o);
}

/** Records a move for the period starting `periodStart`. Repeated moves between the same two buckets add up. */
export function addMove(moves: readonly BucketMove[], periodStart: Date, from: BucketId, to: BucketId, amount: Santim): BucketMove[] {
  if (amount <= 0 || from === to) return [...moves];
  const period = dayKey(periodStart);
  const same = moves.find((m) => m.period === period && m.from === from && m.to === to);
  if (same) return moves.map((m) => (m === same ? { ...m, amount: m.amount + amount } : m));
  return [...moves, { id: `move-${period}-${from}-${to}`, period, from, to, amount }];
}

export const removeMove = (moves: readonly BucketMove[], id: string): BucketMove[] => moves.filter((m) => m.id !== id);

/** The moves made in the period starting `periodStart`, newest last. */
export const movesFor = (moves: readonly BucketMove[], periodStart: Date): BucketMove[] => moves.filter((m) => m.period === dayKey(periodStart));

/** Keeps only moves between buckets that still exist, so a damaged or outdated list never breaks the plan. */
export function sanitizeMoves(raw: unknown, buckets: readonly BucketConfig[]): BucketMove[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set(buckets.map((b) => b.id));
  return (raw as Partial<BucketMove>[])
    .filter((m): m is BucketMove => !!m && typeof m.id === 'string' && typeof m.period === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.period) && ids.has(String(m.from)) && ids.has(String(m.to)) && m.from !== m.to && Number.isFinite(m.amount) && m.amount! > 0)
    .map((m) => ({ id: m.id, period: m.period, from: m.from, to: m.to, amount: Math.round(m.amount) }))
    .slice(-200);
}
