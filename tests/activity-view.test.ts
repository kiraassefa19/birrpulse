import { buildActivityView, matchesQuery, SortKey } from '@/application/activity-view';
import { resolveRange } from '@/application/date-ranges';
import { Filter } from '@/application/activity-filter';
import { Transaction } from '@/domain/transaction';

const NOW = new Date(2026, 9, 3, 15);
let n = 0;
const tx = (o: Partial<Transaction> & { at: Date }): Transaction => {
  const { at, ...rest } = o;
  return { id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 10_000, occurredAt: at, sourceSmsId: 'x', isInternal: false, ...rest };
};
const lookups = { bucketLabel: (id?: string) => ({ NEEDS: 'Needs', WANTS: 'Wants' } as Record<string, string>)[id ?? ''], providerLabel: (id: string) => (id === 'CBE' ? 'CBE' : id === 'TELEBIRR' ? 'telebirr' : id) };
const view = (txs: Transaction[], o: { filter?: Filter; query?: string; sort?: SortKey; accountKey?: string } = {}) =>
  buildActivityView(txs, { filter: o.filter ?? 'ALL', range: resolveRange('ALL', NOW, {}), accountKey: o.accountKey ?? 'ALL', query: o.query ?? '', sort: o.sort ?? 'NEWEST', now: NOW, ...lookups });

const data = () => [
  tx({ at: new Date(2026, 9, 3, 9), amount: 125_000, counterparty: 'Sheger Cafe', bucket: 'WANTS' }),
  tx({ at: new Date(2026, 9, 3, 12), amount: 50_000, direction: 'CREDIT', counterparty: 'ABEL', provider: 'TELEBIRR' }),
  tx({ at: new Date(2026, 9, 2, 10), amount: 30_000, counterparty: 'Landlord', bucket: 'NEEDS' }),
  tx({ at: new Date(2026, 9, 2, 8), amount: 9_000, counterparty: 'Tomoca' }),
  tx({ at: new Date(2026, 8, 20), amount: 400_000, direction: 'DEBIT', isInternal: true, counterparty: 'My savings' }),
];

describe('activity grouping and sorting', () => {
  it('groups by day, newest first, with each day\'s totals', () => {
    const v = view(data());
    expect(v.sections.map((s) => s.title)).toEqual(['Today', 'Yesterday', expect.any(String)]);
    expect(v.sections[0]).toMatchObject({ spent: 125_000, income: 50_000 });
    expect(v.sections[1]).toMatchObject({ spent: 39_000, income: 0 });
    expect(v.sections[0]!.data.map((t) => t.counterparty)).toEqual(['ABEL', 'Sheger Cafe']);
  });

  it('leaves own-account transfers out of the totals but still lists them', () => {
    const v = view(data());
    expect(v.count).toBe(5);
    expect(v.spent).toBe(125_000 + 30_000 + 9_000);
    expect(v.income).toBe(50_000);
  });

  it('can show oldest first, days and rows in order', () => {
    const v = view(data(), { sort: 'OLDEST' });
    expect(v.sections[0]!.data[0]!.counterparty).toBe('My savings');
    const last = v.sections[v.sections.length - 1]!;
    expect(last.title).toBe('Today');
    expect(last.data.map((t) => t.counterparty)).toEqual(['Sheger Cafe', 'ABEL']);
  });

  it('can show the largest first in one list', () => {
    const v = view(data(), { sort: 'LARGEST' });
    expect(v.sections).toHaveLength(1);
    expect(v.sections[0]!.title).toBe('Largest first');
    expect(v.sections[0]!.data.map((t) => t.counterparty)).toEqual(['My savings', 'Sheger Cafe', 'ABEL', 'Landlord', 'Tomoca']);
  });

  it('returns no sections when nothing matches', () => {
    expect(view(data(), { query: 'zzz' }).sections).toEqual([]);
  });
});

describe('activity search', () => {
  const [cafe, abel, landlord] = data();
  it('needs every word, across payee, bucket, bank and reference', () => {
    expect(matchesQuery(cafe!, 'cafe wants', lookups)).toBe(true);
    expect(matchesQuery(cafe!, 'cafe needs', lookups)).toBe(false);
    expect(matchesQuery(abel!, 'telebirr', lookups)).toBe(true);
    expect(matchesQuery(landlord!, 'cbe landlord', lookups)).toBe(true);
    expect(matchesQuery({ ...cafe!, reference: 'FT26275XYZ' }, 'ft26275', lookups)).toBe(true);
  });

  it('finds an amount, with or without commas and decimals', () => {
    expect(matchesQuery(cafe!, '1250', lookups)).toBe(true);
    expect(matchesQuery(cafe!, '1,250.00', lookups)).toBe(true);
    expect(matchesQuery(cafe!, '1250.00', lookups)).toBe(true);
    expect(matchesQuery(cafe!, '999', lookups)).toBe(false);
  });

  it('matches everything for an empty search', () => {
    expect(matchesQuery(cafe!, '   ', lookups)).toBe(true);
  });
});

describe('activity filter counts', () => {
  it('counts what each filter would show, ignoring the filter itself', () => {
    const v = view(data(), { filter: 'INCOME' });
    expect(v.count).toBe(1);
    expect(v.counts).toMatchObject({ ALL: 5, INCOME: 1, SPENT: 3, UNSORTED: 1, INTERNAL: 1 });
  });

  it('respects the search when counting', () => {
    expect(view(data(), { query: 'cafe' }).counts).toMatchObject({ ALL: 1, SPENT: 1, UNSORTED: 0 });
  });
});

describe('recent activity on Home', () => {
  const { recentActivity } = require('@/application/activity-view');
  it('takes the newest few, grouped by day, and says how many are left', () => {
    const r = recentActivity(data(), 3, NOW);
    expect(r).toMatchObject({ shown: 3, total: 5 });
    expect(r.sections.map((s: { title: string }) => s.title)).toEqual(['Today', 'Yesterday']);
    expect(r.sections[0].data).toHaveLength(2);
    expect(r.sections[1].data).toHaveLength(1);
  });

  it('sums today\'s payments, ignoring money in and own transfers', () => {
    const r = recentActivity([...data(), tx({ at: new Date(2026, 9, 3, 8), amount: 7_000, isInternal: true })], 6, NOW);
    expect(r).toMatchObject({ todayCount: 1, todaySpent: 125_000 });
  });

  it('handles nothing at all', () => {
    expect(recentActivity([], 6, NOW)).toEqual({ sections: [], shown: 0, total: 0, todayCount: 0, todaySpent: 0 });
  });
});
