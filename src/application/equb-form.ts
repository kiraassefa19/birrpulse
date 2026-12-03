import { formatEtb, parseBirrInput, Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';
import { startOfDay } from './date-ranges';
import { Equb, EQUB_FREQUENCIES, EqubFrequency, EqubRound, EqubStatus, formatDay, MAX_EQUB_MEMBERS, parseDay } from './equb';

// Due and payout wording is shared with Home and lives in equb-view.ts; this file covers the form and the rounds list.

/** Editing copy of an equb: numbers stay text until saved, so half-typed input is never lost or rewritten. */
export interface EqubDraft {
  id?: string;
  name: string;
  /** Birr, as typed ("5000" or "5,000.50"). */
  amount: string;
  frequency: EqubFrequency;
  members: string;
  /** YYYY-MM-DD. */
  start: string;
  payee: string;
  /** Empty while the draw has not happened. */
  myRound: string;
  /** Birr; empty means the full pot. */
  payout: string;
  payoutReceived?: string;
  cash?: boolean;
  /** YYYY-MM-DD, or empty. */
  paidThrough?: string;
}

export type EqubDraftField = 'name' | 'amount' | 'members' | 'start' | 'myRound' | 'payout';

export interface EqubDraftCheck {
  /** The equb to save, once everything required is filled in and valid. */
  equb?: Equb;
  /** Problems with what was typed, per field. Empty fields that are still to be filled in are not errors. */
  errors: Partial<Record<EqubDraftField, string>>;
  /** amount × members, once both are known, so the form can show the pot as it is typed. */
  pot?: Santim;
}

export const newEqubDraft = (today: Date = new Date()): EqubDraft => ({ name: '', amount: '', frequency: 'MONTHLY', members: '', start: formatDay(today), payee: '', myRound: '', payout: '' });

const birrText = (s: Santim) => (s % 100 === 0 ? String(s / 100) : (s / 100).toFixed(2));

export const equbToDraft = (e: Equb): EqubDraft => ({
  id: e.id,
  name: e.name,
  amount: birrText(e.amount),
  frequency: e.frequency,
  members: String(e.members),
  start: e.start,
  payee: e.payee ?? '',
  myRound: e.myRound ? String(e.myRound) : '',
  payout: e.payout ? birrText(e.payout) : '',
  payoutReceived: e.payoutReceived,
  cash: e.cash,
  paidThrough: e.paidThrough,
});

const wholeNumber = (t: string): number | null => (/^\d{1,4}$/.test(t.trim()) ? Number(t.trim()) : null);

/** Checks a draft the way sanitizeEqubs would, and builds the equb when it would survive saving unchanged. */
export function checkEqubDraft(d: EqubDraft, newId: () => string = () => `equb-${Date.now().toString(36)}`): EqubDraftCheck {
  const errors: EqubDraftCheck['errors'] = {};
  const amount = d.amount.trim() === '' ? null : parseBirrInput(d.amount);
  if (d.amount.trim() !== '' && !(amount && amount > 0)) errors.amount = 'Enter an amount like 5000 or 250.50';
  const members = d.members.trim() === '' ? null : wholeNumber(d.members);
  if (d.members.trim() !== '' && !(members !== null && members >= 2 && members <= MAX_EQUB_MEMBERS)) errors.members = `Between 2 and ${MAX_EQUB_MEMBERS} members`;
  const validMembers = members !== null && !errors.members ? members : null;
  const myRound = d.myRound.trim() === '' ? undefined : wholeNumber(d.myRound);
  if (myRound === null || (myRound !== undefined && (myRound < 1 || (validMembers !== null && myRound > validMembers)))) errors.myRound = validMembers ? `A round from 1 to ${validMembers}` : 'A round number, like 3';
  const payout = d.payout.trim() === '' ? undefined : parseBirrInput(d.payout);
  if (payout === null || payout === 0) errors.payout = 'Enter an amount, or leave it empty for the full pot';
  if (!parseDay(d.start)) errors.start = 'Pick the day of the first contribution';
  if (d.name.trim() === '' && d.name !== '') errors.name = 'Give it a name';

  const pot = amount && amount > 0 && validMembers ? amount * validMembers : undefined;
  const ready = d.name.trim() !== '' && !!amount && !!validMembers && Object.keys(errors).length === 0;
  const equb: Equb | undefined = ready
    ? {
        id: d.id ?? newId(),
        name: d.name.trim().slice(0, 40),
        amount: amount!,
        frequency: d.frequency,
        members: validMembers!,
        start: d.start,
        payee: d.payee.trim() ? d.payee.trim().slice(0, 60) : undefined,
        myRound: myRound ?? undefined,
        payout: payout ?? undefined,
        payoutReceived: parseDay(d.payoutReceived) ? d.payoutReceived : undefined,
        cash: d.cash === true ? true : undefined,
        // "Paid through" only matters for rounds that are due; a cash equb already counts them all.
        paidThrough: !d.cash && parseDay(d.paidThrough) ? d.paidThrough : undefined,
      }
    : undefined;
  return { equb, errors, pot };
}

/** Whole birr without santim ("5,000 ETB"), with santim only when there are some. */
export const birr = (s: Santim): string => (s % 100 === 0 ? `${(s / 100).toLocaleString('en-US')} ETB` : formatEtb(s));

const every = (f: EqubFrequency) => EQUB_FREQUENCIES.find((x) => x.key === f)!.label.toLowerCase();

/** "5,000 ETB monthly · 12 members". */
export const equbLine = (e: Pick<Equb, 'amount' | 'frequency' | 'members'> & Partial<Pick<Equb, 'cash'>>, money: (s: Santim) => string = birr): string => `${money(e.amount)} ${every(e.frequency)} · ${e.members} members${e.cash ? ' · cash' : ''}`;

/**
 * Names the user recently paid, most recent first, as quick picks for the collector. Moves between their own
 * accounts and nameless payments are left out, and each name appears once.
 */
export function recentPayees(txs: readonly Transaction[], limit = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const debits = txs.filter((t) => t.direction === 'DEBIT' && !t.isInternal && t.counterparty?.trim()).sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
  for (const t of debits) {
    const key = counterpartyKey(t.counterparty);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(t.counterparty!.trim());
    if (out.length >= limit) break;
  }
  return out;
}

/** The round to mark paid from the card: the oldest late one, else today's. Upcoming rounds are marked from details. */
export const roundToMark = (s: EqubStatus): EqubRound | undefined => (s.next && (s.next.state === 'LATE' || s.next.state === 'DUE') ? s.next : undefined);

/**
 * The rounds worth listing. Short equbs show every round; long ones (a daily equb has hundreds) show the unpaid
 * past rounds, the last few paid, the next few coming and this member's turn, in order.
 */
export function roundsToShow(s: EqubStatus, now: Date = new Date(), limit = 31): { rows: EqubRound[]; hidden: number } {
  const { rounds } = s;
  if (rounds.length <= limit) return { rows: rounds, hidden: 0 };
  const today = startOfDay(now);
  const keep = new Set<number>();
  rounds.filter((r) => r.state === 'LATE' || r.state === 'DUE').slice(0, 10).forEach((r) => keep.add(r.round));
  rounds.filter((r) => r.state === 'PAID' && r.due <= today).slice(-3).forEach((r) => keep.add(r.round));
  rounds.filter((r) => r.due > today).slice(0, 5).forEach((r) => keep.add(r.round));
  if (s.equb.myRound) keep.add(s.equb.myRound);
  const rows = rounds.filter((r) => keep.has(r.round));
  return { rows, hidden: rounds.length - rows.length };
}

/**
 * Joining an equb that is already running: when the first contribution day has passed, offer to count the rounds up to
 * today as paid, since the member's earlier payments are either in cash or older than what BirrPulse has read.
 */
export const startedBeforeToday = (d: Pick<EqubDraft, 'start'>, today: Date = new Date()): boolean => {
  const start = parseDay(d.start);
  return !!start && start < startOfDay(today);
};

/** Fields that decide which round is which day. Changing one moves every round, including the ones marked by hand. */
export const SCHEDULE_FIELDS = ['start', 'frequency', 'members'] as const;

/** True when saving `next` over `prev` would move rounds the member marked paid by hand (so they should be asked first). */
export function movesMarkedRounds(prev: Equb, next: Equb, equbPaid: readonly string[]): boolean {
  const marked = equbPaid.some((k) => k.startsWith(`${prev.id}:`));
  return marked && SCHEDULE_FIELDS.some((f) => prev[f] !== next[f]);
}
