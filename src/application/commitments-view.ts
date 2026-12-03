import { Commitment, CommitmentKind, CommitmentState } from './commitments';
import { startOfDay } from './date-ranges';
import { shortDay } from './equb-view';

export interface CommitmentGroup {
  key: 'attention' | 'coming' | 'paid';
  title: string;
  items: Commitment[];
}

const GROUP_OF: Record<CommitmentState, CommitmentGroup['key']> = { LATE: 'attention', DUE: 'attention', UPCOMING: 'coming', PART: 'coming', PAID: 'paid' };
const TITLES: Record<CommitmentGroup['key'], string> = { attention: 'Needs attention', coming: 'Coming up', paid: 'Paid' };

/** The list in three groups, in the order the plan already sorted it; empty groups are left out. */
export function groupCommitments(items: readonly Commitment[]): CommitmentGroup[] {
  return (['attention', 'coming', 'paid'] as const)
    .map((key) => ({ key, title: TITLES[key], items: items.filter((c) => GROUP_OF[c.state] === key) }))
    .filter((g) => g.items.length > 0);
}

/** "Late since 3 Nov", "Due today", "Due 12 Nov", "Paid". Nothing when there is no day (a bucket). */
export function commitmentDueLabel(c: Pick<Commitment, 'state' | 'due'>, now: Date = new Date()): string | undefined {
  if (c.state === 'PAID') return 'Paid';
  if (!c.due) return undefined;
  const days = Math.round((startOfDay(c.due).getTime() - startOfDay(now).getTime()) / 86_400_000);
  if (c.state === 'LATE' || days < 0) return `Late since ${shortDay(c.due, now)}`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due ${shortDay(c.due, now)}`;
}

/** Where a commitment is managed; a monthly payment has no page of its own (it is marked from a payment's details). */
export const COMMITMENT_PAGE: Record<CommitmentKind, 'bills' | 'equb' | 'goals' | 'buckets' | undefined> = { BILL: 'bills', EQUB: 'equb', GOAL: 'goals', BUCKET: 'buckets', MONTHLY: undefined };
