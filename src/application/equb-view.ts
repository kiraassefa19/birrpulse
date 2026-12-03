import { Santim } from '@/domain/money';
import { startOfDay } from './date-ranges';
import { EqubRound, EqubStatus } from './equb';
import type { EqubSummary } from './equb-summary';

/**
 * How Home talks about equbs: which one needs the user first, what round the group is on, when the next contribution
 * is due, and where the user's own turn at the pot stands. Pure text and ordering; the screen draws the amounts.
 */

const DAY = 24 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const daysFrom = (now: Date, d: Date) => Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / DAY);

/** "3 Nov", with the year only when it is not this year's. */
export function shortDay(d: Date, now: Date = new Date()): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}`;
}

export type EqubTone = 'bad' | 'warn' | 'ok' | 'done';

/** Late first, then due today, then the soonest upcoming; finished equbs last. Ties keep the user's own order. */
export function sortEqubsByUrgency(statuses: readonly EqubStatus[]): EqubStatus[] {
  const rank = (s: EqubStatus) => (s.finished || !s.next ? 3 : s.next.state === 'LATE' ? 0 : s.next.state === 'DUE' ? 1 : 2);
  return statuses
    .map((s, i) => ({ s, i }))
    .sort((a, b) => rank(a.s) - rank(b.s) || (a.s.next?.due.getTime() ?? 0) - (b.s.next?.due.getTime() ?? 0) || a.i - b.i)
    .map(({ s }) => s);
}

export const equbTone = (s: EqubStatus): EqubTone => (s.finished || !s.next ? 'done' : s.next.state === 'LATE' ? 'bad' : s.next.state === 'DUE' ? 'warn' : 'ok');

/** The round the group is on by the calendar: "Round 5 of 12", "Starts 7 Nov" before the first, "All 12 rounds paid" at the end. */
export function equbRoundLabel(s: EqubStatus, now: Date = new Date()): string {
  const { members } = s.equb;
  if (s.finished) return `All ${members} rounds paid`;
  if (s.dueSoFar === 0 && s.rounds[0]) return `Starts ${shortDay(s.rounds[0].due, now)}`;
  return `Round ${Math.min(Math.max(s.dueSoFar, 1), members)} of ${members}`;
}

/** When the next contribution is due: "Late since 3 Nov", "Due today", "Tomorrow", "Fri 7 Nov" within a week, else "7 Nov". */
export function equbDueLabel(s: EqubStatus, now: Date = new Date()): string {
  const next = s.next;
  if (!next) return s.finished ? 'Finished' : 'Nothing due';
  const late = s.lateCount > 1 ? ` · ${s.lateCount} rounds late` : '';
  if (next.state === 'LATE') return `Late since ${shortDay(next.due, now)}${late}`;
  const days = daysFrom(now, next.due);
  if (next.state === 'DUE') return days === 0 ? 'Due today' : `Due since ${shortDay(next.due, now)}`;
  if (days === 1) return 'Tomorrow';
  if (days > 1 && days < 7) return `${WEEKDAYS[next.due.getDay()]} ${shortDay(next.due, now)}`;
  return shortDay(next.due, now);
}

/** A line of text with amounts in it; amounts stay numbers so the screen can mask them when amounts are hidden. */
export type EqubLinePart = string | { amount: Santim };

/**
 * Where the user's turn at the pot stands:
 * "Your turn: round 8 · ~3 Mar · 60,000 ETB", "Received 60,000 ETB · still owe 50,000 ETB", or "Turn not known yet".
 */
export function equbPayoutLine(s: EqubStatus, now: Date = new Date()): EqubLinePart[] {
  const { payout } = s;
  if (payout.state === 'RECEIVED') {
    const got = payout.tx ? payout.tx.amount : s.pot;
    return s.owedAfterPayout > 0 ? ['Received ', { amount: got }, ' · still owe ', { amount: s.owedAfterPayout }] : ['Received ', { amount: got }, ` on ${shortDay(payout.at, now)}`];
  }
  if (payout.state === 'EXPECTED') {
    const days = daysFrom(now, payout.at);
    const when = days > 0 ? `~${shortDay(payout.at, now)}` : days === 0 ? 'today' : `due since ${shortDay(payout.at, now)}`;
    return [`Your turn: round ${payout.round} · ${when} · `, { amount: s.pot }];
  }
  return ['Turn not known yet'];
}

/** The same line as plain text, for screen readers and tests. */
export const joinLine = (parts: readonly EqubLinePart[], money: (s: Santim) => string): string => parts.map((p) => (typeof p === 'string' ? p : money(p.amount))).join('');

/** What each equb has cost so far, from equbSummary: label and amount pairs, plus the plain notes under them. */
export interface EqubCostView {
  rows: { label: string; amount: Santim }[];
  /** Short plain lines: what the collector keeps, and that a whole equb pays in about what it pays out. */
  notes: EqubLinePart[][];
}

export function equbCostView(sum: Pick<EqubSummary, 'contributed' | 'toPay' | 'received' | 'fee'>): EqubCostView {
  const notes: EqubLinePart[][] = [];
  if (sum.fee > 0) notes.push(['The collector keeps ', { amount: sum.fee }, ' over the whole equb.']);
  notes.push(['Over a whole equb you pay in about what you take out.']);
  return {
    rows: [
      { label: 'Paid in so far', amount: sum.contributed },
      { label: 'Still to pay', amount: sum.toPay },
      { label: 'Received', amount: sum.received },
    ],
    notes,
  };
}

export type EqubRoundAction = 'markPaid' | 'undoManual' | 'missed' | 'undoMissed';

/**
 * What the details sheet offers on one round. A cash equb counts every round as paid on its day, so a paid-by-assumption
 * round can be marked missed, and a missed one can be put back (or ticked paid by hand).
 */
export function equbRoundActions(s: Pick<EqubStatus, 'equb'>, r: Pick<EqubRound, 'state' | 'manual' | 'assumed' | 'missed' | 'paidBy'>): EqubRoundAction[] {
  if (r.state !== 'PAID') return r.missed ? ['markPaid', 'undoMissed'] : ['markPaid'];
  if (r.manual) return ['undoManual'];
  if (r.assumed && s.equb.cash) return ['missed'];
  return [];
}

/** The missed list with one round added or taken out, never twice. */
export const withMissed = (missed: readonly string[], key: string, on: boolean): string[] => [...missed.filter((k) => k !== key), ...(on ? [key] : [])];
