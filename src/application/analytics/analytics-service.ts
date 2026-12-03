import { allocatedFor, BucketConfig, bucketIcon, BucketIcon, bucketMode, BucketMove, isFixedBucket, BucketId, DEFAULT_BUCKETS, SAVINGS_BUCKET_ID, validateBuckets } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { bucketParts, savingOf, spendingOf } from '../splits';
import { netAmount, Transaction } from '@/domain/transaction';

export interface BucketStatus {
  id: BucketId;
  label: string;
  color: string;
  icon: BucketIcon;
  allocated: Santim;
  /** The limit as a percentage of the budget base, however it was set. 0 when the base is not known yet. */
  sharePct: number;
  spent: Santim;
  /** Money moved into savings; only the SAVINGS bucket receives it. */
  saved: Santim;
  remaining: Santim;
  overspent: boolean;
  /** Paid once a month (rent, utilities): judged as paid or not rather than by pace. */
  fixed: boolean;
  /** Money moved into (positive) or out of (negative) this bucket for this period; already included in `allocated`. */
  moved: Santim;
  /** Last period's unspent money added to this limit (already included in `allocated`), for rollover buckets. */
  carried: Santim;
}

export type BudgetBase = 'ALL' | 'SALARY';

export interface PeriodSummary {
  income: Santim;
  /** The part of income that is salary. */
  salaryIncome: Santim;
  /** What the bucket percentages were applied to: all income, or salary only. */
  budgetBase: Santim;
  /**
   * The base is last period's, because this period's salary has not arrived yet. Without this, a salary paid on the
   * 25th would leave every bucket at zero, and everything "over budget", for most of the month.
   */
  baseEstimated: boolean;
  expenses: Santim;
  net: Santim;
  internalVolume: Santim;
  /** Outgoing transfers the user marked as moving money into savings. */
  savedToSavings: Santim;
  /** Payments that put money aside: equb contributions and payments filed under Savings. */
  savedByPayments: Santim;
  /** Everything set aside in the period: transfers to savings plus saving payments. Not part of `expenses`. */
  saved: Santim;
  /** Paybacks from others applied to expenses in this period. */
  paidBack: Santim;
  buckets: BucketStatus[];
  /** Spend with no bucket assigned yet; surface in UI for user categorisation. */
  uncategorizedSpend: Santim;
}

/** Pure functions over transactions; no I/O so they are trivially testable. */
export function summarizePeriod(
  txs: readonly Transaction[],
  from: Date,
  to: Date,
  buckets: readonly BucketConfig[] = DEFAULT_BUCKETS,
  base: BudgetBase = 'ALL',
  savingsFromSalaryOnly = true,
  /**
   * Start of the previous period, which ends at `from`. Rollover buckets carry what was left there into this one, and
   * until this period's salary arrives its limits are based on that period's income.
   */
  carryFrom?: Date,
  /** Money the user moved between buckets; only moves for the period starting at `from` apply. */
  moves: readonly BucketMove[] = [],
): PeriodSummary {
  validateBuckets(buckets);
  const rolls = (b: BucketConfig) => !!b.rollover && b.id !== SAVINGS_BUCKET_ID;
  // One period back only, so an old windfall doesn't pile up month after month.
  const before = carryFrom && carryFrom < from ? summarizePeriod(txs, carryFrom, from, buckets, base, savingsFromSalaryOnly) : undefined;
  const inRange = txs.filter((t) => t.occurredAt >= from && t.occurredAt < to);
  const external = inRange.filter((t) => !t.isInternal);

  const income = sum(external.filter((t) => t.direction === 'CREDIT'));
  const salaryIncome = sum(external.filter((t) => t.direction === 'CREDIT' && t.isSalary));
  // An equb payout is the member's own pot coming back: counting it would inflate every bucket in the month it lands.
  const actualBase = base === 'SALARY' ? salaryIncome : income - sum(external.filter((t) => t.direction === 'CREDIT' && t.equbPayout));
  // People live on the last salary until the next one comes, so plan with it rather than with nothing.
  const baseEstimated = !!before && salaryIncome === 0 && (before.salaryIncome > 0 || actualBase === 0) && before.budgetBase > actualBase;
  const budgetBase = baseEstimated ? before!.budgetBase : actualBase;
  const salaryBase = baseEstimated ? before!.salaryIncome : salaryIncome;
  const periodKey = dayKey(from);
  const movedFor = (id: BucketId) => moves.filter((m) => m.period === periodKey).reduce((s, m) => s + (m.to === id ? m.amount : 0) - (m.from === id ? m.amount : 0), 0);
  const debits = external.filter((t) => t.direction === 'DEBIT');
  // Spending is what was spent. Equb contributions and payments filed under Savings are saving, counted on their own.
  const expenses = debits.reduce((s, t) => s + spendingOf(t), 0);
  const savedByPayments = debits.reduce((s, t) => s + savingOf(t), 0);
  // Internal transfers count once (debit leg) so volume isn't double counted.
  const internalVolume = sum(inRange.filter((t) => t.isInternal && t.direction === 'DEBIT'));

  const savedToSavings = sum(inRange.filter((t) => t.isInternal && t.transferKind === 'SAVINGS' && t.direction === 'DEBIT'));

  const statuses = buckets.map<BucketStatus>((b) => {
    // The savings share is worked out from salary, so a gift, a payback or a friend's transfer never grows it automatically.
    const fromSalary = savingsFromSalaryOnly && base === 'ALL' && salaryBase > 0 && b.id === SAVINGS_BUCKET_ID && bucketMode(b) === 'PERCENT';
    const own = fromSalary ? Math.round(salaryBase * b.share) : allocatedFor(b, budgetBase);
    const carried = rolls(b) ? Math.max(0, before?.buckets.find((x) => x.id === b.id)?.remaining ?? 0) : 0;
    const moved = movedFor(b.id);
    // Not clamped at zero: a move only shifts money between buckets, so the plan's total must stay the same.
    const allocated = own + carried + moved;
    const spent = debits.reduce((s, t) => s + bucketParts(t).filter((p) => p.bucket === b.id).reduce((x, p) => x + p.amount, 0), 0);
    const saved = b.id === SAVINGS_BUCKET_ID ? savedToSavings : 0;
    return {
      id: b.id, label: b.label, color: b.color, icon: bucketIcon(b), allocated, carried, moved, fixed: isFixedBucket(b), sharePct: budgetBase > 0 ? (own / budgetBase) * 100 : 0, spent, saved,
      remaining: allocated - spent - saved,
      // Putting aside more than planned is good news for the savings bucket.
      overspent: b.id !== SAVINGS_BUCKET_ID && spent > allocated,
    };
  });

  return {
    income,
    salaryIncome,
    budgetBase,
    baseEstimated,
    expenses,
    net: income - expenses,
    internalVolume,
    savedToSavings,
    savedByPayments,
    saved: savedToSavings + savedByPayments,
    paidBack: inRange.reduce((s, t) => s + (t.direction === 'CREDIT' ? t.paybackApplied ?? 0 : 0), 0),
    buckets: statuses,
    uncategorizedSpend: debits.reduce((s, t) => s + (t.equb ? 0 : bucketParts(t).filter((p) => !p.bucket).reduce((x, p) => x + p.amount, 0)), 0),
  };
}

/** A day as YYYY-MM-DD, the key bucket moves are stored under. */
export const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Net of paybacks, so a shared lunch counts as only your own share. */
const sum = (txs: readonly Transaction[]): Santim => txs.reduce((s, t) => s + netAmount(t), 0);
