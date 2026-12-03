import { RawSms } from '@/domain/transaction';
import { sanitizeBucketRules } from './bucket-rules-sanitize';
import { BucketRules } from './categorization';
import { EMPTY_PAYBACK_RULES, PaybackRules } from './paybacks';
import { AppSettings, sanitizeSettings } from './settings';
import { EMPTY_TRANSFER_RULES, TransferChoice, TransferRules } from './transfer-rules';

/**
 * A backup is one piece of text the user saves wherever they like (a note to themselves, a chat, a drive): their
 * settings and every choice they made, and optionally the saved messages. BirrPulse sends nothing anywhere; the
 * file only ever goes where the user puts it. Restoring is pasting it back.
 */
export const BACKUP_VERSION = 1;
/** Beyond this many characters, sharing the text may fail on some phones. The history can be left out, since it is read again from the messages. */
export const BACKUP_SHARE_LIMIT = 400_000;

export interface BackupContents {
  settings: AppSettings;
  bucketRules: BucketRules;
  transferRules: TransferRules;
  paybackRules: PaybackRules;
  messages: RawSms[];
}

export interface BackupSummary {
  buckets: number;
  bills: number;
  equbs: number;
  goals: number;
  banks: number;
  /** Payments the user sorted, noted, split or explained by hand. */
  choices: number;
  messages: number;
  createdAt?: Date;
}

export function createBackup(contents: Omit<BackupContents, 'messages'> & { messages?: readonly RawSms[] }, now: Date = new Date()): string {
  return JSON.stringify({
    app: 'birrpulse',
    version: BACKUP_VERSION,
    createdAt: now.toISOString(),
    settings: contents.settings,
    bucketRules: contents.bucketRules,
    transferRules: contents.transferRules,
    paybackRules: contents.paybackRules,
    messages: (contents.messages ?? []).map((m) => ({ id: m.id, sender: m.sender, body: m.body, receivedAt: m.receivedAt.toISOString() })),
  });
}

export const tooBigToShare = (text: string): boolean => text.length > BACKUP_SHARE_LIMIT;

const TRANSFER_CHOICES: readonly string[] = ['OWN', 'SAVINGS', 'LOAN', 'LENT', 'NONE'] satisfies TransferChoice[];

const record = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

function sanitizeTransferRules(raw: unknown): TransferRules {
  const r = record(raw);
  const pick = (x: unknown) => Object.fromEntries(Object.entries(record(x)).filter(([, v]) => typeof v === 'string' && TRANSFER_CHOICES.includes(v))) as Record<string, TransferChoice>;
  return { byTx: pick(r.byTx), byCounterparty: pick(r.byCounterparty) };
}

function sanitizePaybackRules(raw: unknown): PaybackRules {
  return { byCredit: Object.fromEntries(Object.entries(record(record(raw).byCredit)).filter(([, v]) => typeof v === 'string' && v.length > 0)) as Record<string, string> };
}

export type ParsedBackup = { ok: true; contents: BackupContents; summary: BackupSummary } | { ok: false; error: string };

/** Reads pasted backup text. Anything it does not understand is refused whole, so a half-read file never overwrites good data. */
export function parseBackup(text: string): ParsedBackup {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  if (trimmed === '') return { ok: false, error: 'Paste the backup text first.' };
  let raw: Record<string, unknown>;
  try {
    raw = record(JSON.parse(trimmed));
  } catch {
    return { ok: false, error: 'That is not a BirrPulse backup. Paste all of the text, from the first { to the last }.' };
  }
  if (raw.app !== 'birrpulse') return { ok: false, error: 'That is not a BirrPulse backup.' };
  if (typeof raw.version !== 'number' || raw.version > BACKUP_VERSION) return { ok: false, error: 'This backup is from a newer version of BirrPulse. Update the app, then try again.' };
  if (!raw.settings || typeof raw.settings !== 'object') return { ok: false, error: 'This backup has no settings in it.' };

  const settings = sanitizeSettings(raw.settings);
  const bucketRules = sanitizeBucketRules(raw.bucketRules);
  const transferRules = raw.transferRules ? sanitizeTransferRules(raw.transferRules) : EMPTY_TRANSFER_RULES;
  const paybackRules = raw.paybackRules ? sanitizePaybackRules(raw.paybackRules) : EMPTY_PAYBACK_RULES;
  const messages: RawSms[] = [];
  for (const m of Array.isArray(raw.messages) ? (raw.messages as unknown[]) : []) {
    const x = record(m);
    const at = new Date(String(x.receivedAt));
    if (typeof x.id === 'string' && typeof x.sender === 'string' && typeof x.body === 'string' && !Number.isNaN(at.getTime())) messages.push({ id: x.id, sender: x.sender, body: x.body, receivedAt: at });
  }
  const created = typeof raw.createdAt === 'string' ? new Date(raw.createdAt) : undefined;
  return {
    ok: true,
    contents: { settings, bucketRules, transferRules, paybackRules, messages },
    summary: {
      buckets: settings.buckets.length,
      bills: settings.bills.length,
      equbs: settings.equbs.length,
      goals: settings.goals.length,
      banks: settings.providers.filter((p) => p.enabled).length,
      choices: Object.keys(bucketRules.byTx).length + Object.keys(bucketRules.byCounterparty).length + Object.keys(bucketRules.notes ?? {}).length + Object.keys(bucketRules.splits ?? {}).length + Object.keys(transferRules.byTx).length + Object.keys(paybackRules.byCredit).length,
      messages: messages.length,
      createdAt: created && !Number.isNaN(created.getTime()) ? created : undefined,
    },
  };
}
