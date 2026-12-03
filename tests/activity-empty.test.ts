import { emptyState } from '@/application/activity-empty';
import { bucketFilter } from '@/application/activity-filter';

const base = { totalCount: 10, filter: 'ALL' as const, narrowed: false, query: '' };

describe('activity empty states', () => {
  it('guides a first-time user to sync and check their banks', () => {
    expect(emptyState({ ...base, totalCount: 0 })).toMatchObject({ title: 'No transactions yet', actions: ['sync', 'banks'] });
  });

  it('says so, and how to widen, when the period, account or search matched nothing', () => {
    expect(emptyState({ ...base, narrowed: true })).toMatchObject({ title: 'No transactions match', actions: ['reset'], text: 'Try another time period or account.' });
    expect(emptyState({ ...base, narrowed: true, query: 'cafe' }).text).toMatch(/fewer words/);
  });

  it('treats an empty Unsorted list as good news', () => {
    expect(emptyState({ ...base, filter: 'UNSORTED' })).toMatchObject({ title: 'Everything is sorted', positive: true });
  });

  it('points an empty Salary list at the salary settings', () => {
    expect(emptyState({ ...base, filter: 'SALARY' }).actions).toEqual(['salary', 'reset']);
  });

  it('explains each other filter and names an empty bucket', () => {
    for (const f of ['SPLITS', 'INTERNAL', 'INCOME', 'SPENT'] as const) expect(emptyState({ ...base, filter: f }).title.length).toBeGreaterThan(0);
    expect(emptyState({ ...base, filter: bucketFilter('NEEDS'), bucketLabel: 'Needs' }).title).toBe('Nothing in Needs yet');
  });

  it('prefers "widen it" over the filter\'s own message when something else is narrowing the list', () => {
    expect(emptyState({ ...base, filter: 'SALARY', narrowed: true }).title).toBe('No transactions match');
  });
});
