import { bucketFilter, filterBucketId, matchesFilter } from '@/application/activity-filter';
import { bucketState } from '@/application/bucket-state';

describe('bucket status', () => {
  const b = (spent: number, allocated: number, extra = {}) => ({ id: 'NEEDS', spent, saved: 0, allocated, overspent: spent > allocated, ...extra });
  it('is on track, close at 80%, or over', () => {
    expect(bucketState(b(50, 100))).toBe('ON_TRACK');
    expect(bucketState(b(80, 100))).toBe('CLOSE');
    expect(bucketState(b(101, 100))).toBe('OVER');
    expect(bucketState(b(0, 0))).toBe("ON_TRACK");
  });
  it('shows savings as progress, not a limit', () => {
    expect(bucketState(b(0, 100, { id: 'SAVINGS', saved: 150 }))).toBe('SAVING');
  });
});

describe('bucket filter', () => {
  it('shows only that bucket\'s payments', () => {
    expect(filterBucketId(bucketFilter('NEEDS'))).toBe('NEEDS');
    expect(filterBucketId('ALL')).toBeUndefined();
    const t = { id: 'a', provider: 'CBE', direction: 'DEBIT' as const, kind: 'PAYMENT' as const, amount: 1, occurredAt: new Date(), sourceSmsId: 'a', isInternal: false, bucket: 'NEEDS' };
    expect(matchesFilter(t, bucketFilter('NEEDS'))).toBe(true);
    expect(matchesFilter(t, bucketFilter('WANTS'))).toBe(false);
    expect(matchesFilter({ ...t, isInternal: true }, bucketFilter('NEEDS'))).toBe(false);
  });
});

describe('bucket pace', () => {
  const { bucketState, dailyRoom } = require('@/application/bucket-state');
  const b = (spent: number, allocated: number, extra = {}) => ({ id: 'NEEDS', spent, saved: 0, allocated, remaining: allocated - spent, overspent: spent > allocated, ...extra });

  it('flags a bucket spending faster than the period is passing', () => {
    expect(bucketState(b(60, 100), 0.3)).toBe('FAST');
    expect(bucketState(b(60, 100), 0.6)).toBe('ON_TRACK');
    expect(bucketState(b(85, 100), 0.9)).toBe('CLOSE');
  });

  it('does not nag early in the period or about small amounts', () => {
    expect(bucketState(b(25, 100), 0.05)).toBe('ON_TRACK');
    expect(bucketState(b(20, 100), 0.1)).toBe('ON_TRACK');
    expect(bucketState(b(60, 100))).toBe('ON_TRACK');
  });

  it('tells how much can be spent each remaining day', () => {
    expect(dailyRoom(b(40_000, 100_000), 12)).toBe(5_000);
    expect(dailyRoom(b(120_000, 100_000), 12)).toBeNull();
    expect(dailyRoom(b(10, 100, { id: 'SAVINGS' }), 12)).toBeNull();
    expect(dailyRoom(b(10, 100), 0)).toBeNull();
  });
});

describe('stale balances', () => {
  const { isStale } = require('@/application/format');
  it('is stale only when the latest message is more than three days old', () => {
    const now = new Date(2026, 9, 10, 12);
    expect(isStale(new Date(2026, 9, 9), now)).toBe(false);
    expect(isStale(new Date(2026, 9, 6), now)).toBe(true);
    expect(isStale(undefined, now)).toBe(false);
  });
});
