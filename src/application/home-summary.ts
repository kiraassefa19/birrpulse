import { SAVINGS_BUCKET_ID } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { spendingOf } from './splits';
import { BucketStatus } from './analytics/analytics-service';
import { BillOccurrence } from './bills';
import { startOfDay } from './date-ranges';

const DAY = 24 * 60 * 60 * 1000;

/** Spending for each of the last `days` days ending today, oldest first. Transfers between your own accounts are left out. */
export function lastDaysSpend(txs: readonly Transaction[], now: Date, days = 7): Santim[] {
  const today = startOfDay(now).getTime();
  const out = new Array<Santim>(days).fill(0);
  for (const t of txs) {
    if (spendingOf(t) <= 0) continue;
    const ago = Math.round((today - startOfDay(t.occurredAt).getTime()) / DAY);
    if (ago >= 0 && ago < days) out[days - 1 - ago]! += spendingOf(t);
  }
  return out;
}

export interface WeekChange {
  thisWeek: Santim;
  lastWeek: Santim;
  /** Fractional change, or null when last week had no spending to compare with. */
  change: number | null;
}

/** The last 7 days against the 7 before. */
export function weekChange(txs: readonly Transaction[], now: Date): WeekChange {
  const fortnight = lastDaysSpend(txs, now, 14);
  const lastWeek = fortnight.slice(0, 7).reduce((s, v) => s + v, 0);
  const thisWeek = fortnight.slice(7).reduce((s, v) => s + v, 0);
  return { thisWeek, lastWeek, change: lastWeek > 0 ? (thisWeek - lastWeek) / lastWeek : null };
}

export type AttentionTarget = { kind: 'unsorted' } | { kind: 'bills' } | { kind: 'bucket'; id: string };

export interface AttentionItem {
  id: string;
  tone: 'bad' | 'warn';
  icon: 'alert' | 'clock' | 'tag' | 'calendar';
  text: string;
  target: AttentionTarget;
}

/**
 * The few things on Home worth a tap right now, most urgent first: bills that look unpaid or are due, buckets over
 * their limit, and payments with no bucket. At most `max`, so it never turns into a to-do list.
 */
export function homeAttention(input: { unsorted: number; bills: readonly BillOccurrence[]; buckets: readonly BucketStatus[] }, max = 3): AttentionItem[] {
  const items: AttentionItem[] = [];

  const overdue = input.bills.filter((o) => o.state === 'OVERDUE');
  if (overdue.length > 0) {
    items.push({ id: 'bills-overdue', tone: 'bad', icon: 'alert', text: overdue.length === 1 ? `${overdue[0]!.bill.name} may be unpaid` : `${overdue.length} bills may be unpaid`, target: { kind: 'bills' } });
  }
  const due = input.bills.filter((o) => o.state === 'DUE');
  if (due.length > 0) {
    items.push({ id: 'bills-due', tone: 'warn', icon: 'calendar', text: due.length === 1 ? `${due[0]!.bill.name} is due now` : `${due.length} bills are due now`, target: { kind: 'bills' } });
  }

  for (const b of input.buckets.filter((x) => x.id !== SAVINGS_BUCKET_ID && x.overspent && x.allocated > 0).slice(0, 2)) {
    items.push({ id: `over-${b.id}`, tone: 'bad', icon: 'alert', text: `${b.label} is over its limit`, target: { kind: 'bucket', id: b.id } });
  }

  if (input.unsorted > 0) {
    items.push({ id: 'unsorted', tone: 'warn', icon: 'tag', text: `${input.unsorted} payment${input.unsorted === 1 ? '' : 's'} need a bucket`, target: { kind: 'unsorted' } });
  }

  const order = { bad: 0, warn: 1 } as const;
  return items.map((x, i) => ({ x, i })).sort((a, b) => order[a.x.tone] - order[b.x.tone] || a.i - b.i).map((e) => e.x).slice(0, max);
}
