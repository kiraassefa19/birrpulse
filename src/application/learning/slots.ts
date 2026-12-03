import { Santim } from '@/domain/money';

/** A number in a message that looks like money. Positions are the order they appear in the text. */
export interface MoneySlot {
  index: number;
  value: Santim;
  start: number;
  end: number;
}

// Things that contain digits but are not money. They are blanked out (same length) before numbers are looked for.
const NOT_MONEY: readonly RegExp[] = [
  /\b\d{1,4}[/-]\d{1,2}[/-]\d{2,4}\b/g, // 01/10/2026, 2026-10-01
  /\b\d{1,2}[- ][A-Za-z]{3,9}[- ,]+\d{4}\b/g, // 29 SEP 2026
  /\b\d{1,2}:\d{2}(?::\d{2})?\b/g, // 15:51
  /\d+\s*%/g, // 15%
  /[\dXx*]*[*Xx]{2,}[\dXx*]*/g, // masked accounts: ****2266, 5387********011
  /\b(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{6,}\b/g, // references like FT2627AB1CD2
  /\b\d{9,}\b/g, // long digit runs: accounts, phones, ids
];

const CURRENCY_BEFORE = /(?:ETB|Birr|Br\.?|ብር)\s*$/i;
const CURRENCY_AFTER = /^\s*(?:ETB|Birr|Br\b|ብር)/i;

const blank = (text: string, re: RegExp): string => text.replace(re, (m) => ' '.repeat(m.length));

/**
 * Finds the amounts of money in a message without relying on any words. A number counts as money when it has
 * decimals or thousands separators, or sits next to a currency. Dates, times, percentages, masked accounts,
 * references and long digit runs are ignored.
 */
export function moneySlots(body: string): MoneySlot[] {
  let work = body;
  for (const re of NOT_MONEY) work = blank(work, new RegExp(re.source, re.flags));

  const slots: MoneySlot[] = [];
  for (const m of work.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const text = m[0].replace(/,+$/, '');
    const start = m.index ?? 0;
    const end = start + text.length;
    const before = body.slice(Math.max(0, start - 8), start);
    const after = body.slice(end, end + 8);
    const looksMoney = text.includes('.') || text.includes(',') || CURRENCY_BEFORE.test(before) || CURRENCY_AFTER.test(after);
    if (!looksMoney) continue;
    const value = Math.round(parseFloat(text.replace(/,/g, '')) * 100);
    if (Number.isFinite(value)) slots.push({ index: slots.length, value, start, end });
  }
  return slots;
}
