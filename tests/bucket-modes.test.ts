import { summarizePeriod } from '@/application/analytics/analytics-service';
import { planCycle } from '@/application/pay-cycle';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { allocatedFor, BucketConfig, DEFAULT_BUCKETS, fixedTotal, totalPercent, validateBuckets } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

const bucket = (o: Partial<BucketConfig> & Pick<BucketConfig, 'id'>): BucketConfig => ({ label: o.id, share: 0, color: '#fff', keywords: [], ...o });

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 100_000, occurredAt: new Date(2026, 9, 3, 12),
  sourceSmsId: `s${n}`, isInternal: false, ...o,
});

describe('limits as money or as a percentage', () => {
  const rent = bucket({ id: 'RENT', mode: 'AMOUNT', amount: 900_000 });
  const needs = bucket({ id: 'NEEDS', share: 0.5 });
  const wants = bucket({ id: 'WANTS', share: 0.3 });

  it('a fixed amount is the same whatever the income, a percentage follows it', () => {
    expect(allocatedFor(rent, 3_000_000)).toBe(900_000);
    expect(allocatedFor(rent, 9_000_000)).toBe(900_000);
    expect(allocatedFor(needs, 3_000_000)).toBe(1_500_000);
    expect(allocatedFor(needs, 6_000_000)).toBe(3_000_000);
    expect(allocatedFor(bucket({ id: 'X', mode: 'AMOUNT' }), 1)).toBe(0);
  });

  it('lets percentages add up to less than 100%, the rest being unplanned, but never more', () => {
    expect(() => validateBuckets(DEFAULT_BUCKETS)).not.toThrow();
    expect(() => validateBuckets([needs, wants])).not.toThrow(); // 80%
    expect(() => validateBuckets([needs, bucket({ id: 'B', share: 0.6 })])).toThrow(/more than 100%/);
  });

  it('once some are money, the percentage ones only need to stay within 100%', () => {
    expect(() => validateBuckets([rent, needs, wants])).not.toThrow();
    expect(() => validateBuckets([rent, bucket({ id: 'A', share: 0.7 }), bucket({ id: 'B', share: 0.5 })])).toThrow(/more than 100%/);
    expect(() => validateBuckets([bucket({ id: 'N', mode: 'AMOUNT', amount: -5 })])).toThrow(/negative/);
  });

  it('counts percentage and fixed buckets separately', () => {
    expect(totalPercent([rent, needs, wants])).toBe(80);
    expect(fixedTotal([rent, needs, wants])).toBe(900_000);
  });

  describe('in the analytics', () => {
    const salary = tx({ direction: 'CREDIT', amount: 3_000_000, isSalary: true });
    const buckets = [rent, needs, wants];
    const summary = summarizePeriod([salary, tx({ amount: 400_000, bucket: 'RENT' }), tx({ amount: 100_000, bucket: 'NEEDS' })], new Date(2026, 9, 1), new Date(2026, 10, 1), buckets);
    const by = (id: string) => summary.buckets.find((b) => b.id === id)!;

    it('uses the fixed amount as the limit and the share of income for the others', () => {
      expect(by('RENT').allocated).toBe(900_000);
      expect(by('NEEDS').allocated).toBe(1_500_000);
      expect(by('RENT').remaining).toBe(500_000);
    });

    it('reports every limit as a percentage of income, so analytics stay in percentages', () => {
      expect(by('RENT').sharePct).toBeCloseTo(30);
      expect(by('NEEDS').sharePct).toBeCloseTo(50);
      expect(by('WANTS').sharePct).toBeCloseTo(30);
    });

    it('has no percentage until income is known', () => {
      const empty = summarizePeriod([], new Date(2026, 9, 1), new Date(2026, 10, 1), buckets);
      expect(empty.buckets.find((b) => b.id === 'RENT')!.sharePct).toBe(0);
      expect(empty.buckets.find((b) => b.id === 'RENT')!.allocated).toBe(900_000); // the money limit still stands
    });

    it('feeds the daily plan: the fixed amount counts toward the spending budget', () => {
      const plan = planCycle([salary, tx({ amount: 400_000, bucket: 'RENT' })], { buckets, now: new Date(2026, 9, 5), period: 'MONTH' });
      expect(plan.spendBudget).toBe(900_000 + 1_500_000 + 900_000);
    });
  });

  describe('when saved', () => {
    it('keeps money buckets through a save and load, with their amount and no share', () => {
      const s = cloneDefaults();
      s.buckets = [bucket({ id: 'RENT', label: 'Rent', mode: 'AMOUNT', amount: 950_000 }), bucket({ id: 'NEEDS', label: 'Needs', share: 0.5 }), bucket({ id: 'SAVINGS', label: 'Savings', share: 0.5 })];
      const back = sanitizeSettings(JSON.parse(JSON.stringify(s)));
      expect(back.buckets[0]).toMatchObject({ id: 'RENT', mode: 'AMOUNT', amount: 950_000, share: 0 });
      expect(back.buckets[1]).toMatchObject({ share: 0.5 });
      expect(back.buckets[1]!.mode).toBeUndefined();
    });

    it('treats a corrupted amount as no limit rather than losing the rest of the buckets, and reads old saves as percentages', () => {
      const bad = sanitizeSettings({ buckets: [{ id: 'A', label: 'A', share: 0, mode: 'AMOUNT', amount: -1, color: '#fff', keywords: [] }] }).buckets;
      expect(bad).toHaveLength(1);
      expect(allocatedFor(bad[0]!, 1_000_000)).toBe(0);
      const old = sanitizeSettings({ buckets: DEFAULT_BUCKETS });
      expect(old.buckets.every((b) => (b.mode ?? 'PERCENT') === 'PERCENT')).toBe(true);
    });
  });
});

import { parseBirrInput } from '@/domain/money';

describe('typing an amount of birr', () => {
  it('reads plain numbers, thousands separators and decimals', () => {
    expect(parseBirrInput('9000')).toBe(900_000);
    expect(parseBirrInput('9,000.50')).toBe(900_050);
    expect(parseBirrInput(' 12.5 ')).toBe(1_250);
    expect(parseBirrInput('0.05')).toBe(5);
  });

  it('treats nothing as zero and rejects anything else', () => {
    expect(parseBirrInput('')).toBe(0);
    for (const bad of ['abc', '12.345', '-5', '1.2.3', '9 000', 'ETB 5']) expect(parseBirrInput(bad)).toBeNull();
  });
});
