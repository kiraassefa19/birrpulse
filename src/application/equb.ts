import { Santim } from '@/domain/money';
import { idsOf, netAmount, Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';
import { startOfDay } from './date-ranges';

import { fmtDate } from '@/application/dates';
/**
 * An equb (ዕቁብ): a rotating savings group. Every member pays the same amount each round (daily, weekly or monthly) to
 * a collector, and each round one member takes the whole pot. There are as many rounds as members, so over the life of
 * the equb everyone pays in about what they take out; the member whose turn comes early gets a lump sum up front and
 * pays the rest back by contributing, and the one whose turn comes late has saved it.
 */
export type EqubFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface Equb {
  id: string;
  name: string;
  /** One contribution, in santim. */
  amount: Santim;
  frequency: EqubFrequency;
  /** Members, which is also the number of rounds. */
  members: number;
  /** Day of the first contribution, as YYYY-MM-DD (kept as text so it survives saving unchanged). */
  start: string;
  /** The collector's name as banks print it, used to recognise contributions and the payout. Empty for cash equbs. */
  payee?: string;
  /** The round in which this member takes the pot, once the draw or order is known (1-based). */
  myRound?: number;
  /** What the member expects to take home, when it differs from amount × members (a collector's fee, say). */
  payout?: Santim;
  /** Day the payout was received, marked by hand when it came in cash or from an account BirrPulse does not read. */
  payoutReceived?: string;
  /**
   * Paid in cash, so no message will ever show a contribution: every round counts as paid on its day. Without it, a
   * round with no matching payment is late until the member marks it paid.
   */
  cash?: boolean;
  /**
   * Rounds due on or before this day (YYYY-MM-DD) that no payment was found for count as paid. For an equb the member
   * joined while it was running, or whose older payments are past what BirrPulse has read.
   */
  paidThrough?: string;
}

export const EQUB_FREQUENCIES: ReadonlyArray<{ key: EqubFrequency; label: string; every: string }> = [
  { key: 'DAILY', label: 'Daily', every: 'day' },
  { key: 'WEEKLY', label: 'Weekly', every: 'week' },
  { key: 'MONTHLY', label: 'Monthly', every: 'month' },
];

export const MAX_EQUB_MEMBERS = 400;
const DAY = 24 * 60 * 60 * 1000;

/** How many days after the due day a contribution still counts as on time. */
const GRACE: Record<EqubFrequency, number> = { DAILY: 0, WEEKLY: 2, MONTHLY: 5 };
/** How many days before the due day an early contribution is accepted for that round. */
const EARLY: Record<EqubFrequency, number> = { DAILY: 0, WEEKLY: 3, MONTHLY: 7 };
/** A deposit from the collector of at least this share of the pot is taken as the payout. */
const PAYOUT_SHARE = 0.6;

export const parseDay = (text: string | undefined): Date | undefined => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? '');
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 ? d : undefined;
};

export const formatDay = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The same day `n` months later, or the month's last day when it is shorter (31 Jan + 1 month = 28/29 Feb). */
function addMonths(d: Date, n: number): Date {
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
}

/** The day round `round` (1-based) is due. */
export function roundDue(equb: Pick<Equb, 'start' | 'frequency'>, round: number): Date {
  const start = parseDay(equb.start) ?? startOfDay(new Date());
  const i = round - 1;
  return equb.frequency === 'MONTHLY' ? addMonths(start, i) : addDays(start, equb.frequency === 'WEEKLY' ? i * 7 : i);
}

/** The pot the member takes home on their turn. */
export const equbPot = (e: Pick<Equb, 'amount' | 'members' | 'payout'>): Santim => (e.payout && e.payout > 0 ? e.payout : e.amount * e.members);

/** The key a hand-marked contribution is stored under: one round of one equb. */
export const equbPaidKey = (equbId: string, round: number): string => `${equbId}:${round}`;

export type EqubRoundState = 'PAID' | 'DUE' | 'LATE' | 'UPCOMING';

export interface EqubRound {
  round: number;
  due: Date;
  state: EqubRoundState;
  paidBy?: Transaction;
  /** Marked paid by hand (cash). */
  manual?: boolean;
  /** Counted as paid without a payment or a mark: a cash equb, or a round before the member's "paid through" day. */
  assumed?: boolean;
  /** The member said they missed this round, so it is not counted as paid even though the equb is paid in cash. */
  missed?: boolean;
}

