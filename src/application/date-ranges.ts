
import { fmtDate } from '@/application/dates';export type RangePreset = 'ALL' | 'TODAY' | '7D' | '30D' | 'THIS_MONTH' | 'LAST_MONTH' | 'CUSTOM';

/** Half-open interval [from, to). Either side may be open. */
export interface DateRange {
  from?: Date;
  to?: Date;
}

export const PRESET_LABELS: Record<RangePreset, string> = {
  ALL: 'All time',
  TODAY: 'Today',
  '7D': 'Last 7 days',
  '30D': 'Last 30 days',
  THIS_MONTH: 'This month',
  LAST_MONTH: 'Last month',
  CUSTOM: 'Custom',
};

export const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * Resolves a preset to a concrete range. For CUSTOM, `custom.to` is the last day to include
 * (the picker shows inclusive dates), so the exclusive end is the following midnight.
 */
export function resolveRange(preset: RangePreset, now: Date, custom?: { from?: Date; to?: Date }): DateRange {
  const today = startOfDay(now);
  switch (preset) {
    case 'ALL':
      return {};
    case 'TODAY':
      return { from: today, to: addDays(today, 1) };
    case '7D':
      return { from: addDays(today, -6), to: addDays(today, 1) };
    case '30D':
      return { from: addDays(today, -29), to: addDays(today, 1) };
    case 'THIS_MONTH':
      return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: new Date(now.getFullYear(), now.getMonth() + 1, 1) };
    case 'LAST_MONTH':
      return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1), to: new Date(now.getFullYear(), now.getMonth(), 1) };
    case 'CUSTOM': {
      const a = custom?.from && startOfDay(custom.from);
      const b = custom?.to && startOfDay(custom.to);
      // Accept the two dates in either order.
      const [lo, hi] = a && b && a > b ? [b, a] : [a, b];
      return { from: lo, to: hi && addDays(hi, 1) };
    }
  }
}

export const inRange = (d: Date, r: DateRange): boolean => (!r.from || d >= r.from) && (!r.to || d < r.to);

const fmt = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' }, 'en-US');

/** Human label for a custom range, with the inclusive end date. */
export function describeCustom(custom: { from?: Date; to?: Date }): string {
  if (custom.from && custom.to) return `${fmt(custom.from)} – ${fmt(custom.to)}`;
  if (custom.from) return `From ${fmt(custom.from)}`;
  if (custom.to) return `Until ${fmt(custom.to)}`;
  return 'Custom';
}
