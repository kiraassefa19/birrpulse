import { Equb, equbPaidKey, equbStatus, sanitizeEqubs } from '@/application/equb';
import { birr, checkEqubDraft, equbLine, equbToDraft, newEqubDraft, recentPayees, roundToMark, roundsToShow } from '@/application/equb-form';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `s${n}`, isInternal: false, ...o,
});
const at = (m: number, d: number) => new Date(2026, m, d, 12);
const equb: Equb = { id: 'eq1', name: 'Office equb', amount: 500_000, frequency: 'MONTHLY', members: 12, start: '2026-10-01', payee: 'Selam Equb' };
const draft = { ...newEqubDraft(at(9, 1)), name: 'Office equb', amount: '5,000', members: '12' };

describe('equb form', () => {
  it('builds an equb that survives sanitising unchanged', () => {
    const { equb: e, errors, pot } = checkEqubDraft({ ...draft, payee: ' Selam Equb ', myRound: '3' }, () => 'new');
    expect(errors).toEqual({});
    expect(pot).toBe(6_000_000);
    expect(e).toMatchObject({ id: 'new', amount: 500_000, members: 12, start: '2026-10-01', payee: 'Selam Equb', myRound: 3 });
    expect(sanitizeEqubs([e])).toEqual([e]);
  });

  it('waits quietly for empty fields but explains what is wrong with typed ones', () => {
    expect(checkEqubDraft(newEqubDraft(at(9, 1)))).toEqual({ errors: {}, equb: undefined, pot: undefined });
    const { equb: e, errors } = checkEqubDraft({ ...draft, amount: 'abc', members: '1', myRound: 'x', payout: '0' });
    expect(e).toBeUndefined();
    expect(Object.keys(errors).sort()).toEqual(['amount', 'members', 'myRound', 'payout']);
    expect(checkEqubDraft({ ...draft, members: '401' }).errors.members).toMatch(/400/);
    expect(checkEqubDraft({ ...draft, myRound: '13' }).errors.myRound).toBe('A round from 1 to 12');
  });

  it('round-trips an existing equb, keeping its id and a hand-marked payout', () => {
    const saved: Equb = { ...equb, payout: 5_850_050, myRound: 2, payoutReceived: '2026-11-01' };
    expect(checkEqubDraft(equbToDraft(saved)).equb).toEqual(saved);
  });

  it('describes an equb in one short line', () => {
    expect(equbLine(equb)).toBe('5,000 ETB monthly · 12 members');
    expect(birr(25_050)).toBe('250.50 ETB');
  });
});

describe('equb rounds view', () => {
  it('offers the oldest unpaid round to mark, never an upcoming one', () => {
    expect(roundToMark(equbStatus(equb, [], at(10, 20)))?.round).toBe(1);
    expect(roundToMark(equbStatus(equb, [], at(9, 20), [equbPaidKey('eq1', 1)]))).toBeUndefined();
  });

  it('lists a handful of rounds for a daily equb instead of hundreds', () => {
    const daily: Equb = { ...equb, frequency: 'DAILY', members: 300, myRound: 200 };
    const { rows, hidden } = roundsToShow(equbStatus(daily, [], at(9, 10), ['eq1:1', 'eq1:2', 'eq1:3', 'eq1:4', 'eq1:5', 'eq1:6', 'eq1:7', 'eq1:8']), at(9, 10));
    expect(rows.map((r) => r.round)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 200]);
    expect(hidden).toBe(300 - rows.length);
    expect(roundsToShow(equbStatus(equb, [], at(9, 10)), at(9, 10)).rows).toHaveLength(12);
  });
});

describe('equb helpers', () => {
  it('suggests recent payees as collectors, once each and newest first', () => {
    const txs = [
      tx({ counterparty: 'SELAM EQUB', occurredAt: at(8, 1) }),
      tx({ counterparty: 'Abebe Kebede', occurredAt: at(9, 2) }),
      tx({ counterparty: 'selam equb', occurredAt: at(9, 3) }),
      tx({ counterparty: 'My savings', occurredAt: at(9, 4), isInternal: true }),
      tx({ counterparty: 'Employer', direction: 'CREDIT', occurredAt: at(9, 5) }),
    ];
    expect(recentPayees(txs)).toEqual(['selam equb', 'Abebe Kebede']);
  });
});
