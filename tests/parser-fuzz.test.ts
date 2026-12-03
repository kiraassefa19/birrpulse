import { RawSms } from '@/domain/transaction';
import { GenericSmsParser } from '@/infrastructure/parsers/generic.parser';

/**
 * Many invented but realistic bank messages, each with the amount, a balance, a reference number, a phone number and an
 * account number placed in the awkward spots (right before or after the amount, with or without a label). The reader
 * must always take the real amount, never an identifier. A fixed seed keeps it repeatable.
 */
let seed = 20261111;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = <T,>(xs: readonly T[]): T => xs[int(0, xs.length - 1)]!;
const digits = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? int(1, 9) : int(0, 9))).join('');

const NAMES = ['Tewodros Bekure Tsegaye', 'Abel Kebede', 'Shoa Supermarket', 'Selam Equb', 'MEKETAYE GIRMA GEBREWOLD', 'Tomoca Coffee'];
const group = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (birr: number, style: string) => (style === 'comma' ? group(birr) : style === 'plain' ? String(birr) : birr.toFixed(2));

interface Case { body: string; amount: number; balance: number; direction: 'DEBIT' | 'CREDIT' }

function make(): Case {
  const birr = pick([int(5, 99), int(100, 999), int(1000, 9999), int(10_000, 250_000)]);
  const bal = pick([int(0, 500), int(500, 9999), int(10_000, 400_000)]);
  const style = pick(['comma', 'plain', 'fixed']);
  const amt = money(birr, style);
  const balText = money(bal, pick(['comma', 'fixed']));
  const ref = digits(pick([6, 8, 9, 10, 12, 14]));
  const phone = pick(['09', '9', '2519', '+2519']) + digits(pick(['09', '9']).length === 2 ? 8 : 8);
  const acct = digits(pick([10, 13, 16]));
  const name = pick(NAMES);
  const date = pick(['10/11/26 08:39:32', '2026-11-10 08:39', '10-Nov-2026 08:39:32']);
  const sep = pick([' ', '', ':', ' : ']);
  const label = pick(['Ref No:', 'Ref:', 'Reference ', 'Txn ID ', 'Transaction No ', 'Receipt #', 'ID#', 'No ']);
  const cur = pick(['ETB', 'ETB ', 'Birr ', 'Br ']);
  const suffixCur = pick([' ETB', 'ETB', ' Birr']);
  const sent = pick(['sent to', 'paid to', 'transferred to', 'debited for']);
  const recv = pick(['received from', 'credited from', 'deposited by']);
  const credit = rand() < 0.3;
  const verb = credit ? recv : sent;
  const idBeforeAmount = pick([
    `${label}${ref} ${cur}${amt}`, // the reported bug: a reference, a space, then the amount with the currency in front
    `${label}${ref}${sep}${cur}${amt}`,
    `Acct ${acct} ${cur}${amt}`,
    `Tel ${phone} ${cur}${amt}`,
    `${phone} ${cur}${amt}`,
    `${ref} ${cur}${amt}`,
    `${cur}${amt}`,
  ]);
  const amountSuffix = rand() < 0.25;
  const core = amountSuffix ? `${amt}${suffixCur}` : idBeforeAmount;
  const tail = pick([
    `${verb} ${name}(${phone}) at ${date}, Your balance is ETB${balText}.`,
    `${verb} ${name} on ${date}. Balance: ${cur}${balText}`,
    `${verb} ${name}. Current balance ${cur}${balText}. Ref ${ref}`,
  ]);
  const head = pick(['[-EBIRR-COOPay-]\nWith ', 'Dear Customer, ', 'You have ', '']);
  return { body: `${head}${core},Charges: ETB0 ${tail}`.replace(',,', ','), amount: birr, balance: bal, direction: credit ? 'CREDIT' : 'DEBIT' };
}

describe('the flexible reader on thousands of invented messages', () => {
  const parser = new GenericSmsParser({ id: 'X', label: 'X', senders: ['x'], enabled: true, builtin: false });

  it.each([20261111, 7, 123456789, 987654321])('never takes a reference, phone or account number for the amount (seed %i)', (start) => {
    seed = start;
    const wrong: string[] = [];
    let read = 0;
    for (let i = 0; i < 4000; i++) {
      const c = make();
      const t = parser.parse({ id: `f${i}`, sender: 'x', body: c.body, receivedAt: new Date(2026, 10, 10, 8, 40) });
      if (!t) continue;
      read++;
      const problems = [
        t.amount !== Math.round(c.amount * 100) ? `amount ${t.amount / 100} instead of ${c.amount}` : '',
        t.balanceAfter !== undefined && t.balanceAfter !== Math.round(c.balance * 100) ? `balance ${t.balanceAfter / 100} instead of ${c.balance}` : '',
        t.direction !== c.direction ? `${t.direction} instead of ${c.direction}` : '',
      ].filter(Boolean);
      if (problems.length > 0) wrong.push(`${problems.join('; ')} :: ${c.body.replace(/\n/g, ' | ')}`);
    }
    expect(read).toBeGreaterThan(3000); // it reads most of them at all
    expect(wrong.slice(0, 8)).toEqual([]);
  });
});
