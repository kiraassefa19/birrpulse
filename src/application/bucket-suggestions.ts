import { BucketConfig, bucketMode, isFixedBucket, totalPercent } from '@/domain/budget';
import type { BucketHistory } from './analytics/history';
import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import type { BudgetPeriod } from './pay-cycle';
import type { Suggestion } from './suggestions';

const DAY = 24 * 60 * 60 * 1000;

/**
 * "Budget from payday to payday?": with a calendar-month plan and a salary that lands mid or late month, the month's
 * money arrives weeks after the month starts. A plan that runs from one salary to the next matches how it is lived.
 */
export function suggestPaydayPeriod(txs: readonly Transaction[], settings: { budgetPeriod: BudgetPeriod; dismissed: readonly string[] }, now: Date = new Date()): Suggestion | undefined {
  const id = 'period:payday';
  if (settings.budgetPeriod !== 'MONTH' || settings.dismissed.includes(id)) return undefined;
  const latest = txs
    .filter((t) => t.direction === 'CREDIT' && t.isSalary && !t.isInternal && now.getTime() - t.occurredAt.getTime() <= 70 * DAY)
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())[0];
  if (!latest || latest.occurredAt.getDate() < 10) return undefined;
  return { kind: 'paydayPeriod', id, day: latest.occurredAt.getDate() };
}

/** Whole birr, rounded up to the next 10 so a bill that varies by a few birr still fits. */
const roundUp = (santim: Santim): Santim => Math.ceil(santim / 1000) * 1000;

/**
 * "Set Housing to 10,000 ETB a month?": a monthly bucket (rent, school fees) that cost about the same in each of the
 * last two months is better as a fixed amount than a percentage, which moves every time income does. Also offered when
 * a fixed amount no longer matches what is being paid.
 */
export function suggestFixedAmounts(txs: readonly Transaction[], buckets: readonly BucketConfig[], dismissed: readonly string[], now: Date = new Date()): Suggestion[] {
  const month = (back: number) => ({ from: new Date(now.getFullYear(), now.getMonth() - back, 1), to: new Date(now.getFullYear(), now.getMonth() - back + 1, 1) });
  const ranges = [month(1), month(2)];
  const out: Suggestion[] = [];
  for (const b of buckets.filter(isFixedBucket)) {
    const totals = ranges.map((r) => txs.filter((t) => t.bucket === b.id && t.direction === 'DEBIT' && !t.isInternal && t.occurredAt >= r.from && t.occurredAt < r.to).reduce((s, t) => s + netAmount(t), 0));
    const [last, before] = totals as [Santim, Santim];
    if (last <= 0 || before <= 0 || Math.abs(last - before) > Math.max(last, before) * 0.1) continue;
    const amount = roundUp(Math.max(last, before));
    const current = bucketMode(b) === 'AMOUNT' ? b.amount ?? 0 : undefined;
    // Already a fixed amount that fits: nothing to say.
    if (current !== undefined && Math.abs(amount - current) <= current * 0.1) continue;
    const id = `fixed:${b.id}:${amount}`;
    if (dismissed.includes(id)) continue;
    out.push({ kind: 'fixedAmount', id, bucketId: b.id, bucketLabel: b.label, amount, current });
  }
  return out;
}

/** The bucket list with one bucket switched to a fixed monthly amount. */
export const setFixedAmount = (buckets: readonly BucketConfig[], bucketId: string, amount: Santim): BucketConfig[] =>
  buckets.map((b) => (b.id === bucketId ? { ...b, mode: 'AMOUNT' as const, share: 0, amount } : b));

/**
 * "Eating out went over in 3 of the last 4 months. Raise its limit to 3,000?": a limit that is missed again and again is
 * a limit that does not match life. Looks at the last four completed months, suggests what the bucket typically needed
 * (the third-highest of the four, rounded up to 50 ETB), and only when the extra still fits inside 100%.
 */
export function suggestLimitRaises(history: BucketHistory, buckets: readonly BucketConfig[], dismissed: readonly string[]): Suggestion[] {
  const out: Suggestion[] = [];
  for (const row of history.rows) {
    const b = buckets.find((x) => x.id === row.id);
    if (!b || isFixedBucket(b) || b.id === 'SAVINGS') continue;
    const months = row.months.filter((m) => m.active && !m.partial).slice(-4);
    if (months.length < 4 || months.filter((m) => m.over).length < 3) continue;
    const spent = months.map((m) => m.spent).sort((a, b2) => a - b2);
    const typical = Math.ceil(spent[2]! / 5000) * 5000;
    const mode = bucketMode(b);
    let from: number;
    let to: number;
    if (mode === 'AMOUNT') {
      from = b.amount ?? 0;
      to = typical;
    } else {
      const base = months.reduce((s, m) => s + m.base, 0) / months.length;
      if (base <= 0) continue;
      from = Math.round(b.share * 100);
      to = Math.ceil((typical / base) * 100);
    }
    if (to <= from) continue;
    const next = buckets.map((x) => (x.id === b.id ? (mode === 'AMOUNT' ? { ...x, amount: to } : { ...x, share: to / 100 }) : x));
    if (totalPercent(next) > 100) continue;
    const id = `limit:${b.id}:${to}`;
    if (dismissed.includes(id)) continue;
    out.push({ kind: 'raiseLimit', id, bucketId: b.id, bucketLabel: b.label, mode, from, to, typical, overCount: months.filter((m) => m.over).length, months: months.length });
  }
  return out;
}

/** The buckets with one limit raised, as a suggestion described. */
export const raiseLimit = (buckets: readonly BucketConfig[], s: { bucketId: string; mode: 'PERCENT' | 'AMOUNT'; to: number }): BucketConfig[] =>
  buckets.map((b) => (b.id === s.bucketId ? (s.mode === 'AMOUNT' ? { ...b, amount: s.to } : { ...b, share: s.to / 100 }) : b));
