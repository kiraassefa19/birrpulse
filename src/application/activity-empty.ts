import { Filter, filterBucketId, filterTag } from './activity-filter';

export type EmptyAction = 'sync' | 'banks' | 'salary' | 'reset';

export interface EmptyState {
  icon: 'message' | 'search' | 'check' | 'undo' | 'briefcase' | 'swap' | 'arrowDown' | 'arrowUp' | 'tag' | 'piggy';
  title: string;
  text: string;
  /** Good news (nothing left to do) rather than a dead end. */
  positive?: boolean;
  /** Buttons that help, best first. */
  actions: EmptyAction[];
}

/**
 * What the Activity list says when it has nothing to show, depending on why: no messages read yet, a filter that
 * simply has nothing in it (and what to do about that), or a search and period that match nothing. `narrowed` is true
 * when a time period, account or search is also active, since then the fix is to widen them.
 */
export function emptyState(input: { totalCount: number; filter: Filter; narrowed: boolean; query: string; bucketLabel?: string; amount?: boolean }): EmptyState {
  const { totalCount, filter, narrowed, query, bucketLabel, amount } = input;

  if (totalCount === 0) {
    return { icon: 'message', title: 'No transactions yet', text: 'BirrPulse reads your bank messages. Pull down to sync, or check that your banks are switched on.', actions: ['sync', 'banks'] };
  }

  if (narrowed) {
    return {
      icon: 'search',
      title: 'No transactions match',
      text: query.trim() !== '' ? 'Try fewer words, or search an amount like 500.' : amount ? 'Try another time period, account or amount.' : 'Try another time period or account.',
      actions: ['reset'],
    };
  }

  const tag = filterTag(filter);
  if (tag) return { icon: 'tag', title: `Nothing tagged #${tag}`, text: 'Open a payment and add the tag in "Note & tags" and it appears here.', actions: ['reset'] };

  const bucket = filterBucketId(filter);
  if (bucket) return { icon: 'tag', title: `Nothing in ${bucketLabel ?? 'this bucket'} yet`, text: 'Payments you put in this bucket appear here.', actions: ['reset'] };

  switch (filter) {
    case 'UNSORTED': return { icon: 'check', title: 'Everything is sorted', text: 'Every payment has a bucket.', positive: true, actions: ['reset'] };
    case 'SALARY': return { icon: 'briefcase', title: 'No salary recognised yet', text: 'Name who pays your salary in Settings and it will show here.', actions: ['salary', 'reset'] };
    case 'SPLITS': return { icon: 'undo', title: 'No split payments', text: 'When friends pay you back, link their payment to the expense and it appears here.', actions: ['reset'] };
    case 'EQUB': return { icon: 'piggy', title: 'No equb payments here', text: 'Contributions and payouts of the equbs you set up in Settings appear here.', actions: ['reset'] };
    case 'INTERNAL': return { icon: 'swap', title: 'No moves between your accounts', text: 'Money you move between your own accounts shows up here.', actions: ['reset'] };
    case 'INCOME': return { icon: 'arrowDown', title: 'No money in', text: 'Deposits and salary appear here.', actions: ['reset'] };
    case 'SPENT': return { icon: 'arrowUp', title: 'No spending', text: 'Payments you make appear here.', actions: ['reset'] };
    default: return { icon: 'search', title: 'No transactions match', text: 'Try another filter.', actions: ['reset'] };
  }
}
