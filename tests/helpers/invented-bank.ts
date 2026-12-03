import { RawSms } from '@/domain/transaction';

/** A small deterministic random generator, so the generated "bank" is the same on every run. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const NAMES = ['KEBEDE ALEMU', 'SELAM TESFAYE', 'ABEL DAWIT', 'MARTHA HAILE', 'YONAS BEKELE', 'TIGIST NEGASH', 'DANIEL ASRAT', 'HIWOT GIRMA', 'ELIAS TADESSE'];

const money = (santim: number): string => {
  const whole = Math.floor(santim / 100).toLocaleString('en-US');
  return `${whole}.${String(santim % 100).padStart(2, '0')}`;
};

export interface Truth {
  id: string;
  direction: 'CREDIT' | 'DEBIT';
  amount: number;
  fee: number;
  balance: number;
  name: string;
}

/**
 * Messages from an invented bank. The wording is made up (no English, no currency names), so nothing can be matched
 * by keyword: the only way to read them is to notice that the balance moves by the amount.
 */
export function inventedBank(count: number, options: { fees?: boolean; seed?: number } = {}): { messages: RawSms[]; truth: Truth[] } {
  const next = rng(options.seed ?? 7);
  let balance = 4_000_000;
  const messages: RawSms[] = [];
  const truth: Truth[] = [];
  for (let i = 0; i < count; i++) {
    const credit = next() < 0.45;
    const amount = (Math.floor(next() * 90_000) + 500) * 1; // 5.00 to 905.00 birr in santim... scaled below
    const value = amount * 10 + Math.floor(next() * 100);
    const name = NAMES[Math.floor(next() * NAMES.length)]!;
    const ref = `QX${String(Math.floor(next() * 1e9)).padStart(9, '0')}`;
    const fee = !credit && options.fees ? 575 : 0;
    balance += credit ? value : -(value + fee);
    const when = new Date(2026, 8, 1 + Math.floor(i / 2), 8 + (i % 12), 5 + (i % 50));
    const acct = '****4821';
    const body = credit
      ? `Hisaabni ${acct} keessatti qarshii ${money(value)} galmeeffameera. Haftee amma: ${money(balance)} qarshii. Maqaa: ${name} irraa. Lakk ${ref}`
      : fee
        ? `Hisaabni ${acct} irraa qarshii ${money(value)} baasameera, tajaajila ${money(500)}, gibira ${money(75)}, waliigala ${money(value + fee)}. Haftee amma: ${money(balance)} qarshii. Gara ${name} tti. Lakk ${ref}`
        : `Hisaabni ${acct} irraa qarshii ${money(value)} baasameera. Haftee amma: ${money(balance)} qarshii. Gara ${name} tti. Lakk ${ref}`;
    messages.push({ id: String(i + 1), sender: 'DUKA-BANK', body, receivedAt: when });
    truth.push({ id: String(i + 1), direction: credit ? 'CREDIT' : 'DEBIT', amount: value, fee, balance, name });
  }
  return { messages, truth };
}
