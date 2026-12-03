import { parseBirrInput, Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { formatDay, parseDay } from './equb';
import { Goal, GoalKind, GoalState, GoalStatus, sanitizeGoals } from './goals';
import { startOfDay } from './date-ranges';

/** Editing copy of a goal: numbers stay text until saved, so half-typed input is never lost or rewritten. */
export interface GoalDraft {
  id?: string;
  name: string;
  kind: GoalKind;
  /** Birr, as typed. */
  target: string;
  /** YYYY-MM-DD. */
  due: string;
  /** Birr, as typed; empty means nothing yet. */
  saved: string;
  /** Kept as they were when editing, so changing a name never loses what was recorded. */
  since?: string;
  icon?: string;
  paidTx?: string[];
  doneAt?: string;
}

export type GoalDraftField = 'name' | 'target' | 'due' | 'saved';

export interface GoalDraftCheck {
  /** The goal to save, once everything required is filled in and valid. */
  goal?: Goal;
  /** Problems with what was typed, per field. Empty fields still to be filled in are not errors. */
  errors: Partial<Record<GoalDraftField, string>>;
}

const addMonths = (d: Date, n: number): Date => {
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
};

/** A new draft; the due day starts six months out (a year for a yearly cost) so the form is never empty. */
export const newGoalDraft = (kind: GoalKind = 'GOAL', today: Date = new Date()): GoalDraft => ({ name: '', kind, target: '', due: formatDay(addMonths(startOfDay(today), kind === 'YEARLY' ? 12 : 6)), saved: '' });

const birrText = (s: Santim) => (s % 100 === 0 ? String(s / 100) : (s / 100).toFixed(2));

export const goalToDraft = (g: Goal): GoalDraft => ({ id: g.id, name: g.name, kind: g.kind, target: birrText(g.target), due: g.due, saved: g.saved ? birrText(g.saved) : '', since: g.since, icon: g.icon, paidTx: g.paidTx, doneAt: g.doneAt });

/** Checks a draft the way sanitizeGoals would, and builds the goal when it would survive saving unchanged. */
export function checkGoalDraft(d: GoalDraft, today: Date = new Date(), newId: () => string = () => `goal-${Date.now().toString(36)}`): GoalDraftCheck {
  const errors: GoalDraftCheck['errors'] = {};
  const target = d.target.trim() === '' ? null : parseBirrInput(d.target);
  if (d.target.trim() !== '' && !(target && target > 0)) errors.target = 'Enter an amount like 15000 or 250.50';
  const saved = d.saved.trim() === '' ? 0 : parseBirrInput(d.saved);
  if (saved === null) errors.saved = 'Enter an amount, or leave it empty';
  else if (target && target > 0 && saved > target) errors.saved = 'More than the target. Raise the target or lower this.';
  const due = parseDay(d.due);
  if (!due) errors.due = 'Pick the day you need it';
  // A new goal needs a day to come; an old one keeps its day even once passed, so it can still be shown as overdue.
  else if (!d.id && due < startOfDay(today)) errors.due = 'Pick a day from today on';
  if (d.name.trim() === '' && d.name !== '') errors.name = 'Give it a name';

  const ready = d.name.trim() !== '' && !!target && Object.keys(errors).length === 0;
  const candidate: Goal | undefined = ready
    ? {
        id: d.id ?? newId(),
        name: d.name.trim().slice(0, 40),
        kind: d.kind,
        target: target!,
        due: d.due,
        saved: saved ?? 0,
        since: parseDay(d.since) ? d.since! : formatDay(today),
        icon: d.icon,
        paidTx: d.paidTx,
        doneAt: d.doneAt,
      }
    : undefined;
  // sanitizeGoals is the gate on load, so only offer what it would keep.
  const goal = candidate ? sanitizeGoals([candidate], today)[0] : undefined;
  return { goal, errors };
}

/** What "Put aside" adds in one tap: the rest of this month's share, or zero when it is done. */
export const monthlyToPutAside = (s: Pick<GoalStatus, 'monthly' | 'thisPeriod' | 'remaining'>): Santim => Math.min(s.remaining, Math.max(0, s.monthly - s.thisPeriod));

export const GOAL_STATE_LABEL: Record<GoalState, string> = { FUNDED: 'Funded', ON_TRACK: 'On track', BEHIND: 'Behind', OVERDUE: 'Overdue', DONE: 'Done' };

/** "4 months left", "12 days left", "Due today", "Overdue by 3 days". */
export function goalTimeLeft(s: Pick<GoalStatus, 'daysLeft' | 'monthsLeft'>): string {
  const d = s.daysLeft;
  if (d < 0) return `Overdue by ${-d} day${d === -1 ? '' : 's'}`;
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  if (d < 45) return `${d} days left`;
  return `${s.monthsLeft} months left`;
}

export interface PaymentSuggestion {
  tx: Transaction;
  /** Close to the target amount, so likely the one. */
  near: boolean;
}

/**
 * Recent payments to pick from when a goal is paid: bank debits from the last `days` days, those near the target
 * first (closest first), then the newest. Payments another goal already used are left out.
 */
export function suggestPayments(txs: readonly Transaction[], target: Santim, goals: readonly Goal[], now: Date = new Date(), days = 180, limit = 8): PaymentSuggestion[] {
  const used = new Set(goals.flatMap((g) => g.paidTx ?? []));
  const since = startOfDay(now).getTime() - days * 86_400_000;
  const cost = (t: Transaction) => t.amount + (t.fee ?? 0);
  const list = txs
    .filter((t) => t.direction === 'DEBIT' && !t.isInternal && !t.loanRepayment && !used.has(t.id) && t.occurredAt.getTime() >= since && t.occurredAt.getTime() <= now.getTime() + 86_400_000)
    .map((tx) => ({ tx, near: target > 0 && Math.abs(cost(tx) - target) / target <= 0.25 }));
  const gap = (t: Transaction) => Math.abs(cost(t) - target);
  return list.sort((a, b) => Number(b.near) - Number(a.near) || (a.near && b.near ? gap(a.tx) - gap(b.tx) : 0) || b.tx.occurredAt.getTime() - a.tx.occurredAt.getTime()).slice(0, limit);
}
