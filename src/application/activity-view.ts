import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { savingOf, spendingOf } from './splits';
import { accountKeyOf } from './accounts';
import { matchesAnnotation } from './annotations';
import { dayLabel, EQUB_FILTER, Filter, FILTERS, matchesFilter } from './activity-filter';
import { matchesAmount } from './activity-amount';
import { DateRange, inRange } from './date-ranges';

export type SortKey = 'NEWEST' | 'OLDEST' | 'LARGEST';

export const SORTS: ReadonlyArray<{ key: SortKey; label: string; hint: string }> = [
  { key: 'NEWEST', label: 'Newest first', hint: 'Grouped by day' },
  { key: 'OLDEST', label: 'Oldest first', hint: 'Grouped by day' },
  { key: 'LARGEST', label: 'Largest first', hint: 'Biggest amounts at the top' },
];

export interface ActivitySection {
  title: string;
  data: Transaction[];
  /** Money out and in on that day, internal transfers and equb payouts left out (see `counts`). */
  spent: Santim;
  /** Set aside (equb, Savings): kept apart from `spent`. */
  saved: Santim;
  income: Santim;
}

export interface ActivityView {
  sections: ActivitySection[];
  income: Santim;
  spent: Santim;
  /** Set aside (equb, Savings): kept apart from `spent`. */
  saved: Santim;
  count: number;
  /** How many transactions each filter would show, given the time period, account and search (not the filter itself). Includes EQUB. */
  counts: Record<string, number>;
}

export interface ActivityQuery {
  filter: Filter;
  range: DateRange;
  accountKey: string;
  query: string;
  /** Only payments whose net amount is at least / at most this much (santim). */
  min?: Santim;
  max?: Santim;
  sort: SortKey;
  /** Names the search can match besides the payee. */
  bucketLabel: (id?: string) => string | undefined;
  providerLabel: (id: string) => string;
  /** The user's name for an equb, so searching "office equb" finds its contributions. */
  equbName?: (id: string) => string | undefined;
  now?: Date;
}

/**
 * Every word typed must be found somewhere in the transaction: payee, reference, bank, bucket name, your note or tags, the other side's
 * account digits, the equb's name, or the amount ("500", "1,250.50"). So "cafe needs" finds a café payment in the Needs bucket.
 */
export function matchesQuery(t: Transaction, query: string, lookups: Pick<ActivityQuery, 'bucketLabel' | 'providerLabel' | 'equbName'>): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const birr = netAmount(t) / 100;
  const haystack = ([
    t.counterparty, t.reference, t.provider, lookups.providerLabel(t.provider), t.counterpartyBank, t.counterpartyAccount, lookups.bucketLabel(t.bucket),
    t.isSalary ? 'salary' : undefined, t.isInternal ? 'transfer own' : undefined,
    t.equb || t.equbPayout ? `equb ${t.equbPayout ? 'payout' : 'contribution'}` : undefined, t.equb ? lookups.equbName?.(t.equb) : undefined,
    birr.toFixed(2), String(birr), birr.toLocaleString('en-US', { minimumFractionDigits: 2 }),
  ].filter(Boolean).join(' ').toLowerCase()).replace(/,/g, '');
  // A note or tag also counts, so "#wedding" finds the tag and "mum" finds a note.
  return words.every((w) => haystack.includes(w.replace(/,/g, '')) || matchesAnnotation(t, w));
}

/** Whether a transaction counts toward money in or out: not a move between own accounts, and not an equb pot coming back. */
const counted = (t: Transaction): boolean => !t.isInternal && !t.equbPayout;

/** Filters, searches, sorts and groups transactions for the Activity list, with the totals and filter counts it shows. */
export function buildActivityView(txs: readonly Transaction[], q: ActivityQuery): ActivityView {
  const now = q.now ?? new Date();
  const all = [...FILTERS, EQUB_FILTER];
  const counts: Record<string, number> = Object.fromEntries(all.map((f) => [f.key, 0]));
  const kept: Transaction[] = [];
  let income = 0;
  let spent = 0;
  let saved = 0;

  for (const t of txs) {
    if (!inRange(t.occurredAt, q.range)) continue;
    if (q.accountKey !== 'ALL' && accountKeyOf(t) !== q.accountKey) continue;
    if (!matchesQuery(t, q.query, q)) continue;
    if (!matchesAmount(t, q.min, q.max)) continue;
    for (const f of all) if (matchesFilter(t, f.key)) counts[f.key]!++;
    if (!matchesFilter(t, q.filter)) continue;
    kept.push(t);
    if (counted(t)) t.direction === 'CREDIT' ? (income += netAmount(t)) : (spent += spendingOf(t));
    if (!t.isInternal && t.direction === 'DEBIT') saved += savingOf(t);
  }

  const byTime = (a: Transaction, b: Transaction) => b.occurredAt.getTime() - a.occurredAt.getTime();
  if (q.sort === 'LARGEST') {
    const data = [...kept].sort((a, b) => netAmount(b) - netAmount(a) || byTime(a, b));
    return { sections: data.length ? [{ title: 'Largest first', data, spent, saved: data.reduce((n, t) => n + (t.isInternal ? 0 : savingOf(t)), 0), income }] : [], income, spent, saved, count: kept.length, counts };
  }

  const ordered = [...kept].sort(q.sort === 'OLDEST' ? (a, b) => byTime(b, a) : byTime);
  return { sections: groupByDay(ordered, now), income, spent, saved, count: kept.length, counts };
}

/** Groups transactions that are already in the order wanted into days, each with that day's money out and in. */
export function groupByDay(ordered: readonly Transaction[], now: Date = new Date()): ActivitySection[] {
  const groups = new Map<string, ActivitySection>();
  for (const t of ordered) {
    const title = dayLabel(t.occurredAt, now);
    let g = groups.get(title);
    if (!g) groups.set(title, (g = { title, data: [], spent: 0, saved: 0, income: 0 }));
    g.data.push(t);
    if (counted(t)) t.direction === 'CREDIT' ? (g.income += netAmount(t)) : (g.spent += spendingOf(t));
    if (!t.isInternal && t.direction === 'DEBIT') g.saved += savingOf(t);
  }
  return [...groups.values()];
}

export interface RecentActivity {
  sections: ActivitySection[];
  /** Transactions shown, and how many there are in all. */
  shown: number;
  total: number;
  /** Today's payments and what they came to, for the card's one-line summary. */
  todayCount: number;
  todaySpent: Santim;
}

/** The latest `limit` transactions (newest first) grouped by day, with what is left to see and today's spending. */
export function recentActivity(txs: readonly Transaction[], limit = 6, now: Date = new Date()): RecentActivity {
  const newest = [...txs].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
  const top = newest.slice(0, limit);
  const today = newest.filter((t) => dayLabel(t.occurredAt, now) === 'Today' && spendingOf(t) > 0);
  return { sections: groupByDay(top, now), shown: top.length, total: newest.length, todayCount: today.length, todaySpent: today.reduce((s, t) => s + spendingOf(t), 0) };
}
