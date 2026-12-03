import { CLASSIC_BUCKETS } from '@/domain/budget';
import { assignBucket, EMPTY_RULES, resolveBucket } from '@/application/categorization';

const tx = (id: string, counterparty?: string) => ({
  id,
  counterparty,
  direction: 'DEBIT' as const,
  kind: 'PAYMENT' as const,
  isInternal: false,
});

describe('manual bucket rules', () => {
  it('falls back to the keyword suggestion', () => {
    expect(resolveBucket(tx('1', 'Tomoca Coffee'), EMPTY_RULES, CLASSIC_BUCKETS)).toBe('WANTS');
    expect(resolveBucket(tx('2', 'Abebe Tadesse'), EMPTY_RULES, CLASSIC_BUCKETS)).toBeUndefined();
  });

  it('applies a choice to one transaction only', () => {
    const rules = assignBucket(EMPTY_RULES, tx('1', 'Abebe Tadesse'), 'NEEDS', false);
    expect(resolveBucket(tx('1', 'Abebe Tadesse'), rules, CLASSIC_BUCKETS)).toBe('NEEDS');
    expect(resolveBucket(tx('2', 'Abebe Tadesse'), rules, CLASSIC_BUCKETS)).toBeUndefined();
  });

  it('applies a choice to every payment to the same name, ignoring case', () => {
    const rules = assignBucket(EMPTY_RULES, tx('1', 'Abebe Tadesse'), 'NEEDS', true);
    expect(resolveBucket(tx('9', 'ABEBE tadesse '), rules, CLASSIC_BUCKETS)).toBe('NEEDS');
  });

  it('a single-transaction choice beats the group rule', () => {
    let rules = assignBucket(EMPTY_RULES, tx('1', 'Abebe'), 'NEEDS', true);
    rules = assignBucket(rules, tx('2', 'Abebe'), 'WANTS', false);
    expect(resolveBucket(tx('2', 'Abebe'), rules, CLASSIC_BUCKETS)).toBe('WANTS');
    expect(resolveBucket(tx('3', 'Abebe'), rules, CLASSIC_BUCKETS)).toBe('NEEDS');
  });

  it('manual choice beats keywords, and reset restores them', () => {
    const set = assignBucket(EMPTY_RULES, tx('1', 'Tomoca Coffee'), 'SAVINGS', false);
    expect(resolveBucket(tx('1', 'Tomoca Coffee'), set, CLASSIC_BUCKETS)).toBe('SAVINGS');
    const reset = assignBucket(set, tx('1', 'Tomoca Coffee'), null, false);
    expect(resolveBucket(tx('1', 'Tomoca Coffee'), reset, CLASSIC_BUCKETS)).toBe('WANTS');
  });

  it('never buckets internal transfers or income', () => {
    const rules = assignBucket(EMPTY_RULES, tx('1', 'X'), 'NEEDS', false);
    expect(resolveBucket({ ...tx('1', 'X'), isInternal: true }, rules)).toBeUndefined();
    expect(resolveBucket({ ...tx('1', 'X'), direction: 'CREDIT' }, rules)).toBeUndefined();
  });

  it('does not mutate previous rules', () => {
    const before = assignBucket(EMPTY_RULES, tx('1', 'A'), 'NEEDS', false);
    assignBucket(before, tx('1', 'A'), 'WANTS', false);
    expect(before.byTx['1']).toBe('NEEDS');
  });
});
