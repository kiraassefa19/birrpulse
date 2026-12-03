import { Santim } from '@/domain/money';

/** Running total of a day-by-day series: [10, 0, 5] becomes [10, 10, 15]. */
export function cumulative(daily: readonly Santim[]): Santim[] {
  let total = 0;
  return daily.map((v) => (total += v));
}

export interface PaceComparison {
  /** Spent so far this month, up to the day compared. */
  spent: Santim;
  /** What last month had spent by the same day. */
  before: Santim;
  /** Positive: spending more than at this point last month. */
  difference: Santim;
  /** The day of the month the comparison is made on. */
  day: number;
}

/**
 * This month against last month at the same point. For the current month `day` is today; for a finished month it is the
 * last day. A shorter previous month is carried flat from its last day, so the 31st compares with the 30th's total.
 */
export function paceComparison(current: readonly Santim[], previous: readonly Santim[], day: number): PaceComparison {
  const d = Math.min(Math.max(day, 1), current.length);
  const now = cumulative(current)[d - 1] ?? 0;
  const prev = cumulative(previous);
  const before = previous.length === 0 ? 0 : prev[Math.min(d, previous.length) - 1] ?? 0;
  return { spent: now, before, difference: now - before, day: d };
}
