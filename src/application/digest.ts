import { Santim } from '@/domain/money';
import { moneyFlow } from './analytics/history';
import { dayKey } from './analytics/analytics-service';
import type { BudgetPlan } from './pay-cycle';
import type { NotificationLedgerStore, Notifier } from './ports';
import { startOfDay } from './date-ranges';
import { Transaction } from '@/domain/transaction';

/**
 * A short summary at the end of the day or the week, so the person does not have to open the app to know where they
 * stand. Sent once per day (or per week, on Sunday evening) from the first check after the chosen hour.
 */
export type DigestKind = 'OFF' | 'DAILY' | 'WEEKLY';

/** The id of the digest that is due now, or undefined when none is: not the right hour, not Sunday for a weekly one. */
export function digestSlot(kind: DigestKind, hour: number, now: Date): string | undefined {
  if (kind === 'OFF' || now.getHours() < hour) return undefined;
  if (kind === 'DAILY') return `digest:day:${dayKey(now)}`;
  return now.getDay() === 0 ? `digest:week:${dayKey(now)}` : undefined;
}

const change = (cur: number, prev: number): string | undefined => {
  if (prev <= 0) return undefined;
  const pct = Math.round(((cur - prev) / prev) * 100);
  return pct === 0 ? 'about the same as last week' : `${Math.abs(pct)}% ${pct < 0 ? 'less' : 'more'} than last week`;
};

export function buildDigest(kind: Exclude<DigestKind, 'OFF'>, plan: BudgetPlan, txs: readonly Transaction[], now: Date, money: (s: Santim) => string): { title: string; body: string } {
  const unit = plan.cycle.source === 'SALARY' ? 'cycle' : 'month';
  const attention = plan.commitments.filter((c) => c.state === 'LATE' || c.state === 'DUE').length;
  const tail = attention > 0 ? ` ${attention} fixed cost${attention === 1 ? ' is' : 's are'} due.` : '';
  if (kind === 'DAILY') {
    const days = plan.cycle.daysLeft;
    const flexibleLeft = Math.max(0, plan.flexibleBudget - plan.flexibleSpent);
    const tomorrow = days > 1 ? Math.round(flexibleLeft / (days - 1)) : 0;
    const n = plan.todayItems.length;
    return {
      title: n === 0 ? 'Nothing spent today' : `Today you spent ${money(plan.spentToday)}`,
      body: `${n === 0 ? 'A quiet day. ' : `${n} payment${n === 1 ? '' : 's'}. `}${days > 1 ? `About ${money(tomorrow)} a day for the rest of the ${unit}.` : `The ${unit} ends tomorrow.`}${tail}`,
    };
  }
  // Monday to Sunday, the week that is ending, against the one before.
  const today = startOfDay(now);
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const thisWeek = moneyFlow(txs, monday, end).spent;
  const lastWeek = moneyFlow(txs, new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7), monday).spent;
  const versus = change(thisWeek, lastWeek);
  return {
    title: `This week you spent ${money(thisWeek)}`,
    body: `${versus ? `That is ${versus}. ` : ''}About ${money(plan.dailyAllowance)} a day is safe for next week.${tail}`,
  };
}

/** Sends the digest if one is due and has not gone out yet. Quiet until the ledger is set up, so a first run never sends one. */
export async function notifyDigest(kind: DigestKind, hour: number, plan: BudgetPlan, txs: readonly Transaction[], now: Date, money: (s: Santim) => string, ledger: NotificationLedgerStore, notifier: Notifier, options: { silent?: boolean } = {}): Promise<boolean> {
  const id = digestSlot(kind, hour, now);
  if (!id || kind === 'OFF') return false;
  const state = await ledger.load();
  if (!state.initialized || state.ids.includes(id)) return false;
  if (!options.silent) await notifier.notify(buildDigest(kind, plan, txs, now, money));
  await ledger.save({ ...state, ids: [...state.ids, id].slice(-1000) });
  return !options.silent;
}
