import { ProviderConfig, senderMatches } from '@/domain/providers';
import { RawSms } from '@/domain/transaction';

/** Quick choices for "sync one bank for a period"; CUSTOM uses the typed From and To dates. */
export type SyncPreset = 'LAST_7' | 'THIS_MONTH' | 'LAST_MONTH' | 'LAST_3_MONTHS' | 'LAST_YEAR' | 'CUSTOM';

export const SYNC_PRESETS: ReadonlyArray<{ key: SyncPreset; label: string }> = [
  { key: 'LAST_7', label: 'Last 7 days' },
  { key: 'THIS_MONTH', label: 'This month' },
  { key: 'LAST_MONTH', label: 'Last month' },
  { key: 'LAST_3_MONTHS', label: 'Last 3 months' },
  { key: 'LAST_YEAR', label: 'Last year' },
  { key: 'CUSTOM', label: 'Custom' },
];

/** Inclusive period: `from` is the start of its day, `to` the end of its day. */
export interface SyncRange {
  from: Date;
  to: Date;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

/**
 * A typed date: "2026-10-05" (year first) or "05/10/2026" / "5-10-2026" (day first, as Ethiopian banks print it).
 * Returns undefined for anything that is not a real calendar date.
 */
export function parseDay(text: string): Date | undefined {
  const t = text.trim();
  let y: number, m: number, d: number;
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (ymd) [y, m, d] = [Number(ymd[1]), Number(ymd[2]), Number(ymd[3])];
  else if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
  else return undefined;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : undefined;
}

/** "2026-10-05", the format the custom fields are pre-filled with. */
export const formatDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The period a choice stands for, or an error message to show under the custom fields. */
export function resolveSyncRange(preset: SyncPreset, now: Date, custom?: { from: string; to: string }): SyncRange | { error: string } {
  const today = endOfDay(now);
  switch (preset) {
    case 'LAST_7':
      return { from: startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)), to: today };
    case 'THIS_MONTH':
      return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: today };
    case 'LAST_MONTH':
      return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1), to: endOfDay(new Date(now.getFullYear(), now.getMonth(), 0)) };
    case 'LAST_3_MONTHS':
      return { from: startOfDay(new Date(now.getFullYear(), now.getMonth() - 3, now.getDate())), to: today };
    case 'LAST_YEAR':
      return { from: startOfDay(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate())), to: today };
    case 'CUSTOM': {
      const from = parseDay(custom?.from ?? '');
      const to = parseDay(custom?.to ?? '');
      if (!from) return { error: 'Enter the From date as YYYY-MM-DD, e.g. 2026-09-01.' };
      if (!to) return { error: 'Enter the To date as YYYY-MM-DD, e.g. 2026-09-30.' };
      if (from > to) return { error: 'From must be on or before To.' };
      if (from > now) return { error: 'From is in the future.' };
      return { from: startOfDay(from), to: endOfDay(to) };
    }
  }
}

/** Senders to read for the chosen bank, or every enabled bank when none is chosen. */
export function sendersFor(providers: readonly ProviderConfig[], providerId?: string): string[] {
  return providers.filter((p) => p.enabled && (!providerId || p.id === providerId)).flatMap((p) => p.senders);
}

/** The inbox messages from those senders that fall inside the period. */
export function messagesInRange(messages: readonly RawSms[], senders: readonly string[], range: SyncRange): RawSms[] {
  return messages.filter((m) => m.receivedAt >= range.from && m.receivedAt <= range.to && senderMatches(m.sender, senders));
}
