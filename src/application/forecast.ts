import { Santim } from '@/domain/money';
import { startOfDay } from './date-ranges';
import { BudgetPlan, paydayOutlook, PayWindow } from './pay-cycle';
import { Transaction } from '@/domain/transaction';

/**
 * Where the balance is heading over the next couple of weeks: what is already promised (bills, equb contributions,
 * marked monthly payments), the salary when it is expected, and day-to-day spending at the usual rate. It is a
 * forecast, not a promise: salary comes late and spending varies, so the salary is marked as uncertain.
 */
export type ForecastKind = 'SALARY' | 'BILL' | 'EQUB' | 'MONTHLY';

export interface ForecastEvent {
  id: string;
  at: Date;
  kind: ForecastKind;
  name: string;
  /** Negative for money going out, positive for money coming in. */
  amount: Santim;
  /** False for money that may not come on the day (salary). */
  certain: boolean;
  /** More than one payment rolled into this row, such as ten days of a daily equb. */
  count?: number;
}

export interface ForecastDay {
  date: Date;
  /** The balance at the end of the day. */
  balance: Santim;
  events: ForecastEvent[];
}

export interface Forecast {
  /** The balance now. */
  start: Santim;
  days: ForecastDay[];
  /** Every payment and deposit, in date order. */
  events: ForecastEvent[];
  /** The same without the clutter: a daily equb is one row. What the "coming up" list shows. */
  highlights: ForecastEvent[];
  /** The day-to-day spending assumed for each day, in santim. */
  dailySpend: Santim;
  lowest: { date: Date; balance: Santim };
  /** The first day the balance would go below zero, if it does. */
  shortOn?: Date;
  horizon: number;
}

const DAY = 24 * 60 * 60 * 1000;
const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** The next salary, if one is expected: the latest day it could come, so the forecast is not rosier than it should be. */
export function expectedSalary(txs: readonly Transaction[], window: PayWindow | null, now: Date = new Date()): { at: Date; amount: Santim } | undefined {
  const outlook = paydayOutlook(txs, window, now);
  return outlook ? { at: startOfDay(outlook.to), amount: outlook.last.amount } : undefined;
}

/** The usual spending per day: what has actually been spent, or the daily allowance while there is too little history to judge. */
const dailyRate = (plan: BudgetPlan): Santim => (plan.cycle.dayNumber >= 4 && plan.avgDailySpend > 0 ? plan.avgDailySpend : plan.dailyAllowance);

