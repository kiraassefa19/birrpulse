import { Santim } from '@/domain/money';
import { idsOf, netAmount, Transaction } from '@/domain/transaction';
import { BucketConfig, BucketId } from '@/domain/budget';
import { BucketRules, bucketForName, counterpartyKey } from './categorization';
import { startOfDay } from './date-ranges';
import { windowInMonth } from './pay-window';
import { detectRecurring } from './recurring';

import { fmtDate } from '@/application/dates';
/** A payment the user expects every month, like rent: what, how much, and which days of the month it is due. */
export interface Bill {
  id: string;
  name: string;
  amount: Santim;
  /** The amount varies a little (electricity, water), so a payment within 25% still counts. */
  approx?: boolean;
  /** First and last day of the month it is due; equal for a single day. */
  dayFrom: number;
  dayTo: number;
  /** The bucket its payments go in. */
  bucket?: string;
  /** The name banks print for the payee, used to recognise the payment. Empty means match on amount alone. */
  payee?: string;
}

const DAY = 24 * 60 * 60 * 1000;
const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** A payment up to this many days before the window opens still counts (paying rent early). */
const EARLY_DAYS = 7;
/** How long after the window closes a payment is still taken as this month's bill. */
const LATE_DAYS = 14;
/** Remind this many days before the first due day. */
export const REMIND_DAYS = 2;

export function sanitizeBills(raw: unknown): Bill[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const bills: Bill[] = [];
  for (const b of raw as Partial<Bill>[]) {
    const dayFrom = Math.round(Number(b?.dayFrom));
    const dayTo = Math.round(Number(b?.dayTo ?? b?.dayFrom));
    const amount = Math.round(Number(b?.amount));
    if (!b || typeof b.id !== 'string' || seen.has(b.id) || typeof b.name !== 'string' || !b.name.trim()) continue;
    if (!(amount > 0) || !(dayFrom >= 1) || !(dayTo <= 31) || dayFrom > dayTo) continue;
    seen.add(b.id);
    bills.push({
      id: b.id, name: b.name.trim().slice(0, 40), amount, dayFrom, dayTo,
      approx: b.approx === true ? true : undefined,
      bucket: typeof b.bucket === 'string' && b.bucket ? b.bucket : undefined,
      payee: typeof b.payee === 'string' && b.payee.trim() ? b.payee.trim().slice(0, 60) : undefined,
    });
  }
  return bills.slice(0, 50);
}

/** Does this payment look like one for the bill? The payee name must match when the bill has one. */
export function matchesBill(bill: Bill, tx: Transaction): boolean {
  if (tx.direction !== 'DEBIT' || tx.isInternal) return false;
  const paid = netAmount(tx);
  const tolerance = bill.approx ? 0.25 : 0.02;
  if (Math.abs(paid - bill.amount) > bill.amount * tolerance && Math.abs(tx.amount - bill.amount) > bill.amount * tolerance) return false;
  const payee = counterpartyKey(bill.payee);
  return payee ? counterpartyKey(tx.counterparty) === payee : true;
}

export type BillState = 'PAID' | 'UPCOMING' | 'DUE' | 'OVERDUE';

export interface BillOccurrence {
  bill: Bill;
  /** The days it is due this time. */
  start: Date;
  end: Date;
  state: BillState;
  /** The payment that settled it. */
  paidBy?: Transaction;
  /** Whole days until the window opens (negative once open). */
  daysToStart: number;
  /** The user marked it paid by hand (cash, or paid through something that sends no message). */
  manual?: boolean;
}

/** The key a hand-marked payment is stored under: one bill in one month. */
export const billPaidKey = (billId: string, start: Date): string => `${billId}:${start.getFullYear()}-${start.getMonth() + 1}`;

/** The bill's occurrence for one month, with whether a payment around those days already settled it. */
function occurrence(bill: Bill, year: number, month: number, txs: readonly Transaction[], today: Date, manualPaid: ReadonlySet<string>): BillOccurrence {
  const { start, end } = windowInMonth(year, month, { from: bill.dayFrom, to: bill.dayTo });
  const earliest = addDays(start, -EARLY_DAYS).getTime();
  const latest = addDays(end, LATE_DAYS + 1).getTime();
  // Settled means a payment around this month's days. One that belongs to the neighbouring month's window is not taken.
  const paidBy = txs.find((t) => t.occurredAt.getTime() >= earliest && t.occurredAt.getTime() < latest && matchesBill(bill, t) && nearest(bill, t.occurredAt) === `${year}-${month}`);
  const daysToStart = Math.round((start.getTime() - today.getTime()) / DAY);
  const manual = !paidBy && manualPaid.has(billPaidKey(bill.id, start));
  const state: BillState = paidBy || manual ? 'PAID' : today > end ? 'OVERDUE' : today >= start ? 'DUE' : 'UPCOMING';
  return { bill, start, end, state, paidBy, daysToStart, manual: manual || undefined };
}