export interface EqubStatus {
  equb: Equb;
  rounds: EqubRound[];
  /** Rounds due by today (paid or not). */
  dueSoFar: number;
  paidCount: number;
  /** Rounds that are past their grace days and still unpaid. */
  lateCount: number;
  contributed: Santim;
  pot: Santim;
  /** The first round still to pay: today's, a late one, or the next upcoming one. */
  next?: EqubRound;
  payout: { state: 'RECEIVED'; at: Date; tx?: Transaction } | { state: 'EXPECTED'; at: Date; round: number } | { state: 'UNKNOWN' };
  /** Every round is behind us and paid. */
  finished: boolean;
  /** Contributions still to come after this member took the pot: what they owe the group. Zero before the payout. */
  owedAfterPayout: Santim;
}

/** Does this payment look like a contribution to the equb? The collector's name must match when one is set. */
export function matchesContribution(equb: Equb, tx: Transaction): boolean {
  if (tx.direction !== 'DEBIT' || tx.isInternal) return false;
  const tolerance = equb.amount * 0.02;
  if (Math.abs(netAmount(tx) - equb.amount) > tolerance && Math.abs(tx.amount - equb.amount) > tolerance) return false;
  const payee = counterpartyKey(equb.payee);
  // A daily equb of a common amount with no collector name would match every coffee; require the name for it.
  if (!payee) return equb.frequency !== 'DAILY';
  return counterpartyKey(tx.counterparty) === payee;
}

/** Is this deposit the equb's payout? Needs the collector's name and most of the pot. */
export function matchesPayout(equb: Equb, tx: Transaction): boolean {
  const payee = counterpartyKey(equb.payee);
  if (!payee || tx.direction !== 'CREDIT' || tx.isInternal) return false;
  const start = parseDay(equb.start);
  if (start && tx.occurredAt < addDays(start, -EARLY[equb.frequency])) return false;
  return counterpartyKey(tx.counterparty) === payee && tx.amount >= equbPot(equb) * PAYOUT_SHARE;
}

/** A round counts as paid without a payment when the equb is paid in cash and it is due, or it falls before "paid through". */
function assumedPaid(equb: Pick<Equb, 'cash' | 'paidThrough'>, due: Date, today: Date): boolean {
  if (equb.cash && due <= today) return true;
  const through = parseDay(equb.paidThrough);
  return !!through && due <= through;
}

/**
 * Where an equb stands today: which rounds are paid (by a matching payment in that round's days, or by hand), which
 * are due or late, and whether the payout has come. Each payment settles one round only.
 */
