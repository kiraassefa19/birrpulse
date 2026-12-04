import { Bill, BillOccurrence, billOccurrences, reservedForBills } from './bills';
import { BucketConfig, BucketMove, DEFAULT_BUCKETS, isFixedBucket, SAVINGS_BUCKET_ID } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { idsOf, netAmount, Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';
import { Equb, equbDueBetween, equbPaymentIds, EqubStatus, equbStatuses } from './equb';
import { Commitment, sortCommitments } from './commitments';
import { bucketParts } from './splits';
import { Goal, GoalDeposit, GoalStatus, goalPaidIds, openGoals, savingGoalsMonthly } from './goals';
import { isMarkedMonthly, MonthlyItem, monthlyItems } from './monthly-payments';
import { detectRecurring } from './recurring';
import { BudgetBase, PeriodSummary, summarizePeriod } from './analytics/analytics-service';
import { startOfDay } from './date-ranges';
import { nextWindow, PayWindow } from './pay-window';

export { describeWindow, nextWindow, ordinal, PayWindow, sanitizeWindow, windowInMonth } from './pay-window';

/** The same day of the next month; the last day when that month is shorter (31 Jan gives 28 Feb). */
export function sameDayNextMonth(d: Date): Date {
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), lastDay));
}

export type BudgetPeriod = 'MONTH' | 'PAYDAY';

const DAY = 24 * 60 * 60 * 1000;
const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const daysBetween = (a: Date, b: Date): number => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);

export interface Payday {
  at: Date;
  /** Total salary that arrived around this date (some employers pay in several parts). */
  amount: Santim;
}