/** Which month's window a date belongs to: the one it is closest to, so a rent paid on the 30th is next month's. */
function nearest(bill: Bill, at: Date): string {
  const day = startOfDay(at).getTime();
  let best = { key: '', d: Infinity };
  for (const offset of [-1, 0, 1]) {
    const m = new Date(at.getFullYear(), at.getMonth() + offset, 1);
    const w = windowInMonth(m.getFullYear(), m.getMonth(), { from: bill.dayFrom, to: bill.dayTo });
    const d = day < w.start.getTime() ? w.start.getTime() - day : day > w.end.getTime() ? day - w.end.getTime() : 0;
    if (d < best.d) best = { key: `${m.getFullYear()}-${m.getMonth()}`, d };
  }
  return best.key;
}

/**
 * Every bill occurrence that matters now: this month's (paid, due or overdue) and any that fall before `until`
 * (usually the next payday). Paid ones are included so Home can show them ticked off.
 */
export function billOccurrences(bills: readonly Bill[], txs: readonly Transaction[], now: Date, until: Date, manualPaid: readonly string[] = []): BillOccurrence[] {
  const manualSet = new Set(manualPaid);
  const today = startOfDay(now);
  const out: BillOccurrence[] = [];
  for (const bill of bills) {
    for (let offset = 0; offset <= 12; offset++) {
      const m = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const occ = occurrence(bill, m.getFullYear(), m.getMonth(), txs, today, manualSet);
      if (offset > 0 && occ.start.getTime() >= until.getTime()) break;
      out.push(occ);
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime() || a.bill.name.localeCompare(b.bill.name));
}

/** Money still to be paid before `until`, which the daily allowance should leave alone. */
export const reservedForBills = (occs: readonly BillOccurrence[]): Santim => occs.filter((o) => o.state !== 'PAID').reduce((s, o) => s + o.bill.amount, 0);

/** A payment that follows a bill gets the bill's bucket, unless the user chose a bucket for it by hand. */
export function applyBills<T extends Transaction>(txs: readonly T[], bills: readonly Bill[], hasManualChoice: (tx: T) => boolean): T[] {
  const withBucket = bills.filter((b) => b.bucket && counterpartyKey(b.payee));
  if (withBucket.length === 0) return [...txs];
  return txs.map((t) => {
    if (t.direction !== 'DEBIT' || t.isInternal || hasManualChoice(t)) return t;
    const bill = withBucket.find((b) => matchesBill(b, t));
    return bill ? { ...t, bucket: bill.bucket } : t;
  });
}

export interface BillSuggestion {
  name: string;
  payee: string;
  amount: Santim;
  dayFrom: number;
  dayTo: number;
  bucket?: string;
  count: number;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/** Monthly payments the app noticed that the user has not made a bill of yet. The day is the usual day of the month. */
export function suggestBills(txs: readonly Transaction[], existing: readonly Bill[], dismissed: readonly string[] = [], now: Date = new Date()): BillSuggestion[] {
  const taken = new Set(existing.flatMap((b) => [counterpartyKey(b.payee), counterpartyKey(b.name)]).filter(Boolean));
  const out: BillSuggestion[] = [];
  for (const r of detectRecurring(txs, now)) {
    const key = counterpartyKey(r.name)!;
    if (r.everyDays < 26 || r.everyDays > 35 || taken.has(key) || dismissed.includes(`bill:${key}`)) continue;
    const mine = txs.filter((t) => t.direction === 'DEBIT' && !t.isInternal && counterpartyKey(t.counterparty) === key);
    const days = mine.map((t) => t.occurredAt.getDate());
    const spread = Math.max(...days) - Math.min(...days);
    const mid = Math.round(median(days));
    // Payments that land a few days apart suggest a range; very scattered days stay a single typical day.
    const from = spread <= 6 && spread > 0 ? Math.min(...days) : mid;
    const to = spread <= 6 && spread > 0 ? Math.max(...days) : mid;
    out.push({ name: r.name, payee: r.name, amount: r.amount, dayFrom: from, dayTo: to, bucket: mine.find((t) => t.bucket)?.bucket, count: r.count });
  }
  return out;
}

/** Reminders for bills about to fall due or past their last day, one id per bill and month so each is sent once. */
export interface BillReminder {
  id: string;
  title: string;
  body: string;
}

export function billReminders(occs: readonly BillOccurrence[], format: (amount: Santim) => string): BillReminder[] {
  const out: BillReminder[] = [];
  for (const o of occs) {
    if (o.state === 'PAID') continue;
    const key = `bill:${o.bill.id}:${o.start.getFullYear()}-${o.start.getMonth() + 1}`;
    if (o.state === 'OVERDUE') {
      out.push({ id: `${key}:late`, title: `${o.bill.name} may be unpaid`, body: `${format(o.bill.amount)} was due by ${fmtDate(o.end, { day: 'numeric', month: 'short' })} and no payment was found.` });
    } else if (o.daysToStart <= REMIND_DAYS) {
      const when = o.daysToStart > 0 ? `from ${fmtDate(o.start, { day: 'numeric', month: 'short' })}` : 'now';
      out.push({ id: `${key}:soon`, title: `${o.bill.name} is due ${when}`, body: `${format(o.bill.amount)}${o.bill.approx ? ' (about)' : ''}.` });
    }
  }
  return out;
}

/** True when the user chose this payment's bucket (or its payee's) by hand, which a bill must not override. */
export const manualBucketChoice = (rules: BucketRules) => (tx: Pick<Transaction, 'id' | 'alsoIds' | 'counterparty'>): boolean => {
  const key = counterpartyKey(tx.counterparty);
  return idsOf(tx).some((id) => rules.byTx[id]) || (!!key && !!rules.byCounterparty[key]);
};

export interface BillsSummary {
  /** Bills due this month, paid or not. */
  count: number;
  paidCount: number;
  total: Santim;
  paid: Santim;
  /** What is still to pay this month. */
  remaining: Santim;
  overdueCount: number;
}

/** This month at a glance: how much of the bills is already paid and how much is left. Pass this month's occurrences. */
export function billsSummary(occs: readonly BillOccurrence[]): BillsSummary {
  const total = occs.reduce((s, o) => s + o.bill.amount, 0);
  const paid = occs.filter((o) => o.state === 'PAID').reduce((s, o) => s + o.bill.amount, 0);
  return { count: occs.length, paidCount: occs.filter((o) => o.state === 'PAID').length, total, paid, remaining: total - paid, overdueCount: occs.filter((o) => o.state === 'OVERDUE').length };
}

export interface BillGroup {
  key: 'attention' | 'coming' | 'paid';
  title: string;
  items: BillOccurrence[];
}

/** The list sections: what needs attention (overdue first, then due now), what is coming (soonest first), and what is paid. Empty sections are left out. */
export function groupBills(occs: readonly BillOccurrence[]): BillGroup[] {
  const byDate = (a: BillOccurrence, b: BillOccurrence) => a.start.getTime() - b.start.getTime() || a.bill.name.localeCompare(b.bill.name);
  const attention = occs.filter((o) => o.state === 'OVERDUE' || o.state === 'DUE').sort((a, b) => (a.state === b.state ? byDate(a, b) : a.state === 'OVERDUE' ? -1 : 1));
  const coming = occs.filter((o) => o.state === 'UPCOMING').sort(byDate);
  const paid = occs.filter((o) => o.state === 'PAID').sort(byDate);
  return ([
    { key: 'attention', title: 'Needs attention', items: attention },
    { key: 'coming', title: 'Coming up', items: coming },
    { key: 'paid', title: 'Paid this month', items: paid },
  ] as BillGroup[]).filter((g) => g.items.length > 0);
}

/** One-tap starting points for the usual household bills. The bucket is looked up from the name (see billTemplateBucket). Equb has its own page. */
export const BILL_TEMPLATES: ReadonlyArray<{ name: string; dayFrom: number; dayTo: number }> = [
  { name: 'Rent', dayFrom: 1, dayTo: 5 },
  { name: 'Electricity', dayFrom: 10, dayTo: 20 },
  { name: 'Water', dayFrom: 10, dayTo: 20 },
  { name: 'Internet', dayFrom: 1, dayTo: 5 },
  { name: 'School fees', dayFrom: 1, dayTo: 10 },
];

/** The bucket a bill template starts in: whichever bucket's keywords fit its name, else Needs, else the first bucket. */
export const billTemplateBucket = (name: string, buckets: readonly BucketConfig[]): BucketId | undefined =>
  bucketForName(name, buckets) ?? buckets.find((b) => b.id === 'NEEDS')?.id ?? buckets[0]?.id;

const dayMonth = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short' });

/** When a bill is due, in words: "Due 1 Nov", "Due 1–5 Nov", "In 3 days", "Due now". */
export function dueLabel(o: BillOccurrence): string {
  const range = o.start.getTime() === o.end.getTime() ? dayMonth(o.start) : `${o.start.getDate()}–${dayMonth(o.end)}`;
  if (o.state === 'PAID') return o.paidBy ? `Paid ${dayMonth(o.paidBy.occurredAt)}` : 'Paid';
  if (o.state === 'OVERDUE') return `Was due ${range}`;
  if (o.state === 'DUE') return `Due now · ${range}`;
  return o.daysToStart <= 14 ? `In ${o.daysToStart} day${o.daysToStart === 1 ? '' : 's'} · ${range}` : `Due ${range}`;
}

