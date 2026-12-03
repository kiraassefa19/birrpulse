import { Equb, equbStatus } from '@/application/equb';
import { equbDueLabel, equbPayoutLine, equbRoundLabel, equbTone, joinLine, shortDay, sortEqubsByUrgency } from '@/application/equb-view';
import { formatEtb } from '@/domain/money';
import { Transaction } from '@/domain/transaction';

let n = 0;
const at = (m: number, d: number, h = 12) => new Date(2026, m, d, h);
const pay = (m: number, d: number, o: Partial<Transaction> = {}): Transaction => ({
  id: `v${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 500_000, counterparty: 'SELAM EQUB', occurredAt: at(m, d), sourceSmsId: `s${n}`, isInternal: false, ...o,
});

/** 5,000 ETB a month, 12 members, from 1 Oct 2026. */
const monthly: Equb = { id: 'm', name: 'Office equb', amount: 500_000, frequency: 'MONTHLY', members: 12, start: '2026-10-01', payee: 'Selam Equb' };
const money = (s: number) => formatEtb(s);

describe('equb round and due labels', () => {
  it('names the round the group is on, before it starts and once it is over', () => {
    expect(equbRoundLabel(equbStatus(monthly, [], at(8, 20)), at(8, 20))).toBe('Starts 1 Oct');
    expect(equbRoundLabel(equbStatus(monthly, [pay(9, 1)], at(10, 15)), at(10, 15))).toBe('Round 2 of 12');
    const short: Equb = { ...monthly, members: 2 };
    expect(equbRoundLabel(equbStatus(short, [pay(9, 1), pay(10, 1)], at(10, 20)), at(10, 20))).toBe('All 2 rounds paid');
  });

  it('says when the next contribution is due: today, tomorrow, a weekday this week, or a date', () => {
    expect(equbDueLabel(equbStatus(monthly, [pay(9, 1)], at(10, 1)), at(10, 1))).toBe('Due today');
    expect(equbDueLabel(equbStatus(monthly, [pay(9, 1)], at(9, 31)), at(9, 31))).toBe('Tomorrow');
    expect(equbDueLabel(equbStatus(monthly, [pay(9, 1)], at(9, 28)), at(9, 28))).toBe('Sun 1 Nov');
    expect(equbDueLabel(equbStatus(monthly, [pay(9, 1)], at(9, 10)), at(9, 10))).toBe('1 Nov');
  });

  it('flags late rounds with the date they fell due, and counts several', () => {
    expect(equbDueLabel(equbStatus(monthly, [pay(9, 1)], at(10, 8)), at(10, 8))).toBe('Late since 1 Nov');
    expect(equbDueLabel(equbStatus(monthly, [], at(10, 8)), at(10, 8))).toBe('Late since 1 Oct · 2 rounds late');
  });

  it('shows the year only for dates in another year', () => {
    expect(shortDay(new Date(2027, 2, 3), new Date(2026, 9, 1))).toBe('3 Mar 2027');
    expect(shortDay(new Date(2026, 2, 3), new Date(2026, 9, 1))).toBe('3 Mar');
  });
});

describe('equb payout line', () => {
  it('says the turn is unknown until the user sets it', () => {
    expect(equbPayoutLine(equbStatus(monthly, [], at(9, 2)), at(9, 2))).toEqual(['Turn not known yet']);
  });

  it('gives the expected round, date and pot', () => {
    const s = equbStatus({ ...monthly, myRound: 6 }, [pay(9, 1)], at(9, 2));
    expect(joinLine(equbPayoutLine(s, at(9, 2)), money)).toBe(`Your turn: round 6 · ~1 Mar 2027 · ${money(6_000_000)}`);
  });

  it('after the payout, says what came in and what is still owed', () => {
    const won = pay(10, 3, { direction: 'CREDIT', amount: 6_000_000 });
    const s = equbStatus(monthly, [pay(9, 1), pay(10, 1), won], at(10, 5));
    expect(joinLine(equbPayoutLine(s, at(10, 5)), money)).toBe(`Received ${money(6_000_000)} · still owe ${money(5_000_000)}`);
  });

  it('keeps amounts as numbers so the screen can hide them', () => {
    const s = equbStatus({ ...monthly, myRound: 6 }, [], at(9, 2));
    expect(equbPayoutLine(s, at(9, 2)).filter((p) => typeof p !== 'string')).toEqual([{ amount: 6_000_000 }]);
  });
});

describe('equb order on Home', () => {
  it('puts late first, then due today, then the soonest upcoming, and finished last', () => {
    const now = at(10, 8);
    const late = equbStatus({ ...monthly, id: 'late', name: 'Late' }, [pay(9, 1)], now); // Nov round unpaid past grace
    const soon = equbStatus({ ...monthly, id: 'soon', name: 'Soon', frequency: 'WEEKLY', start: '2026-11-10', payee: 'X' }, [], now);
    const today = equbStatus({ ...monthly, id: 'today', name: 'Today', frequency: 'WEEKLY', start: '2026-11-08', payee: 'X' }, [], now);
    const later = equbStatus({ ...monthly, id: 'later', name: 'Later', start: '2026-12-01', payee: 'X' }, [], now);
    const done = equbStatus({ ...monthly, id: 'done', name: 'Done', members: 2, start: '2026-08-01' }, [pay(7, 1), pay(8, 1)], now);
    const order = sortEqubsByUrgency([done, later, soon, today, late]).map((s) => s.equb.id);
    expect(order).toEqual(['late', 'today', 'soon', 'later', 'done']);
    expect([late, today, soon, done].map(equbTone)).toEqual(['bad', 'warn', 'ok', 'done']);
  });
});
