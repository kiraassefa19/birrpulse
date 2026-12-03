import { CALENDAR_MODES, CalendarMode, formatEthiopian } from './ethiopian-calendar';

const PARTS = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } as const;

/** A date written in a given calendar, without touching the app-wide choice, so the page can preview each one. */
export function sampleDate(date: Date, mode: CalendarMode): string {
  return mode === 'GREGORIAN' ? date.toLocaleDateString('en-GB', PARTS) : formatEthiopian(date, PARTS, mode === 'ETHIOPIAN_AM');
}

/** "Today is Friday, 7 Tikimt 2019". */
export const todayLine = (date: Date, mode: CalendarMode): string => `Today is ${sampleDate(date, mode)}`;

export const calendarLabel = (mode: CalendarMode): string => CALENDAR_MODES.find((m) => m.key === mode)?.label ?? 'Gregorian';
