import { Santim } from '@/domain/money';
import { RangePreset } from './date-ranges';
import { SavedView } from './saved-views';

export const MAX_VIEW_NAME = 30;

/** What Activity keeps while the person looks around; a saved view is a snapshot of it (the account is not part of it). */
export interface ViewState {
  filter: string;
  preset: RangePreset;
  custom: { from?: Date; to?: Date };
  query: string;
  min?: Santim;
  max?: Santim;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const dayString = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (s?: string): Date | undefined => {
  const m = s && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
};

export const cleanViewName = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, MAX_VIEW_NAME);

/** Anything to save: a filter, a time range, a search or an amount limit. */
export const isNarrowed = (s: ViewState): boolean => s.filter !== 'ALL' || s.preset !== 'ALL' || s.query.trim() !== '' || s.min !== undefined || s.max !== undefined;

export function captureView(id: string, name: string, s: ViewState): SavedView {
  return {
    id,
    name: cleanViewName(name),
    filter: s.filter,
    range: s.preset,
    from: s.preset === 'CUSTOM' && s.custom.from ? dayString(s.custom.from) : undefined,
    to: s.preset === 'CUSTOM' && s.custom.to ? dayString(s.custom.to) : undefined,
    query: s.query.trim().slice(0, 60),
    min: s.min,
    max: s.max,
  };
}

/** Turns a saved view back into screen state. Unknown buckets or tags simply match nothing. */
export function viewToState(v: SavedView): ViewState {
  return { filter: v.filter, preset: v.range as RangePreset, custom: v.range === 'CUSTOM' ? { from: parseDay(v.from), to: parseDay(v.to) } : {}, query: v.query, min: v.min, max: v.max };
}

/** True when the screen shows exactly this view, so its chip can look selected. */
export function isViewActive(v: SavedView, s: ViewState): boolean {
  const a = viewToState(v);
  const day = (d?: Date) => (d ? dayString(d) : '');
  return a.filter === s.filter && a.preset === s.preset && a.query.trim() === s.query.trim() && a.min === s.min && a.max === s.max && (a.preset !== 'CUSTOM' || (day(a.custom.from) === day(s.custom.from) && day(a.custom.to) === day(s.custom.to)));
}

export const newViewId = (now: number = Date.now()): string => `v${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
