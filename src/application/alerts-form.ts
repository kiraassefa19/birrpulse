import { parseBirrInput, Santim } from '@/domain/money';
import { DigestKind } from './digest';
import { QuietHours } from './quiet-hours';

/** What the switches start at when turned on: 5,000 ETB, and 10 pm to 7 am. */
export const DEFAULT_LARGE_PAYMENT: Santim = 500_000;
export const DEFAULT_QUIET: QuietHours = { from: 22, to: 7 };

/** An hour of the day in plain words: 0 is "12 am", 13 is "1 pm". */
export const hourWords = (h: number): string => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`;

/** Moves an hour by one step, round the clock. */
export const stepHour = (h: number, by: 1 | -1): number => (h + by + 24) % 24;

/** Quiet hours after changing one end. The two ends can never be the same hour (that would mean never or always), so the other end moves along. */
export function withQuietHour(q: QuietHours, end: 'from' | 'to', hour: number): QuietHours {
  const next = { ...q, [end]: hour };
  if (next.from !== next.to) return next;
  return end === 'from' ? { ...next, to: stepHour(hour, 1) } : { ...next, from: stepHour(hour, -1) };
}

export const DIGEST_CHOICES: ReadonlyArray<{ key: DigestKind; label: string }> = [
  { key: 'OFF', label: 'Off' },
  { key: 'DAILY', label: 'Daily' },
  { key: 'WEEKLY', label: 'Weekly' },
];

/** "Sent after 8 pm" or "Sent on Sunday after 8 pm"; empty when the summary is off. */
export function digestHint(kind: DigestKind, hour: number): string {
  if (kind === 'OFF') return '';
  return `Sent ${kind === 'WEEKLY' ? 'on Sunday ' : ''}after ${hourWords(hour)}`;
}

/** The birr shown in the field for an amount in santim: 500000 becomes "5000". */
export const largePaymentText = (santim: Santim): string => (santim > 0 ? String(santim / 100) : '');

/** Turns the typed birr into the setting. A large-payment limit has to be more than zero. */
export function parseLargePayment(text: string): { ok: true; value: Santim } | { ok: false; error: string } {
  const value = parseBirrInput(text);
  if (value === null) return { ok: false, error: 'Enter an amount like 5000 or 5000.50.' };
  if (value <= 0) return { ok: false, error: 'Enter an amount above 0.' };
  return { ok: true, value };
}
