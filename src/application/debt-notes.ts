import { Santim } from '@/domain/money';
import { Debt } from './debts';
import { counterpartyKey } from './categorization';
import { startOfDay } from './date-ranges';
import { formatDay, parseDay } from './equb';

import { fmtDate } from '@/application/dates';
/**
 * What the user knows about a debt that the messages cannot say: when they promised to pay (or were promised), that it
 * was settled in cash, and a few words. Kept by lender or borrower name, one set for money they owe and one for money
 * owed to them.
 */
export type DebtSide = 'OWE' | 'OWED';

export interface DebtNote {
  /** The day repayment is due (YYYY-MM-DD). */
  due?: string;
  /** Settled in cash, or forgiven, so it no longer counts. */
  settled?: boolean;
  note?: string;
}

export const debtKey = (side: DebtSide, name: string): string => `${side}:${counterpartyKey(name) ?? 'unknown'}`;

export interface DebtView extends Debt {
  key: string;
  side: DebtSide;
  note?: string;
  due?: Date;
  /** Marked settled by hand: shown as settled whatever the messages say. */
  settled: boolean;
  /** Days until it is due, negative once past; undefined without a due day. */
  daysToDue?: number;
  overdue: boolean;
}

/** The debts with the user's notes applied: due days worked out, settled ones counted as nothing outstanding. */
export function applyDebtNotes(debts: readonly Debt[], side: DebtSide, notes: Readonly<Record<string, DebtNote>>, now: Date = new Date()): DebtView[] {
  const today = startOfDay(now);
  return debts.map((d) => {
    const key = debtKey(side, d.name);
    const n = notes[key];
    const settled = n?.settled === true;
    const due = parseDay(n?.due);
    const outstanding = settled ? 0 : d.outstanding;
    const daysToDue = due ? Math.round((due.getTime() - today.getTime()) / (24 * 60 * 60 * 1000)) : undefined;
    return { ...d, outstanding, key, side, note: n?.note, due, settled, daysToDue, overdue: !!due && outstanding > 0 && due < today };
  });
}

/** Change one debt's note, dropping it altogether once nothing is left in it. */
export function setDebtNote(notes: Readonly<Record<string, DebtNote>>, key: string, change: { due?: Date | null; settled?: boolean; note?: string | null }): Record<string, DebtNote> {
  const current = notes[key] ?? {};
  const next: DebtNote = {
    due: change.due === undefined ? current.due : change.due ? formatDay(change.due) : undefined,
    settled: change.settled === undefined ? current.settled : change.settled || undefined,
    note: change.note === undefined ? current.note : change.note?.trim().slice(0, 120) || undefined,
  };
  const out = { ...notes };
  if (next.due || next.settled || next.note) out[key] = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as DebtNote;
  else delete out[key];
  return out;
}

export function sanitizeDebtNotes(raw: unknown): Record<string, DebtNote> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, DebtNote> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(-300)) {
    const v = value as Partial<DebtNote> | null;
    if (!/^(OWE|OWED):.{1,80}$/.test(key) || !v || typeof v !== 'object') continue;
    const note: DebtNote = {};
    if (parseDay(v.due)) note.due = v.due;
    if (v.settled === true) note.settled = true;
    if (typeof v.note === 'string' && v.note.trim()) note.note = v.note.trim().slice(0, 120);
    if (Object.keys(note).length > 0) out[key] = note;
  }
  return out;
}

export interface DebtReminder {
  id: string;
  title: string;
  body: string;
}

/**
 * Reminders about repayments that have a due day: the day before and on the day, and once if it has passed. For money
 * you owe it says to pay; for money owed to you it says to ask. Settled debts and ones with nothing outstanding are quiet.
 */
export function debtReminders(views: readonly DebtView[], money: (s: Santim) => string): DebtReminder[] {
  const out: DebtReminder[] = [];
  for (const d of views) {
    if (d.settled || d.outstanding <= 0 || !d.due || d.daysToDue === undefined) continue;
    const day = formatDay(d.due);
    const owe = d.side === 'OWE';
    if (d.daysToDue >= 0 && d.daysToDue <= 1) {
      const when = d.daysToDue === 0 ? 'today' : 'tomorrow';
      out.push({ id: `debt:${d.key}:${day}:soon`, title: owe ? `Pay back ${d.name} ${when}` : `${d.name} said they would pay you ${when}`, body: `${money(d.outstanding)} ${owe ? 'is due' : 'is expected'} ${when}.` });
    } else if (d.daysToDue < 0 && d.daysToDue >= -30) {
      out.push({ id: `debt:${d.key}:${day}:late`, title: owe ? `Repayment to ${d.name} is overdue` : `${d.name} has not paid you back`, body: owe ? `${money(d.outstanding)} was due ${fmtDate(d.due, { day: 'numeric', month: 'short' })}.` : `${money(d.outstanding)} was expected ${fmtDate(d.due, { day: 'numeric', month: 'short' })}. A message may help.` });
    }
  }
  return out;
}
