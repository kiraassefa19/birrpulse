import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { AppState } from 'react-native';
import { EMPTY_RULES } from '@/application/categorization';
import { EMPTY_PAYBACK_RULES } from '@/application/paybacks';
import { summarizeAccounts } from '@/application/accounts';
import { runNotifications } from '@/application/run-notifications';
import { widgetDataFor } from '@/application/widget-data';
import { EMPTY_TRANSFER_RULES } from '@/application/transfer-rules';
import { buildTransactions } from '@/application/build-transactions';
import { senderMatches } from '@/domain/providers';
import { AsyncStoragePaybackRulesStore } from '../storage/async-storage-payback-rules';
import { messageStore } from '../storage/message-store';
import { AsyncStorageBucketRulesStore } from '../storage/async-storage-bucket-rules';
import { AsyncStorageNotificationLedger } from '../storage/async-storage-notification-ledger';
import { AsyncStorageSettingsStore } from '../storage/async-storage-settings';
import { AsyncStorageTransferRulesStore } from '../storage/async-storage-transfer-rules';
import { ExpoNotifier } from '../notifications/expo-notifier';
import { AndroidSmsReader } from '../sms/android-sms-reader';
import { writeWidgetData } from '../widget/widget-writer';
import { setCalendar } from '@/application/dates';
import { handOffToApp } from './sms-arrivals';

export const SMS_WATCH_TASK = 'birrpulse-sms-watch';
const LOOKBACK_DAYS = 3;

/**
 * Periodic check for new bank SMS while the app is closed. Android decides the actual timing
 * (never more often than every ~15 minutes, and less when the battery is low), so this
 * complements the foreground check rather than replacing it.
 */
export async function checkForNewTransactions(): Promise<void> {
  const reader = new AndroidSmsReader();
  if (!(await reader.hasPermission())) return;

  const [settings, bucketRules, transferRules, paybackRules] = await Promise.all([
    new AsyncStorageSettingsStore().load(),
    new AsyncStorageBucketRulesStore().load().catch(() => EMPTY_RULES),
    new AsyncStorageTransferRulesStore().load().catch(() => EMPTY_TRANSFER_RULES),
    new AsyncStoragePaybackRulesStore().load().catch(() => EMPTY_PAYBACK_RULES),
  ]);

  const senders = settings.providers.filter((p) => p.enabled).flatMap((p) => p.senders);
  if (senders.length === 0) return;
  // Dates in alerts follow the calendar the user chose.
  setCalendar(settings.calendar);

  const since = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  // Save what just arrived, then judge limits and new items against the whole history, not just the last few days.
  await messageStore.upsertMany(await reader.readSince(since, senders));
  const history = (await messageStore.loadAll()).filter((m) => senderMatches(m.sender, senders));
  const txs = buildTransactions(history, bucketRules, transferRules, settings, paybackRules);
  // Keep the home-screen widgets current, whether or not alerts are on.
  await writeWidgetData(widgetDataFor(summarizeAccounts(txs, settings.accounts), txs, settings)).catch(() => {});
  if (!settings.notificationsEnabled) return;
  await runNotifications({ txs, settings, ledger: new AsyncStorageNotificationLedger(), notifier: new ExpoNotifier() });
}

/** The name the native receiver starts (see plugins/sms-receiver.js); index.ts registers it. */
export const SMS_RECEIVED_TASK = 'BirrPulseSmsReceived';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs when a text message arrives. With the app open and listening, the app reads it at once (see sms-arrivals.ts).
 * Otherwise the message is written to the inbox a moment after the broadcast, so the check waits and repeats; alerts
 * already sent are remembered, so nothing is announced twice.
 */
export async function handleSmsReceived(delaysMs: readonly number[] = [2000, 6000, 15000], appActive: () => boolean = () => AppState.currentState === 'active'): Promise<void> {
  if (handOffToApp(appActive())) return;
  for (const delay of delaysMs) {
    await sleep(delay);
    await checkForNewTransactions().catch(() => {});
  }
}

// Must be defined at module load so the task is known when Android launches the app headlessly.
TaskManager.defineTask(SMS_WATCH_TASK, async () => {
  try {
    await checkForNewTransactions();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerSmsWatch(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(SMS_WATCH_TASK)) return;
  await BackgroundTask.registerTaskAsync(SMS_WATCH_TASK, { minimumInterval: 15 });
}

export async function unregisterSmsWatch(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(SMS_WATCH_TASK)) await BackgroundTask.unregisterTaskAsync(SMS_WATCH_TASK);
}
