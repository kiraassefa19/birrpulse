import { nameDetectedAccounts } from '@/application/account-naming';
import { AccountSummary } from '@/application/accounts';
import { balanceTo100, BUCKET_PRESETS, planSegments } from '@/application/bucket-plan';
import { CLASSIC_BUCKETS } from '@/domain/budget';

const d = (id: string, pct: string, mode: 'PERCENT' | 'AMOUNT' = 'PERCENT') => ({ id, mode, pct });

describe('balancing to 100%', () => {
  it('puts the difference on the last percentage bucket', () => {
    expect(balanceTo100([d('A', '50'), d('B', '30'), d('C', '10')])).toEqual({ C: '20' });
    expect(balanceTo100([d('A', '50'), d('B', '30'), d('C', '30')])).toEqual({ C: '20' });
  });

  it('moves on to earlier buckets when the last cannot absorb it', () => {
    expect(balanceTo100([d('A', '90'), d('B', '20'), d('C', '10')])).toEqual({ C: '0', B: '10' });
  });

  it('changes nothing when it already adds up, and ignores fixed amounts', () => {
    expect(balanceTo100([d('A', '60'), d('B', '40')])).toEqual({});
    expect(balanceTo100([d('A', '60'), d('M', '0', 'AMOUNT'), d('B', '10')])).toEqual({ B: '40' });
  });

  it('treats empty fields as zero and never goes below 0 or above 100', () => {
    expect(balanceTo100([d('A', ''), d('B', '')])).toEqual({ B: '100' });
    expect(balanceTo100([d('A', '150')])).toEqual({ A: '100' });
  });

  it('offers presets that each add up to 100', () => {
    for (const p of BUCKET_PRESETS) expect(p.shares.reduce((s, x) => s + x, 0)).toBe(100);
  });
});

describe('plan bar', () => {
  it('draws the split in money when the base is known, with the unplanned remainder', () => {
    const buckets = [{ ...CLASSIC_BUCKETS[0]!, share: 0.5 }, { ...CLASSIC_BUCKETS[1]!, share: 0, mode: 'AMOUNT' as const, amount: 300_000 }];
    const { segments, unplanned } = planSegments(buckets, 1_000_000);
    expect(segments.map((s) => [s.id, s.value, s.percent])).toEqual([['NEEDS', 500_000, 50], ['WANTS', 300_000, 30]]);
    expect(unplanned).toBe(200_000);
  });

  it('falls back to percentages without a base, skipping fixed amounts', () => {
    const { segments, unplanned } = planSegments([{ ...CLASSIC_BUCKETS[0]!, share: 0.6 }, { ...CLASSIC_BUCKETS[1]!, share: 0, mode: 'AMOUNT', amount: 5_000 }], 0);
    expect(segments).toHaveLength(1);
    expect(unplanned).toBe(40);
  });

  it('shows no remainder when over-allocated', () => {
    expect(planSegments([{ ...CLASSIC_BUCKETS[0]!, share: 0.8 }, { ...CLASSIC_BUCKETS[1]!, share: 0.5 }], 100_000).unplanned).toBe(0);
  });
});

describe('naming detected accounts in one go', () => {
  const sum = (o: Partial<AccountSummary>): AccountSummary => ({ key: 'k', hints: [], kind: 'bank', provider: 'CBE', digits: '2266', count: 3, ...o });
  it('names each with its shown title and keeps ids unique', () => {
    const made = nameDetectedAccounts([sum({ key: 'a' }), sum({ key: 'b' })], [], () => 'CBE ••2266');
    expect(made.map((a) => a.name)).toEqual(['CBE ••2266', 'CBE ••2266']);
    expect(new Set(made.map((a) => a.id)).size).toBe(2);
    expect(made[0]).toMatchObject({ provider: 'CBE', digits: '2266', type: 'SPENDING', aliases: [] });
  });

  it('gives the Coop EBirr wallet its name and aliases', () => {
    const [w] = nameDetectedAccounts([sum({ provider: 'CBO', digits: '', kind: 'wallet' })], [], () => 'x');
    expect(w).toMatchObject({ name: 'Coop EBirr wallet', aliases: ['COOPay Deposit', 'COOPay'] });
  });
});
