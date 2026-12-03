import { formatEtb } from '@/domain/money';
import { BillOccurrence, billReminders } from './bills';
import { DebtReminder } from './debt-notes';
import { EqubStatus, equbReminders } from './equb';
import { NotificationLedgerStore, Notifier } from './ports';

/**
 * Sends bill reminders not sent before (one per bill and month, "soon" and "late" separately). Like the other alerts it
 * stays quiet until the ledger is initialised, and `silent` records what already applies without notifying.
 */
export async function notifyBillReminders(occs: readonly BillOccurrence[], ledger: NotificationLedgerStore, notifier: Notifier, options: { silent?: boolean } = {}): Promise<number> {
  const state = await ledger.load();
  if (!state.initialized) return 0;
  const known = new Set(state.ids);
  const fresh = billReminders(occs, formatEtb).filter((r) => !known.has(r.id));
  if (fresh.length === 0) return 0;
  if (!options.silent) for (const r of fresh) await notifier.notify({ title: r.title, body: r.body });
  await ledger.save({ ...state, ids: [...state.ids, ...fresh.map((r) => r.id)].slice(-1000) });
  return options.silent ? 0 : fresh.length;
}

/** Equb reminders, sent once each through the same ledger as bill reminders (and switched with them). */
export async function notifyEqubReminders(statuses: readonly EqubStatus[], now: Date, ledger: NotificationLedgerStore, notifier: Notifier, options: { silent?: boolean } = {}): Promise<number> {
  const state = await ledger.load();
  if (!state.initialized) return 0;
  const known = new Set(state.ids);
  const fresh = equbReminders(statuses, now, formatEtb).filter((r) => !known.has(r.id));
  if (fresh.length === 0) return 0;
  if (!options.silent) for (const r of fresh) await notifier.notify({ title: r.title, body: r.body });
  await ledger.save({ ...state, ids: [...state.ids, ...fresh.map((r) => r.id)].slice(-1000) });
  return options.silent ? 0 : fresh.length;
}

/** Debt reminders, sent once each through the same ledger as bill reminders (and switched with them). */
export async function notifyDebtReminders(reminders: readonly DebtReminder[], ledger: NotificationLedgerStore, notifier: Notifier, options: { silent?: boolean } = {}): Promise<number> {
  const state = await ledger.load();
  if (!state.initialized) return 0;
  const known = new Set(state.ids);
  const fresh = reminders.filter((r) => !known.has(r.id));
  if (fresh.length === 0) return 0;
  if (!options.silent) for (const r of fresh) await notifier.notify({ title: r.title, body: r.body });
  await ledger.save({ ...state, ids: [...state.ids, ...fresh.map((r) => r.id)].slice(-1000) });
  return options.silent ? 0 : fresh.length;
}
