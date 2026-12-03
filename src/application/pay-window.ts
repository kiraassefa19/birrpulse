import { startOfDay } from './date-ranges';

const DAY = 24 * 60 * 60 * 1000;
const daysBetween = (a: Date, b: Date): number => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);

/** The days of the month salary usually arrives, e.g. the 25th to the 28th. A single day has `from === to`. */
export interface PayWindow {
  from: number;
  to: number;
}

/** Reads a stored window; anything that is not 1 to 31 with from <= to is no window. */
export function sanitizeWindow(raw: unknown): PayWindow | null {
  const r = raw as Partial<PayWindow> | null | undefined;
  const from = Math.round(Number(r?.from));
  const to = Math.round(Number(r?.to));
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 1 || to > 31 || from > to) return null;
  return { from, to };
}

export const describeWindow = (w: PayWindow): string => (w.from === w.to ? `around the ${ordinal(w.from)}` : `between the ${ordinal(w.from)} and ${ordinal(w.to)}`);

export function ordinal(n: number): string {
  const v = n % 100;
  const suffix = v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** The window's first and last day in a given month, shortened for months with fewer days. */
export function windowInMonth(year: number, month: number, w: PayWindow): { start: Date; end: Date } {
  const last = new Date(year, month + 1, 0).getDate();
  return { start: new Date(year, month, Math.min(w.from, last)), end: new Date(year, month, Math.min(w.to, last)) };
}

/**
 * Salary may come early or late, so an arrival is matched to the month's window it is closest to (3 October is a late
 * September salary, 20 September an early one). The next window is the month after that one.
 */
export function nextWindow(arrival: Date, w: PayWindow): { start: Date; end: Date } {
  const day = startOfDay(arrival);
  const distance = (win: { start: Date; end: Date }) => (day < win.start ? daysBetween(day, win.start) : day > win.end ? daysBetween(win.end, day) : 0);
  let best = { month: arrival.getMonth(), d: Infinity };
  for (const offset of [-1, 0, 1]) {
    const d = distance(windowInMonth(arrival.getFullYear(), arrival.getMonth() + offset, w));
    if (d < best.d) best = { month: arrival.getMonth() + offset, d };
  }
  return windowInMonth(arrival.getFullYear(), best.month + 1, w);
}

