import { Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { BudgetPlan, planCycle } from './pay-cycle';
import { AppSettings } from './settings';

/** The plan Home shows, built from the user's settings: the one place that knows which settings feed it. */
export function planFromSettings(txs: readonly Transaction[], settings: AppSettings, opts: { now?: Date; balance?: Santim } = {}): BudgetPlan {
  return planCycle(txs, {
    buckets: settings.buckets,
    base: settings.budgetBase,
    period: settings.budgetPeriod,
    now: opts.now,
    balance: opts.balance,
    savingsFromSalaryOnly: settings.savingsFromSalaryOnly,
    payWindow: settings.payday,
    bills: settings.bills,
    billsPaid: settings.billsPaid,
    equbs: settings.equbs,
    equbPaid: settings.equbPaid,
    equbMissed: settings.equbMissed,
    bucketMoves: settings.bucketMoves,
    monthlyPayees: settings.monthlyPayees,
    goals: settings.goals,
    goalDeposits: settings.goalDeposits,
  });
}
