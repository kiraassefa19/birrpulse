import { allocatedFor, BucketConfig, bucketMode } from '@/domain/budget';

/** Ready-made splits for a three-bucket budget, in the order of the buckets. */
export const BUCKET_PRESETS: ReadonlyArray<{ label: string; shares: readonly [number, number, number] }> = [
  { label: '50 / 30 / 20', shares: [50, 30, 20] },
  { label: '60 / 20 / 20', shares: [60, 20, 20] },
  { label: '70 / 20 / 10', shares: [70, 20, 10] },
];

interface PercentDraft {
  id: string;
  mode: 'PERCENT' | 'AMOUNT';
  pct: string;
}

/**
 * Makes percentage buckets add up to exactly 100 by changing as few as possible: the difference goes on the last
 * percentage bucket, and if that cannot absorb it (it would go below 0) the one before it takes the rest, and so on.
 * Fixed-amount buckets are left alone. Returns the new percentage for each bucket id that changed.
 */
export function balanceTo100(drafts: readonly PercentDraft[]): Record<string, string> {
  const percent = drafts.filter((d) => d.mode === 'PERCENT');
  const values = percent.map((d) => parseInt(d.pct, 10) || 0);
  let diff = 100 - values.reduce((s, v) => s + v, 0);
  const out: Record<string, string> = {};
  for (let i = percent.length - 1; i >= 0 && diff !== 0; i--) {
    const next = Math.max(0, Math.min(100, values[i]! + diff));
    diff -= next - values[i]!;
    values[i] = next;
    out[percent[i]!.id] = String(next);
  }
  return out;
}

/**
 * Brings percentage buckets that add up to more than 100 back to 100 by taking the extra from the buckets that are
 * not protected, in proportion to their size, so no single bucket is wiped out. Pass the bucket just raised and Savings
 * as protected. When the unprotected ones cannot cover it, falls back to balanceTo100. Returns the new percentage for
 * each bucket id that changed.
 */
export function shrinkToFit(drafts: readonly PercentDraft[], protect: ReadonlySet<string>): Record<string, string> {
  const percent = drafts.filter((d) => d.mode === 'PERCENT');
  const value = (d: PercentDraft) => parseInt(d.pct, 10) || 0;
  const excess = percent.reduce((s, d) => s + value(d), 0) - 100;
  if (excess <= 0) return {};
  const movable = percent.filter((d) => !protect.has(d.id) && value(d) > 0);
  const room = movable.reduce((s, d) => s + value(d), 0);
  if (room < excess) return balanceTo100(drafts);

  // Largest remainder: cut each bucket its proportional share rounded down, then hand the leftover points out one by one.
  const cuts = movable.map((d) => {
    const exact = (excess * value(d)) / room;
    return { id: d.id, value: value(d), cut: Math.floor(exact), frac: exact - Math.floor(exact) };
  });
  let left = excess - cuts.reduce((s, c) => s + c.cut, 0);
  for (const c of [...cuts].sort((a, b) => b.frac - a.frac)) {
    if (left <= 0) break;
    if (c.cut < c.value) {
      c.cut += 1;
      left -= 1;
    }
  }
  const out: Record<string, string> = {};
  for (const c of cuts) if (c.cut > 0) out[c.id] = String(c.value - c.cut);
  return out;
}

export interface PlanSegment {
  id: string;
  label: string;
  color: string;
  /** Santim when a budget base is known, otherwise whole percent; only the proportions matter. */
  value: number;
  /** Text for the legend: "50% · 15,000.00 ETB" is built by the caller from these. */
  percent: number;
  amount: number | null;
}

/**
 * How the budget is split, for drawing as one bar. With a known base the bar is in money (so fixed amounts and
 * percentages mix correctly) and any unplanned remainder is returned separately; without a base it falls back to the
 * percentage buckets only.
 */
export function planSegments(buckets: readonly BucketConfig[], base: number): { segments: PlanSegment[]; unplanned: number } {
  if (base > 0) {
    const segments = buckets.map((b) => {
      const amount = allocatedFor(b, base);
      return { id: b.id, label: b.label, color: b.color, value: amount, percent: Math.round((amount / base) * 100), amount };
    });
    return { segments, unplanned: Math.max(0, base - segments.reduce((s, x) => s + x.value, 0)) };
  }
  const segments = buckets
    .filter((b) => bucketMode(b) === 'PERCENT')
    .map((b) => ({ id: b.id, label: b.label, color: b.color, value: Math.round(b.share * 100), percent: Math.round(b.share * 100), amount: null }));
  return { segments, unplanned: Math.max(0, 100 - segments.reduce((s, x) => s + x.value, 0)) };
}
