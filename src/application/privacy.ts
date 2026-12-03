import { Notifier } from './ports';

/** How soon BirrPulse asks for the phone's fingerprint, face or PIN again after you leave it. */
export type AppLock = 'OFF' | 'NOW' | 'MINUTE' | 'FIVE';

/**
 * "Right away" still allows a few seconds, because system screens (a photo picker, a permission prompt, the share
 * sheet) take you out of the app for a moment and should not lock it behind you.
 */
export const GRACE_MS = 5_000;

export const LOCK_OPTIONS: ReadonlyArray<{ key: AppLock; label: string; afterMs: number }> = [
  { key: 'OFF', label: 'Off', afterMs: Infinity },
  { key: 'NOW', label: 'Right away', afterMs: GRACE_MS },
  { key: 'MINUTE', label: 'After 1 minute', afterMs: 60_000 },
  { key: 'FIVE', label: 'After 5 minutes', afterMs: 300_000 },
];

/**
 * Whether the app should ask to be unlocked. `leftAt` is when the person last left it (milliseconds), or null on a
 * fresh start, which always asks when a lock is on.
 */
export function shouldLock(lock: AppLock, leftAt: number | null, now: number): boolean {
  if (lock === 'OFF') return false;
  if (leftAt === null) return true;
  const after = LOCK_OPTIONS.find((o) => o.key === lock)!.afterMs;
  return now - leftAt >= after;
}

/** Amounts as the app prints them ("1,234.50 ETB"), which a notification can hide so nothing shows on the lock screen. */
const AMOUNT = /[\d,]+\.\d{2}\s?ETB/g;

export const redactAmounts = (text: string): string => text.replace(AMOUNT, '••••');

/** A notifier that hides amounts in what it sends, for people who do not want balances on their lock screen. */
export function redactingNotifier(inner: Notifier): Notifier {
  return {
    notify: (content) => inner.notify({ ...content, title: redactAmounts(content.title), body: redactAmounts(content.body) }),
  };
}