export function equbStatus(equb: Equb, txs: readonly Transaction[], now: Date = new Date(), manualPaid: readonly string[] = [], missed: readonly string[] = [], claimed?: Set<string>): EqubStatus {
  const today = startOfDay(now);
  const manual = new Set(manualPaid);
  const missedSet = new Set(missed);
  const candidates = txs.filter((t) => !claimed?.has(t.id) && matchesContribution(equb, t)).sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  const used = new Set<string>();
  const rounds: EqubRound[] = [];
  for (let r = 1; r <= equb.members; r++) {
    const due = roundDue(equb, r);
    const from = addDays(due, -EARLY[equb.frequency]).getTime();
    // A round's payments run until the next round opens, so a late contribution still lands on the round it was for.
    const until = addDays(roundDue(equb, r + 1), -EARLY[equb.frequency]).getTime();
    const paidBy = candidates.find((t) => !used.has(t.id) && t.occurredAt.getTime() >= from && t.occurredAt.getTime() < until);
    if (paidBy) {
      used.add(paidBy.id);
      claimed?.add(paidBy.id);
    }
    const hand = !paidBy && manual.has(equbPaidKey(equb.id, r));
    const wouldAssume = !paidBy && !hand && assumedPaid(equb, due, today);
    const wasMissed = wouldAssume && missedSet.has(equbPaidKey(equb.id, r));
    const assumed = wouldAssume && !wasMissed;
    const state: EqubRoundState = paidBy || hand || assumed ? 'PAID' : today > addDays(due, GRACE[equb.frequency]) ? 'LATE' : today >= due ? 'DUE' : 'UPCOMING';
    rounds.push({ round: r, due, state, paidBy, manual: hand || undefined, assumed: assumed || undefined, missed: wasMissed || undefined });
  }

  const paid = rounds.filter((r) => r.state === 'PAID');
  const contributed = paid.reduce((s, r) => s + (r.paidBy ? netAmount(r.paidBy) : equb.amount), 0);
  const payoutTx = txs.find((t) => matchesPayout(equb, t));
  const marked = parseDay(equb.payoutReceived);
  const payout: EqubStatus['payout'] = payoutTx
    ? { state: 'RECEIVED', at: payoutTx.occurredAt, tx: payoutTx }
    : marked
      ? { state: 'RECEIVED', at: marked }
      : equb.myRound && equb.myRound >= 1 && equb.myRound <= equb.members
        ? { state: 'EXPECTED', at: roundDue(equb, equb.myRound), round: equb.myRound }
        : { state: 'UNKNOWN' };
  const unpaidAfter = payout.state === 'RECEIVED' ? rounds.filter((r) => r.state !== 'PAID' && r.due >= startOfDay(payout.at)).length : 0;
  const dueSoFar = rounds.filter((r) => r.due <= today).length;

  return {
    equb,
    rounds,
    dueSoFar,
    paidCount: paid.length,
    lateCount: rounds.filter((r) => r.state === 'LATE').length,
    contributed,
    pot: equbPot(equb),
    next: rounds.find((r) => r.state === 'LATE') ?? rounds.find((r) => r.state === 'DUE') ?? rounds.find((r) => r.state === 'UPCOMING'),
    payout,
    finished: rounds.every((r) => r.state === 'PAID') && rounds[rounds.length - 1]!.due <= today,
    owedAfterPayout: unpaidAfter * equb.amount,
  };
}

/**
 * Every equb's status, one after the other, so a payment that settles a round of one equb cannot also settle a round
 * of another (two shares with the same collector, paid as two transfers of the same amount).
 */
export function equbStatuses(equbs: readonly Equb[], txs: readonly Transaction[], now: Date = new Date(), manualPaid: readonly string[] = [], missed: readonly string[] = []): EqubStatus[] {
  const claimed = new Set<string>();
  return equbs.map((e) => equbStatus(e, txs, now, manualPaid, missed, claimed));
}

/** Contributions due in [from, to) that are not paid yet: money already promised to the group. */
export function equbDueBetween(statuses: readonly EqubStatus[], from: Date, to: Date): Santim {
  let total = 0;
  for (const s of statuses) for (const r of s.rounds) if (r.state !== 'PAID' && r.due >= startOfDay(from) && r.due < to) total += s.equb.amount;
  return total;
}

/** Ids of every payment that settled an equb round, so the plan can treat them as fixed, not day-to-day spending. */
export const equbPaymentIds = (statuses: readonly EqubStatus[]): Set<string> =>
  new Set(statuses.flatMap((s) => s.rounds.flatMap((r) => (r.paidBy ? idsOf(r.paidBy) : []))));

/**
 * Tags contributions and payouts so the rest of the app can tell them apart: a contribution goes in the savings bucket
 * (unless the user chose a bucket by hand) and a payout is marked so it never inflates the month's budget base.
 */
export function applyEqubs<T extends Transaction>(txs: readonly T[], equbs: readonly Equb[], savingsBucket: string | undefined, hasManualChoice: (tx: T) => boolean, now: Date = new Date()): T[] {
  if (equbs.length === 0) return [...txs];
  const contribution = new Map<string, string>();
  const payout = new Map<string, string>();
  for (const s of equbStatuses(equbs, txs, now)) {
    for (const r of s.rounds) if (r.paidBy) contribution.set(r.paidBy.id, s.equb.id);
    if (s.payout.state === 'RECEIVED' && s.payout.tx) payout.set(s.payout.tx.id, s.equb.id);
  }
  return txs.map((t) => {
    const c = contribution.get(t.id);
    // A contribution is saving, so it goes in Savings. One the user filed under another bucket themselves is theirs to
    // call spending: it is left as an ordinary payment (the round still shows paid).
    // Always tagged: an equb contribution is saving whatever bucket it was filed in; Savings is only the default home.
    if (c) return { ...t, equb: c, bucket: savingsBucket && !hasManualChoice(t) ? savingsBucket : t.bucket };
    const p = payout.get(t.id);
    return p ? { ...t, equb: p, equbPayout: true } : t;
  });
}

