import { RawSms, Transaction } from '@/domain/transaction';
import { BucketRules } from './categorization';
import { AppSettings } from './settings';

/** Platform adapter (Android ContentResolver / react-native module) implements this. */
export interface SmsReader {
  requestPermission(): Promise<boolean>;
  /** `senders` limits the query to the banks the user has enabled; `until` stops at that time (default: now). */
  readSince(since: Date, senders?: readonly string[], until?: Date): Promise<RawSms[]>;
  /** Every inbox message since `since`, from any sender. Used to discover which senders are banks. */
  readAll(since: Date): Promise<RawSms[]>;
  /** Subscribe to incoming SMS; returns an unsubscribe function. */
  onReceive(handler: (sms: RawSms) => void): () => void;
}

/** Persistence adapter (SQLite on device). */
export interface TransactionRepository {
  upsertMany(txs: readonly Transaction[]): Promise<void>;
  findBetween(from: Date, to: Date): Promise<Transaction[]>;
  existsBySmsId(smsId: string): Promise<boolean>;
}

/** Persists the user's manual bucket choices. */
export interface BucketRulesStore {
  load(): Promise<BucketRules>;
  save(rules: BucketRules): Promise<void>;
}

/** Persists user preferences (banks, buckets). */
export interface SettingsStore {
  load(): Promise<AppSettings>;
  save(settings: AppSettings): Promise<void>;
}

export interface TransferRulesStore {
  load(): Promise<import('./transfer-rules').TransferRules>;
  save(rules: import('./transfer-rules').TransferRules): Promise<void>;
}

/** Remembers which SMS already triggered a notification, so each transaction notifies once. */
export interface NotificationLedgerStore {
  load(): Promise<{ initialized: boolean; ids: string[] }>;
  save(state: { initialized: boolean; ids: string[] }): Promise<void>;
}

export interface Notifier {
  /** Shows one local notification; `data.txId` lets a tap open that transaction. */
  notify(content: { title: string; body: string; txId?: string; /** Hold it until this time (quiet hours). */ at?: Date }): Promise<void>;
}

export interface PaybackRulesStore {
  load(): Promise<import('./paybacks').PaybackRules>;
  save(rules: import('./paybacks').PaybackRules): Promise<void>;
}

export interface MessageStoreStats {
  count: number;
  oldest?: Date;
  newest?: Date;
}

/** Durable history of every bank SMS seen. Transactions are rebuilt from these, never stored themselves. */
export interface MessageStore {
  init(): Promise<void>;
  /** Stores messages not seen before; returns how many were new. */
  upsertMany(messages: readonly RawSms[]): Promise<number>;
  /** Everything stored, oldest first. */
  loadAll(): Promise<RawSms[]>;
  stats(): Promise<MessageStoreStats>;
  /** Deletes all stored messages. */
  clear(): Promise<void>;
}
