import { shrinkToFit } from '@/application/bucket-plan';
import { sanitizeSettings } from '@/application/settings';
import { DEFAULT_BUCKETS, SAVINGS_BUCKET_ID, totalPercent, validateBuckets } from '@/domain/budget';

const drafts = (shares: Record<string, number>) => Object.entries(shares).map(([id, pct]) => ({ id, mode: 'PERCENT' as const, pct: String(pct) }));
const apply = (d: ReturnType<typeof drafts>, fix: Record<string, string>) => d.map((x) => ({ ...x, pct: fix[x.id] ?? x.pct }));
const total = (d: ReturnType<typeof drafts>) => d.reduce((s, x) => s + Number(x.pct), 0);

describe('editing the everyday buckets', () => {
  const raised = DEFAULT_BUCKETS.map((b) => (b.id === 'HOUSING' ? { ...b, share: 0.3 } : b)); // 22% to 30%: 108% in all

  it('saves a lower total, leaving the rest unplanned, instead of refusing until it is exactly 100%', () => {
    const lowered = DEFAULT_BUCKETS.map((b) => (b.id === 'HOUSING' ? { ...b, share: 0.15 } : b));
    expect(totalPercent(lowered)).toBe(93);
    expect(() => validateBuckets(lowered)).not.toThrow();
    const kept = sanitizeSettings(JSON.parse(JSON.stringify({ buckets: lowered }))).buckets;
    expect(kept.find((b) => b.id === 'HOUSING')!.share).toBe(0.15); // not thrown away for the defaults
  });

  it('still refuses more than 100%, and says how much', () => {
    expect(() => validateBuckets(raised)).toThrow('Percentages add up to 108%, more than 100%');
  });
});

describe('taking the extra from the other buckets', () => {
  const start = drafts(Object.fromEntries(DEFAULT_BUCKETS.map((b) => [b.id, Math.round(b.share * 100)])));

  it('cuts the others in proportion and never touches Savings or the bucket just raised', () => {
    const raised = start.map((d) => (d.id === 'HOUSING' ? { ...d, pct: '30' } : d));
    const after = apply(raised, shrinkToFit(raised, new Set([SAVINGS_BUCKET_ID, 'HOUSING'])));
    expect(total(after)).toBe(100);
    const pct = (id: string) => Number(after.find((d) => d.id === id)!.pct);
    expect(pct('HOUSING')).toBe(30);
    expect(pct(SAVINGS_BUCKET_ID)).toBe(15);
    expect(pct('GROCERIES')).toBeLessThan(15);
    expect(after.every((d) => Number(d.pct) >= 0)).toBe(true);
    // The biggest buckets give up the most, the smallest the least.
    const lost = (id: string) => Number(raised.find((d) => d.id === id)!.pct) - pct(id);
    expect(lost('GROCERIES')).toBeGreaterThanOrEqual(lost('HEALTH'));
  });

  it('does nothing at or under 100%, and returns whole numbers that add up exactly for any excess', () => {
    expect(shrinkToFit(start, new Set())).toEqual({});
    for (const excess of [1, 3, 7, 13, 29]) {
      const over = start.map((d) => (d.id === 'HOUSING' ? { ...d, pct: String(22 + excess) } : d));
      const after = apply(over, shrinkToFit(over, new Set([SAVINGS_BUCKET_ID, 'HOUSING'])));
      expect(total(after)).toBe(100);
      expect(after.every((d) => /^\d+$/.test(d.pct))).toBe(true);
    }
  });

  it('falls back to taking from Savings only when nothing else can cover it', () => {
    const tight = drafts({ A: 90, SAVINGS: 20 });
    const after = apply(tight, shrinkToFit(tight, new Set(['A', SAVINGS_BUCKET_ID])));
    expect(total(after)).toBe(100);
  });
});