export function forecast(plan: BudgetPlan, balance: Santim | undefined, now: Date = new Date(), opts: { days?: number; salary?: { at: Date; amount: Santim } } = {}): Forecast | undefined {
  if (balance === undefined) return undefined;
  const horizon = opts.days ?? 14;
  const today = startOfDay(now);
  const last = addDays(today, horizon);
  const events: ForecastEvent[] = [];
  const within = (d: Date) => d.getTime() >= today.getTime() && d.getTime() <= last.getTime();

  for (const o of plan.bills) {
    if (o.state === 'PAID') continue;
    const at = o.state === 'OVERDUE' || o.state === 'DUE' ? today : startOfDay(o.start);
    if (within(at)) events.push({ id: `bill:${o.bill.id}:${o.start.getTime()}`, at, kind: 'BILL', name: o.bill.name, amount: -o.bill.amount, certain: true });
  }
  for (const s of plan.equbs) {
    for (const r of s.rounds) {
      if (r.state === 'PAID') continue;
      const at = r.state === 'LATE' || r.state === 'DUE' ? today : startOfDay(r.due);
      if (within(at) && at.getTime() <= last.getTime()) events.push({ id: `equb:${s.equb.id}:${r.round}`, at, kind: 'EQUB', name: s.equb.name, amount: -s.equb.amount, certain: true });
    }
  }
  for (const m of plan.monthlyItems) {
    if (m.paid) continue;
    // Usually paid on the same day each month: the next time that day comes round, or today if it has already passed unpaid.
    const thisMonth = new Date(today.getFullYear(), today.getMonth(), Math.min(m.day, new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()));
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, Math.min(m.day, new Date(today.getFullYear(), today.getMonth() + 2, 0).getDate()));
    const at = thisMonth.getTime() >= today.getTime() ? thisMonth : plan.cycle.start <= today && thisMonth.getTime() >= plan.cycle.start.getTime() ? today : nextMonth;
    if (within(at)) events.push({ id: `monthly:${m.key}`, at, kind: 'MONTHLY', name: m.name, amount: -m.amount, certain: false });
  }
  if (opts.salary && within(startOfDay(opts.salary.at))) {
    events.push({ id: 'salary', at: startOfDay(opts.salary.at), kind: 'SALARY', name: 'Salary', amount: opts.salary.amount, certain: false });
  }
  events.sort((a, b) => a.at.getTime() - b.at.getTime() || a.amount - b.amount);

  const rate = dailyRate(plan);
  const days: ForecastDay[] = [];
  let running = balance;
  for (let i = 0; i <= horizon; i++) {
    const date = addDays(today, i);
    const todays = events.filter((e) => sameDay(e.at, date));
    // Today's spending is partly done already: only what is left of the usual day comes off.
    const spend = i === 0 ? Math.max(0, rate - plan.spentToday) : rate;
    running += todays.reduce((s, e) => s + e.amount, 0) - spend;
    days.push({ date, balance: running, events: todays });
  }
  const lowestDay = days.reduce((low, d) => (d.balance < low.balance ? d : low), days[0]!);
  const short = days.find((d) => d.balance < 0);

  // A daily equb would fill the list with one row a day: fold each run of the same daily payment into one row.
  const dailyEqubs = new Set(plan.equbs.filter((s) => s.equb.frequency === 'DAILY').map((s) => s.equb.name));
  const highlights: ForecastEvent[] = [];
  for (const e of events) {
    const folded = e.kind === 'EQUB' && dailyEqubs.has(e.name) ? highlights.find((h) => h.kind === 'EQUB' && h.name === e.name) : undefined;
    if (folded) {
      folded.amount += e.amount;
      folded.count = (folded.count ?? 1) + 1;
    } else highlights.push({ ...e });
  }

  return { start: balance, days, events, highlights, dailySpend: rate, lowest: { date: lowestDay.date, balance: lowestDay.balance }, shortOn: short?.date, horizon };
}

export type AffordVerdict = 'YES' | 'TIGHT' | 'NO';

export interface AffordAnswer {
  verdict: AffordVerdict;
  /** What is left of today's allowance after it (negative when over). */
  leftToday: Santim;
  /** Day-to-day money left for the rest of the period after it (negative when over). */
  leftPeriod: Santim;
  /** What the daily allowance would drop to for the rest of the period. */
  newAllowance: Santim;
  /** The lowest the balance would get in the forecast, if there is one. */
  lowest?: { date: Date; balance: Santim };
  /** A short sentence the screen can show as it is. */
  reason: string;
}

/**
 * "Can I afford 1,500 ETB?": whether it fits today's allowance (yes), only the period's day-to-day money (tight: it
 * lowers every remaining day), or neither, or would leave the balance short before the next salary (no).
 */
export function canAfford(plan: BudgetPlan, amount: Santim, fc?: Forecast): AffordAnswer {
  const flexibleLeft = Math.max(0, plan.flexibleBudget - plan.flexibleSpent);
  const leftToday = plan.leftToday - amount;
  const leftPeriod = flexibleLeft - amount;
  const days = Math.max(1, plan.cycle.daysLeft);
  const newAllowance = Math.max(0, Math.round(leftPeriod / days));
  const lowest = fc ? { date: fc.lowest.date, balance: fc.lowest.balance - amount } : undefined;
  const short = lowest !== undefined && lowest.balance < 0;

  let verdict: AffordVerdict;
  let reason: string;
  if (short) {
    verdict = 'NO';
    reason = 'It would leave your balance short before your next salary.';
  } else if (leftPeriod < 0) {
    verdict = 'NO';
    reason = 'It is more than the day-to-day money you have left this period.';
  } else if (leftToday < 0) {
    verdict = 'TIGHT';
    reason = 'More than today\'s allowance. The period can take it, but every remaining day gets less.';
  } else {
    verdict = 'YES';
    reason = 'It fits today\'s allowance.';
  }
  return { verdict, leftToday, leftPeriod, newAllowance, lowest, reason };
}
