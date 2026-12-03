import type { Notifier } from './ports';

/**
 * Hours when the phone should stay quiet (say 22 to 7). Alerts that come in then are held and shown when the quiet
 * hours end, so nothing is lost and nothing wakes the user. `from` and `to` are hours of the day, 0 to 23.
 */
export interface QuietHours {
  from: number;
  to: number;
}

const hour = (n: unknown): number | undefined => (Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 23 ? (n as number) : undefined);

export function sanitizeQuietHours(raw: unknown): QuietHours | null {
  const r = raw as Partial<QuietHours> | null;
  const from = hour(r?.from);
  const to = hour(r?.to);
  return from !== undefined && to !== undefined && from !== to ? { from, to } : null;
}

/** When the quiet hours that `now` falls in end, or undefined when it is not quiet right now. */
export function quietEnd(now: Date, quiet: QuietHours | null): Date | undefined {
  if (!quiet) return undefined;
  const h = now.getHours();
  const wraps = quiet.from > quiet.to;
  const inside = wraps ? h >= quiet.from || h < quiet.to : h >= quiet.from && h < quiet.to;
  if (!inside) return undefined;
  // Overnight and it is still before midnight: the quiet hours end tomorrow morning.
  const tomorrow = wraps && h >= quiet.from ? 1 : 0;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + tomorrow, quiet.to, 0, 0, 0);
}

/** A notifier that holds what it is given during quiet hours and delivers it when they end. */
export function quietNotifier(inner: Notifier, quiet: QuietHours | null, now: () => Date = () => new Date()): Notifier {
  if (!quiet) return inner;
  return {
    notify: (content) => {
      const at = quietEnd(now(), quiet);
      return inner.notify(at ? { ...content, at } : content);
    },
  };
}

export const describeQuiet = (q: QuietHours): string => {
  const t = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? ' am' : ' pm'}`;
  return `${t(q.from)} to ${t(q.to)}`;
};
