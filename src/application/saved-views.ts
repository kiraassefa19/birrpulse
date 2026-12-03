import { Santim } from '@/domain/money';

/**
 * A way of looking at Activity the user wants to come back to: "Eating out, last month", "over 2,000 ETB this month".
 * It remembers the filter, the time range, the search and the amount limits, and nothing else.
 */
export interface SavedView {
  id: string;
  name: string;
  /** The Activity filter, as the screen keeps it (ALL, SPENT, UNSORTED, BUCKET:FOOD, TAG:gift ...). */
  filter: string;
  /** The time range preset (ALL, TODAY, 7D, 30D, THIS_MONTH, LAST_MONTH, CUSTOM). */
  range: string;
  /** Start and end of a CUSTOM range (YYYY-MM-DD). */
  from?: string;
  to?: string;
  query: string;
  /** Only payments of at least / at most this much, in santim. */
  min?: Santim;
  max?: Santim;
}

export const MAX_SAVED_VIEWS = 12;

const FILTER = /^(ALL|INCOME|SPENT|INTERNAL|UNSORTED|SPLITS|SALARY|EQUB|BUCKET:.{1,60}|TAG:.{1,30})$/;
const RANGES = ['ALL', 'TODAY', '7D', '30D', 'THIS_MONTH', 'LAST_MONTH', 'CUSTOM'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeSavedViews(raw: unknown): SavedView[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SavedView[] = [];
  for (const v of raw as Partial<SavedView>[]) {
    if (!v || typeof v.id !== 'string' || seen.has(v.id) || typeof v.name !== 'string' || !v.name.trim() || typeof v.filter !== 'string' || !FILTER.test(v.filter) || typeof v.range !== 'string' || !RANGES.includes(v.range)) continue;
    const min = v.min === undefined ? undefined : Math.round(Number(v.min));
    const max = v.max === undefined ? undefined : Math.round(Number(v.max));
    seen.add(v.id);
    out.push({
      id: v.id,
      name: v.name.trim().slice(0, 30),
      filter: v.filter,
      range: v.range,
      from: v.range === 'CUSTOM' && typeof v.from === 'string' && DAY.test(v.from) ? v.from : undefined,
      to: v.range === 'CUSTOM' && typeof v.to === 'string' && DAY.test(v.to) ? v.to : undefined,
      query: typeof v.query === 'string' ? v.query.slice(0, 60) : '',
      min: min !== undefined && min > 0 ? min : undefined,
      max: max !== undefined && max > 0 && (min === undefined || max >= min) ? max : undefined,
    });
  }
  return out.slice(0, MAX_SAVED_VIEWS);
}

export const addSavedView = (views: readonly SavedView[], view: SavedView): SavedView[] => [...views.filter((v) => v.id !== view.id), view].slice(-MAX_SAVED_VIEWS);
export const removeSavedView = (views: readonly SavedView[], id: string): SavedView[] => views.filter((v) => v.id !== id);
