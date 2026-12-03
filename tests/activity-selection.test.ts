import { filterTag, matchesFilter, tagFilter } from '@/application/activity-filter';
import { emptyState } from '@/application/activity-empty';
import { buildActivityView } from '@/application/activity-view';
import { assignedMessage, selectedOf, splitForBucket, toggleId } from '@/application/activity-selection';
import { resolveRange } from '@/application/date-ranges';
import { Transaction } from '@/domain/transaction';

const tx = (id: string, o: Partial<Transaction> = {}): Transaction =>
  ({ id, direction: 'DEBIT', amount: 10_000, counterparty: 'Shop', occurredAt: new Date(2026, 9, 3, 12), isInternal: false, provider: 'CBE', ...o }) as Transaction;

describe('bulk selection helpers', () => {
  it('leaves out credits and own-account moves when choosing a bucket, and counts them', () => {
    const list = [tx('a'), tx('b', { direction: 'CREDIT' }), tx('c', { isInternal: true }), tx('d')];
    const { eligible, skipped } = splitForBucket(list);
    expect(eligible.map((t) => t.id)).toEqual(['a', 'd']);
    expect(skipped).toBe(2);
  });

  it('toggles without changing the old set and drops vanished ids', () => {
    const one = new Set(['a']);
    const two = toggleId(one, 'b');
    expect([...one]).toEqual(['a']);
    expect([...toggleId(two, 'a')]).toEqual(['b']);
    expect(selectedOf([tx('a'), tx('b')], new Set(['b', 'gone'])).map((t) => t.id)).toEqual(['b']);
  });

  it('words the confirmation', () => {
    expect(assignedMessage(1, 0, 'Needs')).toBe('1 payment in Needs');
    expect(assignedMessage(3, 2, 'Needs')).toBe('3 payments in Needs, 2 skipped');
    expect(assignedMessage(2, 0, null)).toBe('2 payments back to automatic');
  });
});

describe('tag filter', () => {
  it('encodes, decodes and matches a tag', () => {
    expect(filterTag(tagFilter('wedding'))).toBe('wedding');
    expect(filterTag('UNSORTED')).toBeUndefined();
    expect(matchesFilter(tx('a', { tags: ['wedding'] }), tagFilter('wedding'))).toBe(true);
    expect(matchesFilter(tx('a'), tagFilter('wedding'))).toBe(false);
  });

  it('explains an empty tag filter', () => {
    expect(emptyState({ totalCount: 3, filter: tagFilter('gift'), narrowed: false, query: '' })).toMatchObject({ icon: 'tag', title: 'Nothing tagged #gift', actions: ['reset'] });
  });

  it('search finds notes and tags, "#wedding" included', () => {
    const list = [tx('a', { tags: ['wedding'] }), tx('b', { note: 'Lunch for mum' }), tx('c')];
    const run = (query: string, filter = 'ALL' as const) =>
      buildActivityView(list, { filter, range: resolveRange('ALL', new Date(2026, 9, 10), {}), accountKey: 'ALL', query, sort: 'NEWEST', bucketLabel: () => undefined, providerLabel: (p) => p }).sections.flatMap((s) => s.data.map((t) => t.id));
    expect(run('#wedding')).toEqual(['a']);
    expect(run('mum')).toEqual(['b']);
    expect(run('lunch mum')).toEqual(['b']);
  });
});
