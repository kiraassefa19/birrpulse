import { Santim } from '@/domain/money';
import { startOfDay } from './date-ranges';
import { formatDay, parseDay } from './equb';

/**
 * Money set aside for something later. Two kinds, because they behave differently:
 *  - GOAL: saving up for something once (a phone, a wedding, an emergency fund). The money comes from the Savings
 *    share, so the plan only warns when the goals need more each month than the Savings share gives.
 *  - YEARLY: a cost that comes round every year (school fees, insurance, Eid, a car service). It is a spending
 *    commitment, so a steady monthly amount is set aside from the plan, and paying it does not spoil one month.
 * The envelope is a record of what the member has put aside; BirrPulse never moves real money.
 */
export type GoalKind = 'GOAL' | 'YEARLY';

export interface Goal {
  id: string;
  name: string;
  kind: GoalKind;
  /** What is needed by the due day, in santim. */
  target: Santim;
  /** The day it is needed (YYYY-MM-DD). For a yearly cost, the next time it is due. */
  due: string;
  /** What was already put aside before the goal was added, in santim. */
  saved: Santim;
  /** The day the goal was added, so "on track" can be judged against the time since. */
  since: string;
  icon?: string;
  /** Payments that spent the envelope (the school fee itself): left out of the plan's spending, since it was set aside for. */
  paidTx?: string[];
  /** A saving goal that has been reached and spent, kept for reference. */
  doneAt?: string;
}

export interface GoalDeposit {
  id: string;
  goalId: string;
  /** YYYY-MM-DD. */
  at: string;
  /** Positive when put aside, negative when taken out (the yearly cost was paid, or the money was needed). */
  amount: Santim;
}

export const GOAL_KINDS: ReadonlyArray<{ key: GoalKind; label: string; hint: string }> = [
  { key: 'GOAL', label: 'Saving goal', hint: 'Save up for something once: a phone, a wedding, an emergency fund' },
  { key: 'YEARLY', label: 'Yearly cost', hint: 'Comes round every year: school fees, insurance, Eid, a car service' },
];

export const MAX_GOALS = 30;
const DAY = 24 * 60 * 60 * 1000;

const addYears = (d: Date, n: number): Date => {
  const last = new Date(d.getFullYear() + n, d.getMonth() + 1, 0).getDate();
  return new Date(d.getFullYear() + n, d.getMonth(), Math.min(d.getDate(), last));
};

/**
 * How many monthly deposits fit before the due day, counting one on the day of the month `from` falls on: from 1 Oct to
 * 1 Jan there are three (1 Oct, 1 Nov, 1 Dec), and from 5 Oct to 20 Dec there are three too. At least one.
 */
export const monthsLeft = (from: Date, due: Date): number => {
  const months = (due.getFullYear() - from.getFullYear()) * 12 + (due.getMonth() - from.getMonth()) + (due.getDate() > from.getDate() ? 1 : 0);
  return Math.max(1, months);
};

/** Rounded up to whole birr, so the monthly amount never falls short by a few santim. */
const wholeBirr = (s: Santim): Santim => Math.ceil(s / 100) * 100;

export type GoalState = 'FUNDED' | 'ON_TRACK' | 'BEHIND' | 'OVERDUE' | 'DONE';

export interface GoalStatus {
  goal: Goal;
  /** What is in the envelope now. */
  funded: Santim;
  /** What was in it when the current budget period began; the monthly amount is worked out from this so it stays steady. */
  fundedAtStart: Santim;
  remaining: Santim;
  progress: number;
  due: Date;
  daysLeft: number;
  monthsLeft: number;
  /** What to put aside each month from the start of this period to be funded on the due day. Zero once funded. */
  monthly: Santim;
  /** Put aside so far this period. */
  thisPeriod: Santim;
  state: GoalState;
}

/** Where a goal stands. `periodStart` is the start of the current budget period; it defaults to the start of this month. */
export function goalStatus(goal: Goal, deposits: readonly GoalDeposit[], now: Date = new Date(), periodStart?: Date): GoalStatus {
  const today = startOfDay(now);
  const start = periodStart ?? new Date(today.getFullYear(), today.getMonth(), 1);
  const due = parseDay(goal.due) ?? today;
  const mine = deposits.filter((d) => d.goalId === goal.id);
  const sum = (list: readonly GoalDeposit[]) => list.reduce((s, d) => s + d.amount, 0);
  const funded = Math.max(0, goal.saved + sum(mine));
  const before = mine.filter((d) => (parseDay(d.at) ?? today) < start);
  const fundedAtStart = Math.max(0, goal.saved + sum(before));
  const months = monthsLeft(start, due);
  const monthly = funded >= goal.target ? 0 : wholeBirr(Math.max(0, goal.target - fundedAtStart) / months);
  const thisPeriod = Math.max(0, sum(mine.filter((d) => (parseDay(d.at) ?? today) >= start)));

  const since = parseDay(goal.since) ?? today;
  const span = Math.max(DAY, due.getTime() - since.getTime());
  // A month's grace: nobody has made their first deposit nine days in, so a new goal is not "behind" until a full month's worth is missing.
  const elapsed = Math.min(1, Math.max(0, (today.getTime() - since.getTime() - 30 * DAY) / span));
  const expected = goal.saved + (goal.target - goal.saved) * elapsed;
  const state: GoalState = goal.doneAt ? 'DONE' : funded >= goal.target ? 'FUNDED' : today > due ? 'OVERDUE' : funded >= expected * 0.95 ? 'ON_TRACK' : 'BEHIND';

  return {
    goal,
    funded,
    fundedAtStart,
    remaining: Math.max(0, goal.target - funded),
    progress: goal.target > 0 ? Math.min(1, funded / goal.target) : 0,
    due,
    daysLeft: Math.round((due.getTime() - today.getTime()) / DAY),
    monthsLeft: months,
    monthly,
    thisPeriod,
    state,
  };
}

