import { Santim } from '@/domain/money';

/**
 * Everything the plan treats as a fixed cost this period, in one list: monthly buckets (rent, utilities), bills,
 * equb contributions, payments marked as monthly, and the monthly share of yearly costs. The plan builds this as it
 * works out the daily figure, so the list always adds up to exactly what was taken out of day-to-day money.
 */
export type CommitmentKind = 'BUCKET' | 'BILL' | 'EQUB' | 'MONTHLY' | 'GOAL';
export type CommitmentState = 'PAID' | 'PART' | 'DUE' | 'LATE' | 'UPCOMING';

export interface Commitment {
  id: string;
  kind: CommitmentKind;
  name: string;
  /** What is set aside for it this period. */
  amount: Santim;
  /** How much of it has been paid; never more than `amount`... except a bucket that went over, where amount grows to match. */
  paid: Santim;
  state: CommitmentState;
  due?: Date;
  /** One short line of context, such as "usual amount" or "2 of 4 rounds". */
  note?: string;
}

const ORDER: Record<CommitmentState, number> = { LATE: 0, DUE: 1, PART: 2, UPCOMING: 3, PAID: 4 };

/** Late first, then due, part paid, coming up and paid last; within each, the soonest due and then by name. */
export const sortCommitments = (items: readonly Commitment[]): Commitment[] =>
  [...items].sort((a, b) => ORDER[a.state] - ORDER[b.state] || (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity) || a.name.localeCompare(b.name));

export interface CommitmentsSummary {
  total: Santim;
  paid: Santim;
  /** Still to pay this period. */
  toPay: Santim;
  lateCount: number;
}

export function summarizeCommitments(items: readonly Commitment[]): CommitmentsSummary {
  const total = items.reduce((s, c) => s + c.amount, 0);
  const paid = items.reduce((s, c) => s + Math.min(c.paid, c.amount), 0);
  return { total, paid, toPay: Math.max(0, total - paid), lateCount: items.filter((c) => c.state === 'LATE').length };
}

/** The share of a commitment that is paid, 0 to 1. */
export const commitmentProgress = (c: Pick<Commitment, 'amount' | 'paid'>): number => (c.amount > 0 ? Math.min(1, c.paid / c.amount) : 0);