/** Salary credits close together (within 5 days) count as one payday. */
export function detectPaydays(txs: readonly Transaction[]): Payday[] {
  const salary = txs
    .filter((t) => t.direction === 'CREDIT' && t.isSalary && !t.isInternal && netAmount(t) > 0)
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  const paydays: Payday[] = [];
  for (const t of salary) {
    const last = paydays[paydays.length - 1];
    if (last && daysBetween(last.at, t.occurredAt) <= 5) last.amount += netAmount(t);
    else paydays.push({ at: t.occurredAt, amount: netAmount(t) });
  }
  return paydays;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

export interface PayCycle {
  source: 'SALARY' | 'MONTH';
  start: Date;
  /** When the cycle is expected to end (next payday, or the first of next month). */
  end: Date;
  daysTotal: number;
  /** 1-based day number of today within the cycle. */
  dayNumber: number;
  /** Days left including today; 0 once the expected payday has passed. */
  daysLeft: number;
  /** Salary received at the start of the cycle, 0 for calendar months. */
  salary: Santim;
  /** The expected payday has passed and no new salary has arrived. */
  overdue: boolean;
  /** Today is inside the usual payday window and salary has not arrived yet. */
  expectedNow: boolean;
  /** First day salary is expected, when a payday window is set. `end` is then the window's last day. */
  expectedFrom?: Date;
}

/**
 * The budgeting period containing `now`. With PAYDAY it starts when the latest salary arrived and runs for
 * the usual gap between paydays (30 days if only one is known), so the plan follows when money actually comes in.
 * Without any salary it falls back to the calendar month.
 */
export function currentCycle(txs: readonly Transaction[], now: Date, period: BudgetPeriod, window: PayWindow | null = null): PayCycle {
  const today = startOfDay(now);
  const paydays = period === 'PAYDAY' ? detectPaydays(txs.filter((t) => t.occurredAt <= now)) : [];
  const latest = paydays[paydays.length - 1];

  if (!latest) {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const total = daysBetween(start, end);
    return { source: 'MONTH', start, end, daysTotal: total, dayNumber: now.getDate(), daysLeft: total - now.getDate() + 1, salary: 0, overdue: false, expectedNow: false };
  }

  if (window) {
    // With a usual window the next salary may land anywhere inside it; plan to the window's last day to stay safe.
    const next = nextWindow(latest.at, window);
    const start = startOfDay(latest.at);
    const interval = Math.max(1, daysBetween(start, next.end));
    const overdue = today > next.end;
    const expectedNow = !overdue && today >= next.start;
    const dayNumber = overdue ? interval : Math.min(interval, daysBetween(start, today) + 1);
    return { source: 'SALARY', start, end: next.end, daysTotal: interval, dayNumber, daysLeft: overdue ? 0 : interval - dayNumber + 1, salary: latest.amount, overdue, expectedNow, expectedFrom: next.start };
  }

  const gaps = paydays.slice(1).map((p, i) => daysBetween(paydays[i]!.at, p.at));
  let interval = gaps.length ? Math.min(40, Math.max(20, Math.round(median(gaps)))) : 30;
  const start = startOfDay(latest.at);
  // A monthly salary arrives on about the same day of the month, so expect the next one on that day next month
  // (the 26th of September's salary points to the 26th of October), not a fixed number of days later.
  const monthly = gaps.length === 0 || (interval >= 27 && interval <= 32);
  const end = monthly ? sameDayNextMonth(start) : addDays(start, interval);
  if (monthly) interval = daysBetween(start, end);
  const overdue = today >= end;
  const dayNumber = overdue ? interval : daysBetween(start, today) + 1;
  return { source: 'SALARY', start, end, daysTotal: interval, dayNumber, daysLeft: overdue ? 0 : interval - dayNumber + 1, salary: latest.amount, overdue, expectedNow: false };
}

export type Pace = 'ON_TRACK' | 'AHEAD' | 'BEHIND' | 'NO_BUDGET';

export interface BudgetPlan {
  cycle: PayCycle;
  summary: PeriodSummary;
  /** Combined limit of every bucket except savings. */
  spendBudget: Santim;
  /** Spent so far in the cycle on everything except money assigned to savings. */
  spent: Santim;
  remaining: Santim;
  /**
   * Spent so far on fixed costs: monthly buckets (Housing, Utilities, Education by default), bills, equb contributions,
   * and payments that recur every month. These are paid once, so they are kept out of the per-day figures below.
   */
  fixedSpent: Santim;
  /** Day-to-day spending so far: `spent` without the fixed costs. */
  flexibleSpent: Santim;
  /** What the plan leaves for day-to-day spending over the whole cycle, once fixed costs (paid and coming) are taken off. */
  flexibleBudget: Santim;
  /** Spending allowed per day for the rest of the cycle, worked out from the start of today. */
  dailyAllowance: Santim;
  /** Day-to-day spending today; a bill or equb paid today is not counted against today's allowance. */
  spentToday: Santim;
  leftToday: Santim;
  /** AHEAD = day-to-day spending is running faster than the plan, BEHIND = slower (good). Fixed costs never move it. */
  pace: Pace;
  /** Day-to-day spending per day so far. */
  avgDailySpend: Santim;
  /** Fixed costs plus day-to-day spending carried on at today's rate to the end of the cycle. */
  projectedSpend: Santim;
  projectedOver: boolean;
  /** Days the current balance would last at the cycle's average spending, after setting aside what is still due, or null if unknown. */
  runwayDays: number | null;
  /** The balance runs out before the next payday at this pace. */
  runsOutBeforePayday: boolean;
  savingsTarget: Santim;
  savingsDone: Santim;
  /** Bills that are paid, due or still coming before the next payday (this month's and later ones). */
  bills: BillOccurrence[];
  /** Where each equb stands. */
  equbs: EqubStatus[];
  /** Equb contributions still due before the cycle ends. */
  equbDue: Santim;
  /** Payments the user marked as monthly: paid this period, or still to pay at their usual amount. */
  monthlyItems: MonthlyItem[];
  /**
   * The biggest day-to-day payments this period (not fixed, not saving). A first-time monthly payment such as this
   * month's rent looks like ordinary spending until it is marked monthly, so the biggest ones are worth a second look.
   */
  topFlexible: Array<{ tx: Transaction; amount: Santim }>;
  /** What was spent today on day-to-day things, payment by payment (the part that counts, when a payment is split). */
  todayItems: Array<{ tx: Transaction; amount: Santim }>;
  /** What is safe to spend over the rest of this week (to Sunday, or the end of the plan if sooner), after today's spending. */
  weekLeft: Santim;
  /** How many days that is, today included. */
  weekDays: number;
  /** Every fixed cost taken out of day-to-day money, itemised; the amounts add up to exactly what was set aside plus what was paid. */
  commitments: Commitment[];
  /** The goals still open, with how much each needs per month. */
  goals: GoalStatus[];
  /** What saving goals need each month, to be funded by the Savings share. */
  goalsMonthly: Santim;
  /** How much of that the Savings share does not cover; above zero means the goals will not be met at this pace. */
  goalsShort: Santim;
  /**
   * Set aside for fixed costs not paid yet: what is left of the monthly buckets' limits, unpaid bills, and equb
   * contributions the savings share cannot cover. Kept out of the daily allowance and the balance runway.
   */
  reserved: Santim;
}

/** Recurring monthly payments, as payee key and usual amount, so paying rent is never mistaken for a spending spree. */
function monthlyRecurring(txs: readonly Transaction[], now: Date): Array<{ key: string; amount: Santim }> {
  return detectRecurring(txs, now)
    .filter((r) => r.everyDays >= 26)
    .flatMap((r) => {
      const key = counterpartyKey(r.name);
      return key ? [{ key, amount: r.amount }] : [];
    });
}

/** Everything the home screen needs to answer "how much can I spend today?" from the salary cycle. */
export function planCycle(
  allTxs: readonly Transaction[],
  opts: { goals?: readonly Goal[]; goalDeposits?: readonly GoalDeposit[]; buckets?: readonly BucketConfig[]; base?: BudgetBase; period?: BudgetPeriod; now?: Date; balance?: Santim; savingsFromSalaryOnly?: boolean; payWindow?: PayWindow | null; bills?: readonly Bill[]; billsPaid?: readonly string[]; equbs?: readonly Equb[]; equbPaid?: readonly string[]; equbMissed?: readonly string[]; bucketMoves?: readonly BucketMove[]; monthlyPayees?: readonly string[] },
): BudgetPlan {
  const { buckets = DEFAULT_BUCKETS, base = 'ALL', period = 'MONTH', now = new Date(), balance, savingsFromSalaryOnly = true } = opts;
  // A payment that spent a goal's envelope (the school fee, the phone) was set aside for, so it is not spending this period.
  const goalPaid = goalPaidIds(opts.goals ?? []);
  const txs = goalPaid.size > 0 ? allTxs.filter((t) => !idsOf(t).some((id) => goalPaid.has(id))) : allTxs;
  const cycle = currentCycle(txs, now, period, opts.payWindow ?? null);
  const to = cycle.overdue ? addDays(startOfDay(now), 1) : cycle.end;
  // In a salary cycle with "salary only" budgeting the base is the cycle's own salary, even if it arrived in parts.
  const previousStart = new Date(cycle.start.getFullYear(), cycle.start.getMonth() - 1, cycle.start.getDate());
  const summary = summarizePeriod(txs, cycle.start, to, buckets, base, savingsFromSalaryOnly, previousStart, opts.bucketMoves ?? []);

  const savings = summary.buckets.find((b) => b.id === SAVINGS_BUCKET_ID);
  const spendBudget = summary.buckets.filter((b) => b.id !== SAVINGS_BUCKET_ID).reduce((s, b) => s + b.allocated, 0);
  // `expenses` is spending only: equb contributions and payments filed under Savings are saving, not subtracted here.
  const spent = summary.expenses;
  const remaining = spendBudget - spent;
  const savingsTarget = savings?.allocated ?? 0;
  const savingsDone = (savings?.saved ?? 0) + (savings?.spent ?? 0);

  const todayStart = startOfDay(now);
  const tomorrow = addDays(todayStart, 1);
  const billOccs = billOccurrences(opts.bills ?? [], txs, now, to, opts.billsPaid ?? []);
  const equbs = equbStatuses(opts.equbs ?? [], txs, now, opts.equbPaid ?? [], opts.equbMissed ?? []);

  // Fixed costs are monthly buckets (rent, utilities, school fees: their whole limit is set aside from day one), plus
  // payments elsewhere that settled a bill or an equb round, or that go to a payee paid about monthly at the usual amount.
  const fixedBuckets = new Set(buckets.filter(isFixedBucket).map((b) => b.id));
  const fixedIds = new Set<string>([...billOccs.flatMap((o) => (o.paidBy ? idsOf(o.paidBy) : [])), ...equbPaymentIds(equbs)]);
  const recurring = monthlyRecurring(txs, now);
  const marks = opts.monthlyPayees ?? [];
  // A payment shared between buckets counts part by part: the rent half of a shared trip is fixed, the food half is not.
  type Part = { tx: Transaction; bucket: string | undefined; amount: Santim };
  const txFixed = (t: Transaction) =>
    isMarkedMonthly(t, marks) || idsOf(t).some((id) => fixedIds.has(id)) || recurring.some((r) => counterpartyKey(t.counterparty) === r.key && Math.abs(netAmount(t) - r.amount) <= r.amount * 0.15);
  const inFixedBucket = (p: Part) => !!p.bucket && fixedBuckets.has(p.bucket);
  const isFixed = (p: Part) => inFixedBucket(p) || txFixed(p.tx);
  // Spending as the plan counts it: outside the savings bucket, in this cycle.
  const counted: Part[] = txs
    .filter((t) => t.direction === 'DEBIT' && !t.isInternal && t.occurredAt >= cycle.start && t.occurredAt < to)
    .flatMap((t) => bucketParts(t).map((p) => ({ tx: t, bucket: p.bucket, amount: p.amount })))
    .filter((p) => p.bucket !== SAVINGS_BUCKET_ID && !p.tx.equb);
  const fixedSpent = counted.filter(isFixed).reduce((s, p) => s + p.amount, 0);
  const flexibleSpent = spent - fixedSpent;
  const todayParts = counted.filter((p) => !isFixed(p) && p.tx.occurredAt >= todayStart && p.tx.occurredAt < tomorrow);
  const spentToday = todayParts.reduce((s, p) => s + p.amount, 0);
  const topFlexible = counted.filter((p) => !isFixed(p)).sort((a, b) => b.amount - a.amount).slice(0, 3).map((p) => ({ tx: p.tx, amount: p.amount }));

  // What fixed costs take out of the plan, itemised as it is added up. A monthly bucket keeps its whole limit, or more
  // once its payments and bills go past it. Bills in other buckets, equb contributions the savings share cannot cover,
  // marked monthly payments and the monthly share of yearly costs are set aside until they are paid.
  const unpaidBills = billOccs.filter((o) => o.state !== 'PAID' && (o.start < to || o.state === 'OVERDUE'));
  const items: Commitment[] = [];
  for (const b of summary.buckets.filter((x) => fixedBuckets.has(x.id))) {
    const due = reservedForBills(unpaidBills.filter((o) => o.bill.bucket === b.id));
    const amount = Math.max(b.allocated, b.spent + due);
    items.push({ id: `bucket:${b.id}`, kind: 'BUCKET', name: b.label, amount, paid: b.spent, state: amount > 0 && b.spent >= amount * 0.9 ? 'PAID' : b.spent > 0 ? 'PART' : 'UPCOMING', note: due > 0 ? 'includes bills still to pay' : undefined });
  }
  // Paid fixed costs outside the monthly buckets, named after what they settled.
  const settled = new Map<string, { kind: Commitment['kind']; name: string }>();
  for (const o of billOccs) if (o.paidBy) for (const id of idsOf(o.paidBy)) settled.set(id, { kind: 'BILL', name: o.bill.name });
  for (const s of equbs) for (const r of s.rounds) if (r.paidBy) for (const id of idsOf(r.paidBy)) settled.set(id, { kind: 'EQUB', name: s.equb.name });
  const paidElsewhere = new Map<string, Commitment>();
  for (const p of counted.filter((x) => isFixed(x) && !inFixedBucket(x))) {
    const t = p.tx;
    const how = idsOf(t).map((id) => settled.get(id)).find(Boolean) ?? { kind: 'MONTHLY' as const, name: t.counterparty?.trim() || 'Monthly payment' };
    const key = `${how.kind}:${how.name.toLowerCase()}`;
    const row = paidElsewhere.get(key) ?? { id: `paid:${key}`, kind: how.kind, name: how.name, amount: 0, paid: 0, state: 'PAID' as const };
    row.amount += p.amount;
    row.paid += p.amount;
    paidElsewhere.set(key, row);
  }
  items.push(...paidElsewhere.values());
  for (const o of unpaidBills.filter((x) => !x.bill.bucket || !fixedBuckets.has(x.bill.bucket))) {
    items.push({ id: `bill:${o.bill.id}:${o.start.getTime()}`, kind: 'BILL', name: o.bill.name, amount: o.bill.amount, paid: 0, state: o.state === 'OVERDUE' ? 'LATE' : o.state === 'DUE' ? 'DUE' : 'UPCOMING', due: o.start, note: o.bill.approx ? 'about' : undefined });
  }
  const equbDueEach = equbs.map((s) => ({ s, due: equbDueBetween([s], todayStart, to) + s.rounds.filter((r) => r.state === 'LATE' && r.due >= cycle.start).length * s.equb.amount })).filter((e) => e.due > 0);
  const equbDue = equbDueEach.reduce((sum, e) => sum + e.due, 0);
  const equbReserved = Math.max(0, equbDue - Math.max(0, savingsTarget - savingsDone));
  let equbLeft = equbReserved;
  equbDueEach.forEach((e, i) => {
    // The Savings share covers part of an equb; only the rest comes out of spending. Spread it fairly, exactly.
    const share = i === equbDueEach.length - 1 ? equbLeft : Math.min(equbLeft, Math.round((e.due * equbReserved) / equbDue));
    equbLeft -= share;
    if (share > 0) items.push({ id: `equb:${e.s.equb.id}`, kind: 'EQUB', name: e.s.equb.name, amount: share, paid: 0, state: e.s.lateCount > 0 ? 'LATE' : e.s.next?.state === 'DUE' ? 'DUE' : 'UPCOMING', due: e.s.next?.due, note: share < e.due ? 'the rest comes from Savings' : undefined });
  });
  // Payments the user marked as monthly that have not been made yet this period: their usual amount is set aside now,
  // not discovered on the day they are paid.
  const billPayees = new Set((opts.bills ?? []).flatMap((b) => { const k = counterpartyKey(b.payee); return k ? [k] : []; }));
  const monthly = monthlyItems(txs, marks, buckets, cycle.start, to, now, billPayees);
  for (const m of monthly.filter((x) => !x.paid)) items.push({ id: `monthly:${m.key}`, kind: 'MONTHLY', name: m.name, amount: m.amount, paid: 0, state: 'UPCOMING', note: 'usual amount' });
  // Yearly costs: a steady monthly share, worked out from what was in the envelope when this period began.
  const goals = openGoals(opts.goals ?? [], opts.goalDeposits ?? [], now, cycle.start);
  for (const g of goals.filter((x) => x.goal.kind === 'YEARLY' && x.monthly > 0)) {
    items.push({ id: `goal:${g.goal.id}`, kind: 'GOAL', name: g.goal.name, amount: g.monthly, paid: 0, state: 'UPCOMING', due: g.due, note: `${g.monthsLeft} month${g.monthsLeft === 1 ? '' : 's'} to go` });
  }
  const fixedCommitted = items.reduce((s, c) => s + c.amount, 0);
  const reserved = Math.max(0, fixedCommitted - fixedSpent);
  const goalsMonthly = savingGoalsMonthly(goals);

  const flexibleBudget = Math.max(0, spendBudget - fixedCommitted);
  // Weeks run Monday to Sunday: from today to the coming Sunday, or the end of the plan if that comes first.
  const weekDays = Math.max(1, Math.min(cycle.daysLeft > 0 ? cycle.daysLeft : 7, 7 - ((todayStart.getDay() + 6) % 7)));
  const dailyAllowance = cycle.daysLeft > 0 ? Math.round(Math.max(0, flexibleBudget - (flexibleSpent - spentToday)) / cycle.daysLeft) : 0;
  // Pace and averages look at day-to-day spending only: paying the rent on day two is not "spending fast".
  const expected = flexibleBudget * (cycle.dayNumber / cycle.daysTotal);
  const pace: Pace = spendBudget <= 0 ? 'NO_BUDGET' : flexibleSpent > expected * 1.1 ? 'AHEAD' : flexibleSpent < expected * 0.9 ? 'BEHIND' : 'ON_TRACK';

  const avgDailySpend = Math.round(Math.max(0, flexibleSpent) / Math.max(cycle.dayNumber, 1));
  const projectedSpend = fixedCommitted + avgDailySpend * cycle.daysTotal;
  const runwayDays = balance !== undefined && avgDailySpend > 0 ? Math.floor(Math.max(balance - reserved, 0) / avgDailySpend) : null;

  return {
    cycle,
    summary,
    spendBudget,
    spent,
    remaining,
    fixedSpent,
    flexibleSpent,
    flexibleBudget,
    dailyAllowance,
    spentToday,
    leftToday: dailyAllowance - spentToday,
    pace,
    avgDailySpend,
    projectedSpend,
    projectedOver: spendBudget > 0 && projectedSpend > spendBudget,
    runwayDays,
    runsOutBeforePayday: runwayDays !== null && cycle.daysLeft > 0 && runwayDays < cycle.daysLeft,
    savingsTarget,
    savingsDone,
    bills: billOccs,
    equbs,
    equbDue,
    monthlyItems: monthly,
    commitments: sortCommitments(items),
    topFlexible,
    todayItems: todayParts.map((p) => ({ tx: p.tx, amount: p.amount })),
    weekLeft: dailyAllowance * weekDays - spentToday,
    weekDays,
    goals,
    goalsMonthly,
    goalsShort: Math.max(0, goalsMonthly - savingsTarget),
    reserved,
  };
}

export interface PaydayOutlook {
  last: Payday;
  /** First and last day salary is expected next; the same day when there is no window. */
  from: Date;
  to: Date;
}

/** The latest salary seen and when the next one is expected, from the usual window when there is one, else the same day next month. */
export function paydayOutlook(txs: readonly Transaction[], window: PayWindow | null = null, now: Date = new Date()): PaydayOutlook | undefined {
  const paydays = detectPaydays(txs.filter((t) => t.occurredAt <= now));
  const last = paydays[paydays.length - 1];
  if (!last) return undefined;
  if (window) {
    const next = nextWindow(last.at, window);
    return { last, from: next.start, to: next.end };
  }
  const next = sameDayNextMonth(startOfDay(last.at));
  return { last, from: next, to: next };
}
