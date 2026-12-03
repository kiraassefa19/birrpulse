import { redactingNotifier } from './privacy';
import { notifyDigest } from './digest';
import { quietNotifier } from './quiet-hours';
import { notifyBillReminders, notifyDebtReminders, notifyEqubReminders } from './bill-alerts';
import { applyDebtNotes, debtReminders } from './debt-notes';
import { summarizeDebts, summarizeLent } from './debts';
import { formatEtb } from '@/domain/money';
import { notifyBucketAlerts } from './bucket-alerts';
import { notifyNewTransactions } from './notify-new-transactions';
import { planCycle } from './pay-cycle';
import { NotificationLedgerStore, Notifier } from './ports';
import { AppSettings } from './settings';
import { Transaction } from '@/domain/transaction';

/**
 * Everything that can notify the user, in one place so the app and the background check behave the same:
 * new transactions first, then warnings for buckets nearing their limit in the current budget period.
 */
export async function runNotifications(args: {
  txs: readonly Transaction[];
  settings: AppSettings;
  ledger: NotificationLedgerStore;
  notifier: Notifier;
  now?: Date;
}): Promise<void> {
  const { txs, settings, ledger, now = new Date() } = args;
  // Amounts can be kept off the lock screen: everything sent goes through the redacting notifier when asked.
  const shown = settings.hideInNotifications ? redactingNotifier(args.notifier) : args.notifier;
  // Anything that comes in during quiet hours is held until they end.
  const notifier = quietNotifier(shown, settings.quietHours, () => now);
  const firstRun = !(await ledger.load()).initialized;

  // A kind of alert that is switched off still records what it would have sent, so turning it on later does not replay old news.
  const quiet: Notifier = { notify: async () => {} };
  await notifyNewTransactions(txs, ledger, settings.notifyPayments ? notifier : quiet, (id) => settings.buckets.find((b) => b.id === id)?.label, now, (id) => settings.equbs.find((e) => e.id === id)?.name, { largeAbove: settings.largePayment, largeNotifier: notifier });

  const plan = planCycle(txs, { buckets: settings.buckets, base: settings.budgetBase, period: settings.budgetPeriod, now, savingsFromSalaryOnly: settings.savingsFromSalaryOnly, payWindow: settings.payday, bills: settings.bills, billsPaid: settings.billsPaid, equbs: settings.equbs, equbPaid: settings.equbPaid, equbMissed: settings.equbMissed, bucketMoves: settings.bucketMoves, monthlyPayees: settings.monthlyPayees, goals: settings.goals, goalDeposits: settings.goalDeposits });
  const cycleKey = `${plan.cycle.source}:${plan.cycle.start.toISOString().slice(0, 10)}`;
  // On the first run, warnings that already apply are recorded silently so only future crossings notify.
  await notifyBucketAlerts(plan.summary, cycleKey, ledger, notifier, { silent: firstRun || !settings.notifyLimits });
  await notifyBillReminders(plan.bills, ledger, notifier, { silent: firstRun || !settings.billReminders });
  await notifyEqubReminders(plan.equbs, now, ledger, notifier, { silent: firstRun || !settings.billReminders });
  const debts = [...applyDebtNotes(summarizeDebts(txs), 'OWE', settings.debtNotes, now), ...applyDebtNotes(summarizeLent(txs), 'OWED', settings.debtNotes, now)];
  await notifyDebtReminders(debtReminders(debts, formatEtb), ledger, notifier, { silent: firstRun || !settings.billReminders });
  await notifyDigest(settings.digest, settings.digestHour, plan, txs, now, formatEtb, ledger, notifier, { silent: firstRun });
}