/** Keeps only equbs that make sense, so a damaged settings file can never break the app. */
export function sanitizeEqubs(raw: unknown): Equb[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Equb[] = [];
  for (const e of raw as Partial<Equb>[]) {
    if (!e || typeof e.id !== 'string' || seen.has(e.id) || typeof e.name !== 'string' || !e.name.trim()) continue;
    const amount = Math.round(Number(e.amount));
    const members = Math.round(Number(e.members));
    if (!(amount > 0) || !(members >= 2 && members <= MAX_EQUB_MEMBERS) || !parseDay(e.start)) continue;
    if (!EQUB_FREQUENCIES.some((f) => f.key === e.frequency)) continue;
    seen.add(e.id);
    const myRound = Math.round(Number(e.myRound));
    const payout = Math.round(Number(e.payout));
    out.push({
      id: e.id,
      name: e.name.trim().slice(0, 40),
      amount,
      frequency: e.frequency!,
      members,
      start: e.start!,
      payee: typeof e.payee === 'string' && e.payee.trim() ? e.payee.trim().slice(0, 60) : undefined,
      myRound: myRound >= 1 && myRound <= members ? myRound : undefined,
      payout: payout > 0 ? payout : undefined,
      payoutReceived: parseDay(e.payoutReceived) ? e.payoutReceived : undefined,
      cash: e.cash === true ? true : undefined,
      paidThrough: parseDay(e.paidThrough) ? e.paidThrough : undefined,
    });
  }
  return out.slice(0, 20);
}

export interface EqubReminder {
  id: string;
  title: string;
  body: string;
}

/**
 * Reminders for weekly and monthly equbs: the day before and on the due day, and once when a round is late. Daily
 * equbs never remind about contributions (a message every day would only be switched off). Every equb reminds about
 * the member's turn: a few days before it, and once if the payout has not been marked after it.
 */
export function equbReminders(statuses: readonly EqubStatus[], now: Date, money: (s: Santim) => string): EqubReminder[] {
  const today = startOfDay(now);
  const out: EqubReminder[] = [];
  for (const s of statuses) {
    const { equb, next } = s;
    // Your turn is the one day worth a heads-up for every kind of equb, daily included: it is a lump sum to plan for.
    if (s.payout.state === 'EXPECTED') {
      const away = Math.round((startOfDay(s.payout.at).getTime() - today.getTime()) / DAY);
      if (away >= 0 && away <= 3) out.push({ id: `equb:${equb.id}:payout:soon`, title: away === 0 ? `${equb.name}: your turn is today` : `${equb.name}: your turn is in ${away} day${away === 1 ? '' : 's'}`, body: `You take the pot of ${money(s.pot)} in round ${s.payout.round}.` });
      else if (away < 0 && away >= -14) out.push({ id: `equb:${equb.id}:payout:late`, title: `${equb.name}: did you get your payout?`, body: `Your turn was on ${fmtDate(s.payout.at, { day: 'numeric', month: 'short' })}. Mark it received so the equb is up to date.` });
    }
    if (equb.frequency === 'DAILY' || !next) continue;
    const days = Math.round((next.due.getTime() - today.getTime()) / DAY);
    const what = `${money(equb.amount)} for round ${next.round} of ${equb.members}`;
    if (next.state === 'LATE') {
      out.push({ id: `equb:${equb.id}:${next.round}:late`, title: `${equb.name}: contribution is late`, body: `${what} was due ${fmtDate(next.due, { day: 'numeric', month: 'short' })}. Mark it paid if you paid in cash.` });
    } else if (days <= 1 && days >= 0) {
      out.push({ id: `equb:${equb.id}:${next.round}:soon`, title: days === 0 ? `${equb.name} is due today` : `${equb.name} is due tomorrow`, body: what });
    }
  }
  return out;
}
