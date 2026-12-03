/**
 * The Ethiopian calendar: twelve months of 30 days and a short thirteenth (Pagume) of 5 days, or 6 in a leap year, with
 * the year about seven to eight behind the Gregorian one and a new year on 11 September (12 in the year after a leap
 * year). Converted through the Julian day number, which both calendars share.
 */
const JD_EPOCH = 1723856;

/** Julian day number of a Gregorian day. */
function gregorianToJdn(y: number, m: number, d: number): number {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}

function jdnToGregorian(jdn: number): { y: number; m: number; d: number } {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return { y: 100 * b + d - 4800 + Math.floor(m / 10), m: m + 3 - 12 * Math.floor(m / 10), d: e - Math.floor((153 * m + 2) / 5) + 1 };
}

export interface EthiopianDate {
  year: number;
  /** 1 to 13. */
  month: number;
  day: number;
}

export function toEthiopian(date: Date): EthiopianDate {
  const jdn = gregorianToJdn(date.getFullYear(), date.getMonth() + 1, date.getDate());
  const r = (jdn - JD_EPOCH) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  return {
    year: 4 * Math.floor((jdn - JD_EPOCH) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460),
    month: Math.floor(n / 30) + 1,
    day: (n % 30) + 1,
  };
}

export function fromEthiopian(year: number, month: number, day: number): Date {
  const jdn = JD_EPOCH + 365 + 365 * (year - 1) + Math.floor(year / 4) + 30 * month + day - 31;
  const g = jdnToGregorian(jdn);
  return new Date(g.y, g.m - 1, g.d);
}

/** Pagume has 6 days in a leap year, which is every year that leaves 3 when divided by 4. */
export const isEthiopianLeap = (year: number): boolean => year % 4 === 3;
export const daysInEthiopianMonth = (year: number, month: number): number => (month < 13 ? 30 : isEthiopianLeap(year) ? 6 : 5);

export const ETHIOPIAN_MONTHS = ['Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit', 'Megabit', 'Miazia', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume'] as const;
export const ETHIOPIAN_MONTHS_AM = ['መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት', 'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜ'] as const;
/** Sunday first, as Date.getDay() counts. */
export const WEEKDAYS_AM = ['እሑድ', 'ሰኞ', 'ማክሰኞ', 'ረቡዕ', 'ሐሙስ', 'ዓርብ', 'ቅዳሜ'] as const;
export const WEEKDAYS_AM_SHORT = ['እሑድ', 'ሰኞ', 'ማክሰ', 'ረቡዕ', 'ሐሙስ', 'ዓርብ', 'ቅዳሜ'] as const;
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export type CalendarMode = 'GREGORIAN' | 'ETHIOPIAN' | 'ETHIOPIAN_AM';

export const CALENDAR_MODES: ReadonlyArray<{ key: CalendarMode; label: string; example: string }> = [
  { key: 'GREGORIAN', label: 'Gregorian', example: '17 Oct 2026' },
  { key: 'ETHIOPIAN', label: 'Ethiopian', example: '7 Tikimt 2019' },
  { key: 'ETHIOPIAN_AM', label: 'Ethiopian (አማርኛ)', example: '7 ጥቅምት 2019' },
];

export interface DateParts {
  weekday?: 'long' | 'short' | 'narrow';
  day?: 'numeric' | '2-digit';
  month?: 'long' | 'short' | 'narrow' | 'numeric' | '2-digit';
  year?: 'numeric' | '2-digit';
}

/**
 * A date written the way `toLocaleDateString` would, in the Ethiopian calendar: "Fri, 7 Tikimt 2019". Takes the same
 * options (weekday, day, month, year) so existing formatting can switch calendar without being rewritten. With no
 * options at all it gives the short numeric form, 7/2/2019.
 */
export function formatEthiopian(date: Date, parts: DateParts = {}, amharic = false): string {
  const e = toEthiopian(date);
  const none = !parts.weekday && !parts.day && !parts.month && !parts.year;
  if (none) return `${e.day}/${e.month}/${e.year}`;
  const names = amharic ? ETHIOPIAN_MONTHS_AM : ETHIOPIAN_MONTHS;
  const out: string[] = [];
  if (parts.weekday) {
    const full = amharic ? WEEKDAYS_AM[date.getDay()]! : WEEKDAYS_EN[date.getDay()]!;
    out.push(`${parts.weekday === 'long' ? full : amharic ? WEEKDAYS_AM_SHORT[date.getDay()]! : full.slice(0, 3)}${parts.day || parts.month || parts.year ? ',' : ''}`);
  }
  if (parts.day) out.push(parts.day === '2-digit' ? String(e.day).padStart(2, '0') : String(e.day));
  if (parts.month) {
    const name = names[e.month - 1]!;
    out.push(parts.month === 'numeric' ? String(e.month) : parts.month === '2-digit' ? String(e.month).padStart(2, '0') : parts.month === 'long' || amharic ? name : name.slice(0, 3));
  }
  if (parts.year) out.push(parts.year === '2-digit' ? String(e.year % 100).padStart(2, '0') : String(e.year));
  return out.join(' ').replace(/,\s*$/, '');
}
