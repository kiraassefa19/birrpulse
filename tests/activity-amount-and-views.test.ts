import { amountLabel, limitText, matchesAmount, parseAmountLimits } from '@/application/activity-amount';
import { captureView, cleanViewName, isNarrowed, isViewActive, viewToState } from '@/application/activity-saved-view';
import { buildActivityView } from '@/application/activity-view';
import { sanitizeSavedViews } from '@/application/saved-views';
import { addPart, amountText, draftRemaining, draftResult, giveRest, splitTag, startDraft } from '@/application/split-editor';
import { Transaction } from '@/domain/transaction';

const tx = (id: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id, direction: 'DEBIT', amount, fee: 0, occurredAt: new Date(2026, 10, 3), provider: 'cbe', isInternal: false, ...extra }) as unknown as Transaction;

describe('amount filter', () => {
  it('matches the net amount, open on either side', () => {
    const t = tx('a', 100_000, { repaid: 40_000 });
    expect(matchesAmount(t, 50_000)).toBe(true);
    expect(matchesAmount(t, 70_000)).toBe(false);
    expect(matchesAmount(t, undefined, 60_000)).toBe(true);
    expect(matchesAmount(t, undefined, 50_000)).toBe(false);
    expect(matchesAmount(t)).toBe(true);
  });
  it('labels limits', () => {
    expect(amountLabel(200_000)).toBe('2,000+ ETB');
    expect(amountLabel(50_000, 200_000)).toBe('500 to 2,000 ETB');
    expect(amountLabel(undefined, 50_050)).toBe('Up to 500.50 ETB');
  });
  it('parses the two boxes', () => {
    expect(parseAmountLimits('500', '2,000')).toEqual({ min: 50_000, max: 200_000 });
    expect(parseAmountLimits('', '')).toEqual({ min: undefined, max: undefined });
    expect(parseAmountLimits('abc', '').error).toBeDefined();
    expect(parseAmountLimits('900', '100').error).toBeDefined();
    expect(limitText(50_000)).toBe('500');
    expect(limitText(undefined)).toBe('');
  });
  it('narrows the activity view and its counts', () => {
    const txs = [tx('a', 10_000), tx('b', 300_000)];
    const base = { filter: 'ALL' as const, range: {}, accountKey: 'ALL', query: '', sort: 'NEWEST' as const, bucketLabel: () => undefined, providerLabel: (s: string) => s };
    expect(buildActivityView(txs, { ...base, min: 100_000 }).count).toBe(1);
    expect(buildActivityView(txs, { ...base, max: 100_000 }).spent).toBe(10_000);
  });
});

describe('saved views', () => {
  const state = { filter: 'BUCKET:food', preset: 'CUSTOM' as const, custom: { from: new Date(2026, 9, 1), to: new Date(2026, 9, 31) }, query: ' cafe ', min: 50_000, max: undefined };
  it('round-trips through the saved shape and the sanitiser', () => {
    const v = captureView('v1', '  Eating   out ', state);
    expect(v).toMatchObject({ name: 'Eating out', from: '2026-10-01', to: '2026-10-31', query: 'cafe' });
    expect(sanitizeSavedViews([v])).toHaveLength(1);
    const back = viewToState(v);
    expect(back.custom.from?.getDate()).toBe(1);
    expect(isViewActive(v, { ...back })).toBe(true);
    expect(isViewActive(v, { ...back, min: undefined })).toBe(false);
  });
  it('knows when there is something to save and caps names', () => {
    expect(isNarrowed({ filter: 'ALL', preset: 'ALL', custom: {}, query: ' ' })).toBe(false);
    expect(isNarrowed({ filter: 'ALL', preset: 'ALL', custom: {}, query: '', max: 1 })).toBe(true);
    expect(cleanViewName('x'.repeat(50))).toHaveLength(30);
  });
});

describe('split editor helpers', () => {
  const buckets = ['food', 'shop', 'fun'];
  it('starts with two parts that add up', () => {
    const d = startDraft(10_001, buckets, 'food');
    expect(d.map((x) => x.bucket)).toEqual(['food', 'shop']);
    expect(draftRemaining(d, 10_001)).toBe(0);
    expect(draftResult(d, 10_001)).toHaveLength(2);
  });
  it('is not valid until it adds up or a bucket is missing', () => {
    const d = startDraft(10_000, buckets, 'food');
    expect(draftResult([{ ...d[0]!, text: '10' }, d[1]!], 10_000)).toBeUndefined();
    expect(draftResult([{ ...d[0]!, bucket: undefined }, d[1]!], 10_000)).toBeUndefined();
    expect(draftResult([d[0]!, { ...d[1]!, bucket: 'food' }], 10_000)).toBeUndefined();
  });
  it('gives the rest to one part, adds parts up to the limit', () => {
    let d = startDraft(10_000, buckets, 'food');
    d = d.map((x, i) => (i === 1 ? { ...x, text: '10' } : x));
    expect(draftRemaining(d, 10_000)).toBe(4000);
    d = giveRest(d, 1, 10_000);
    expect(draftRemaining(d, 10_000)).toBe(0);
    d = addPart(d, buckets, 10_000);
    expect(d).toHaveLength(3);
    expect(d[2]!.bucket).toBe('fun');
    for (let i = 0; i < 10; i++) d = addPart(d, buckets, 10_000);
    expect(d).toHaveLength(6);
    expect(amountText(1250)).toBe('12.50');
  });
  it('names a split compactly', () => {
    const label = (id?: string) => ({ a: 'Groceries', b: 'Shopping', c: 'Fun' })[id as 'a'];
    expect(splitTag([{ bucket: 'a' }, { bucket: 'b' }], label)).toBe('Groceries + Shopping');
    expect(splitTag([{ bucket: 'a' }, { bucket: 'b' }, { bucket: 'c' }], label)).toBe('3 buckets');
  });
});