/** Statuses for every goal that is still open, the most urgent (soonest due) first. */
export function openGoals(goals: readonly Goal[], deposits: readonly GoalDeposit[], now: Date = new Date(), periodStart?: Date): GoalStatus[] {
  return goals
    .filter((g) => !g.doneAt)
    .map((g) => goalStatus(g, deposits, now, periodStart))
    .sort((a, b) => a.due.getTime() - b.due.getTime());
}

/** What the plan sets aside from spending each month for yearly costs. Saving goals come from the Savings share instead. */
export const yearlyReserve = (statuses: readonly GoalStatus[]): Santim => statuses.filter((s) => s.goal.kind === 'YEARLY').reduce((s, g) => s + g.monthly, 0);

/** What saving goals need each month, to compare with the Savings share. */
export const savingGoalsMonthly = (statuses: readonly GoalStatus[]): Santim => statuses.filter((s) => s.goal.kind === 'GOAL').reduce((s, g) => s + g.monthly, 0);

/** Ids of the payments that spent a goal's envelope, which the plan does not count as spending. */
export const goalPaidIds = (goals: readonly Goal[]): Set<string> => new Set(goals.flatMap((g) => g.paidTx ?? []));

/**
 * A yearly cost has been paid: the envelope is spent, so take the payment out of it and move the due day on a year.
 * Whatever was left over stays in the envelope for next year. `amount` is what was paid, `txId` the payment if known.
 */
export function payYearly(goal: Goal, deposits: readonly GoalDeposit[], paidAmount: Santim, paidOn: Date, txId?: string, newId: () => string = () => `dep-${Date.now().toString(36)}`): { goal: Goal; deposits: GoalDeposit[] } {
  const due = parseDay(goal.due) ?? paidOn;
  // Paid after the due day, or a long way before it, still belongs to the cost that was due next.
  const next = formatDay(addYears(due, 1));
  return {
    // The new year starts today: "on track" is judged against the year ahead, not against when the goal was first added.
    goal: { ...goal, due: next, since: formatDay(paidOn), paidTx: txId ? [...(goal.paidTx ?? []), txId] : goal.paidTx },
    deposits: [...deposits, { id: newId(), goalId: goal.id, at: formatDay(paidOn), amount: -Math.abs(paidAmount) }],
  };
}

/** A saving goal has been reached and spent. It leaves the plan and the list of open goals. */
export function finishGoal(goal: Goal, deposits: readonly GoalDeposit[], doneOn: Date, txId?: string, newId: () => string = () => `dep-${Date.now().toString(36)}`): { goal: Goal; deposits: GoalDeposit[] } {
  const funded = Math.max(0, goal.saved + deposits.filter((d) => d.goalId === goal.id).reduce((s, d) => s + d.amount, 0));
  return {
    goal: { ...goal, doneAt: formatDay(doneOn), paidTx: txId ? [...(goal.paidTx ?? []), txId] : goal.paidTx },
    deposits: funded > 0 ? [...deposits, { id: newId(), goalId: goal.id, at: formatDay(doneOn), amount: -funded }] : [...deposits],
  };
}

export function addDeposit(deposits: readonly GoalDeposit[], goalId: string, amount: Santim, on: Date, newId: () => string = () => `dep-${Date.now().toString(36)}`): GoalDeposit[] {
  if (!Number.isFinite(amount) || amount === 0) return [...deposits];
  return [...deposits, { id: newId(), goalId, at: formatDay(on), amount: Math.round(amount) }];
}

export const removeDeposit = (deposits: readonly GoalDeposit[], id: string): GoalDeposit[] => deposits.filter((d) => d.id !== id);

export function sanitizeGoals(raw: unknown, today: Date = new Date()): Goal[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Goal[] = [];
  for (const g of raw as Partial<Goal>[]) {
    if (!g || typeof g.id !== 'string' || seen.has(g.id) || typeof g.name !== 'string' || !g.name.trim()) continue;
    const target = Math.round(Number(g.target));
    if (!(target > 0) || (g.kind !== 'GOAL' && g.kind !== 'YEARLY') || !parseDay(g.due)) continue;
    seen.add(g.id);
    const saved = Math.round(Number(g.saved));
    out.push({
      id: g.id,
      name: g.name.trim().slice(0, 40),
      kind: g.kind,
      target,
      due: g.due!,
      saved: saved > 0 ? saved : 0,
      since: parseDay(g.since) ? g.since! : formatDay(today),
      icon: typeof g.icon === 'string' && g.icon && g.icon.length <= 20 ? g.icon : undefined,
      paidTx: Array.isArray(g.paidTx) ? [...new Set(g.paidTx.filter((t): t is string => typeof t === 'string' && t.length > 0 && t.length <= 80))].slice(-20) : undefined,
      doneAt: parseDay(g.doneAt) ? g.doneAt : undefined,
    });
  }
  return out.slice(0, MAX_GOALS);
}

export function sanitizeDeposits(raw: unknown, goals: readonly Goal[]): GoalDeposit[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set(goals.map((g) => g.id));
  const seen = new Set<string>();
  const out: GoalDeposit[] = [];
  for (const d of raw as Partial<GoalDeposit>[]) {
    const amount = Math.round(Number(d?.amount));
    if (!d || typeof d.id !== 'string' || seen.has(d.id) || typeof d.goalId !== 'string' || !ids.has(d.goalId) || !parseDay(d.at) || !Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1e12) continue;
    seen.add(d.id);
    out.push({ id: d.id, goalId: d.goalId, at: d.at!, amount });
  }
  return out.slice(-2000);
}
