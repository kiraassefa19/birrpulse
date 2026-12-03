import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { DiscoveredSender } from './discover-senders';
import { MergeSuggestion } from './accounts';
import { paybackOffsetDays } from './paybacks';
import { PaybackSuggestion } from './payback-suggestions';
import { counterpartyKey } from './categorization';
import { startOfDay } from './date-ranges';
import { isSalarySender } from './salary';
import { AppSettings } from './settings';

const DAY = 24 * 60 * 60 * 1000;

export type Suggestion =
  | { kind: 'merge'; id: string; provider: string; label: string; numberlessKey: string; targetKey: string; numberlessCount: number; digits: string }
  | { kind: 'salary'; id: string; name: string; amount: Santim; count: number }
  | { kind: 'payback'; id: string; expenseId: string; expenseName: string; expenseAmount: Santim; creditIds: string[]; names: string[]; total: Santim; expenseAt: Date; payments: { name: string; amount: Santim; days: number }[] }
  | { kind: 'bank'; id: string; sender: string; label: string; count: number }
  | { kind: 'learnPayee'; id: string; payee: string; payeeKey: string; bucketId: string; bucketLabel: string; count: number }
  | { kind: 'learnKeyword'; id: string; keyword: string; bucketId: string; bucketLabel: string; payees: string[] }
  | { kind: 'paydayPeriod'; id: string; day: number }
  | { kind: 'monthlyPayment'; id: string; payee: string; payeeKey: string; amount: Santim; count: number }
  | { kind: 'raiseLimit'; id: string; bucketId: string; bucketLabel: string; mode: 'PERCENT' | 'AMOUNT'; from: number; to: number; typical: Santim; overCount: number; months: number }
  | { kind: 'billAmount'; id: string; billId: string; name: string; from: Santim; to: Santim }
  | { kind: 'fixedAmount'; id: string; bucketId: string; bucketLabel: string; amount: Santim; current?: Santim };

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/**
 * Looks for the deposit that behaves like a salary: the same payer, a similar amount, roughly a month apart, at least
 * twice. The biggest such payer is offered. Nothing is assumed: the user answers yes or no.
 */
export function suggestSalary(txs: readonly Transaction[], settings: Pick<AppSettings, 'salarySenders' | 'dismissed' | 'accounts'>): Suggestion | undefined {
  if (settings.accounts.some((a) => a.isSalary)) return undefined;
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    const key = counterpartyKey(t.counterparty);
    if (!key || t.direction !== 'CREDIT' || t.isInternal || t.paybackFor || netAmount(t) <= 0) continue;
    if (isSalarySender(t.counterparty, settings.salarySenders) || settings.dismissed.includes(`salary:${key}`)) continue;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }

  let best: Suggestion | undefined;
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    const gaps = sorted.slice(1).map((t, i) => Math.round((startOfDay(t.occurredAt).getTime() - startOfDay(sorted[i]!.occurredAt).getTime()) / DAY));
    const every = median(gaps);
    if (every < 24 || every > 36) continue;
    const typical = median(sorted.map((t) => netAmount(t)));
    if (sorted.some((t) => Math.abs(netAmount(t) - typical) > typical * 0.25)) continue;
    if (!best || best.kind !== 'salary' || typical > best.amount) {
      best = { kind: 'salary', id: `salary:${key}`, name: sorted[sorted.length - 1]!.counterparty!.trim(), amount: Math.round(typical), count: sorted.length };
    }
  }
  return best;
}

/** Banks found in the inbox that are not set up and have not been turned down. */
export function suggestBanks(found: readonly DiscoveredSender[], settings: Pick<AppSettings, 'dismissed'>, label: (sender: string) => string): Suggestion[] {
  return found
    .filter((f) => f.count >= 2 && !settings.dismissed.includes(`bank:${f.sender.toLowerCase()}`))
    .map((f) => ({ kind: 'bank' as const, id: `bank:${f.sender.toLowerCase()}`, sender: f.sender, label: label(f.sender), count: f.count }));
}

/** Every open notice, for the Notices sheet behind the bell on Home. Duplicates (same id) are shown once. */
export const allSuggestions = (all: readonly (Suggestion | undefined)[]): Suggestion[] =>
  all.filter((s, i, list): s is Suggestion => !!s && list.findIndex((x) => x?.id === s.id) === i);

/** "Same account?" cards for banks that show a numbered account and a group of messages with no number. */
export function mergeSuggestionCards(merges: readonly MergeSuggestion[], providerLabel: (id: string) => string): Suggestion[] {
  return merges.map((m) => ({
    kind: 'merge' as const,
    id: `merge:${m.provider}`,
    provider: m.provider,
    label: providerLabel(m.provider),
    numberlessKey: m.numberless.key,
    targetKey: m.target.key,
    numberlessCount: m.numberless.count,
    digits: m.target.digits,
  }));
}

/** "Did Abel and 2 others pay you back for Cafe?" cards, from payback suggestions. */
export function paybackSuggestionCards(found: readonly PaybackSuggestion[]): Suggestion[] {
  return found.map((p) => ({
    kind: 'payback' as const,
    id: p.id,
    expenseId: p.expense.id,
    expenseName: p.expense.counterparty ?? 'a payment',
    expenseAmount: p.expense.amount,
    creditIds: p.credits.map((c) => c.id),
    names: [...new Set(p.credits.map((c) => c.counterparty?.trim()).filter((n): n is string => !!n))],
    total: p.total,
    expenseAt: p.expense.occurredAt,
    payments: p.credits.map((c) => ({ name: c.counterparty?.trim() || 'Someone', amount: c.amount, days: paybackOffsetDays(p.expense, c) })),
  }));
}
