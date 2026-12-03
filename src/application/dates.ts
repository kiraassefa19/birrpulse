import { CalendarMode, DateParts, formatEthiopian } from './ethiopian-calendar';

/**
 * The one place dates are written. Everything in the app that shows a date goes through `fmtDate`, so choosing the
 * Ethiopian calendar in Settings changes every date at once. The calendar is a single app-wide choice, set when the
 * settings load and whenever they change.
 */
let mode: CalendarMode = 'GREGORIAN';

export const setCalendar = (next: CalendarMode): void => {
  mode = next;
};
export const getCalendar = (): CalendarMode => mode;

/** A date as `toLocaleDateString(locale, parts)` would write it (the phone's own locale unless one is given), in the chosen calendar. */
export function fmtDate(date: Date, parts?: DateParts, locale: string | string[] = []): string {
  if (mode === 'GREGORIAN') return date.toLocaleDateString(locale, parts);
  return formatEthiopian(date, parts, mode === 'ETHIOPIAN_AM');
}

/** A date and time as `toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })` would write them, in the chosen calendar. */
export function fmtDateTime(date: Date): string {
  if (mode === 'GREGORIAN') return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  return `${fmtDate(date, { day: 'numeric', month: 'short', year: 'numeric' })}, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}
