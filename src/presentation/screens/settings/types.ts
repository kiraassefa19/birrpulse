import { AccountSummary } from '@/application/accounts';
import { DiscoveredSender } from '@/application/discover-senders';
import { MessageStoreStats } from '@/application/ports';
import { Diagnostics } from '@/application/build-transactions';
import { ExportRange } from '@/application/csv-export';
import { BackupContents } from '@/application/backup';
import { AppSettings } from '@/application/settings';
import { RawSms, Transaction } from '@/domain/transaction';
import { ProviderConfig } from '@/domain/providers';
import { SyncRange } from '@/application/range-sync';

export type SettingsPageKey = 'profile' | 'accounts' | 'banks' | 'salary' | 'income' | 'bills' | 'equb' | 'goals' | 'commitments' | 'debts' | 'buckets' | 'alerts' | 'appearance' | 'home' | 'widgets' | 'data' | 'about';

/** What every settings page receives. Pages change settings through `onChange`, which saves them. */
export interface PageProps {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  onBack: () => void;
  isDemo: boolean;
}

export interface SettingsData {
  /** Redraws the home-screen widgets with the latest data; resolves true when they were updated. */
  onRefreshWidgets: () => Promise<boolean>;
  /** The saved messages, so Profile can find the name banks print. */
  messages: RawSms[];
  /** Sends a test notification; resolves true when it was handed to Android. */
  onTestAlert: () => Promise<boolean>;
  /** Makes the backup text: settings and every choice, and the saved messages when asked. */
  onBackup: (includeMessages: boolean) => string;
  /** Puts a parsed backup back: settings, choices and messages. Resolves when everything is saved. */
  onRestore: (contents: BackupContents) => Promise<void>;
  /** Money available across spending accounts, if known, for pages that look ahead. */
  balance?: number;
  /** Everything read so far, so Bills can suggest recurring payments and show which are paid. */
  transactions: Transaction[];
  onSync: () => void;
  /** Reads one bank (or all, when no id is given) for a chosen period; resolves to messages found and newly saved. */
  onSyncRange: (range: SyncRange, providerId?: string) => Promise<{ found: number; added: number }>;
  syncing: boolean;
  lastSynced?: Date;
  /** Reads the inbox and lists unconfigured senders that look like banks. */
  onDiscover: () => Promise<DiscoveredSender[]>;
  /** Builds a masked text of a bank's recent messages, or null when there are none. */
  onCollectSamples: (provider: ProviderConfig) => Promise<string | null>;
  /** Accounts seen in messages plus the ones the user named, with balances. */
  accountSummaries: AccountSummary[];
  /** What this month's bucket percentages are applied to, in santim. */
  monthBudgetBase: number;
  /** Shares transactions as a CSV file: everything, this month, or the last three months. */
  onExport: (range: ExportRange) => void;
  /** Messages the latest sync found that were new, or undefined before any sync. */
  lastAdded?: number;
  history: MessageStoreStats;
  /** Deletes the app's saved copy of the messages (after confirming). */
  onClearHistory: () => void;
  /** What the app learned about itself while reading: bank health, balance checks, self-taught formats. */
  diagnostics: Diagnostics;
}
