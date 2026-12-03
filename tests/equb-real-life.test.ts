import { Equb, equbPaidKey, equbReminders, equbStatus, sanitizeEqubs } from '@/application/equb';
import { checkEqubDraft, equbLine, equbToDraft, movesMarkedRounds, newEqubDraft, startedBeforeToday } from '@/application/equb-form';
import { planCycle } from '@/application/pay-cycle';
import { formatEtb } from '@/domain/money';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({ id: `q${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 500_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `q${n}`, isInternal: false, ...o });
const at = (m: number, d: number) => new Date(2026, m, d, 12);
const monthly: Equb = { id: 'eq', name: 'Office equb', amount: 500_000, frequency: 'MONTHLY', members: 12, start: '2026-04-01', payee: 'Selam Equb' };
const daily: Equb = { id: 'dq', name: 'Market equb', amount: 10_000, frequency: 'DAILY', members: 100, start: '2026-10-01', cash: true };
const states = (s: ReturnType<typeof equbStatus>) => s.rounds.map((r) => r.state);

describe('joining an equb that is already running', () => {
  const now = at(9, 20); // 20 Oct: rounds 1 to 7 (April to October) are due

  it('shows every earlier round as late when nothing says they were paid', () => {
    expect(equbStatus(monthly, [], now).lateCount).toBe(7); // April to October, all unmatched
  });

  it('counts the rounds up to the day the member joined as paid, and carries on normally after', () => {
    const joined = { ...monthly, paidThrough: '2026-10-20' };
    const s = equbStatus(joined, [], now);
    expect(s.lateCount).toBe(0);
    expect(s.paidCount).toBe(7);
    expect(s.rounds[0]).toMatchObject({ state: 'PAID', assumed: true });
    expect(s.contributed).toBe(7 * 500_000);
    // The next round, in November, is an ordinary upcoming one that is not assumed.
    expect(equbStatus(joined, [], at(10, 10)).rounds[7]).toMatchObject({ state: 'LATE' });
  });

  it('prefers a real payment over the assumption', () => {
    const real = tx({ counterparty: 'SELAM EQUB', occurredAt: at(3, 1) });
    expect(equbStatus({ ...monthly, paidThrough: '2026-10-20' }, [real], now).rounds[0]).toMatchObject({ state: 'PAID', paidBy: real });
  });

  it('offers it for an equb whose first day has passed, and not for one starting today', () => {
    expect(startedBeforeToday({ start: '2026-04-01' }, now)).toBe(true);
    expect(startedBeforeToday({ start: '2026-10-20' }, now)).toBe(false);
    expect(startedBeforeToday({ start: 'soon' }, now)).toBe(false);
  });
});

describe('an equb paid in cash', () => {
  it('counts each round as paid on its day, so nothing is ever late and nothing is set aside twice', () => {
    const s = equbStatus(daily, [], at(9, 11)); // day 11
    expect(states(s).slice(0, 11).every((x) => x === 'PAID')).toBe(true);
    expect(states(s)[11]).toBe('UPCOMING');
    expect(s).toMatchObject({ lateCount: 0, paidCount: 11, contributed: 110_000 });
  });

  it('keeps the daily plan from piling up a late contribution every day', () => {
    const salary = tx({ direction: 'CREDIT', isSalary: true, amount: 3_000_000, counterparty: 'EMPLOYER', occurredAt: at(9, 1) });
    const cash = planCycle([salary], { now: at(9, 20), equbs: [daily] });
    const bank = planCycle([salary], { now: at(9, 20), equbs: [{ ...daily, cash: undefined, payee: 'Collector' }] });
    expect(bank.equbDue).toBeGreaterThan(cash.equbDue); // the bank one looks 19 days behind
    expect(cash.equbs[0]!.lateCount).toBe(0);
  });

  it('survives saving, and shows in the form and the card line', () => {
    expect(sanitizeEqubs([{ ...daily, paidThrough: '2026-10-05' }])[0]).toMatchObject({ cash: true, paidThrough: '2026-10-05' });
    expect(sanitizeEqubs([{ ...daily, paidThrough: 'later' }])[0]!.paidThrough).toBeUndefined();
    const draft = { ...equbToDraft(daily), amount: '100', members: '100' };
    expect(draft.cash).toBe(true);
    expect(checkEqubDraft(draft, () => 'x').equb).toMatchObject({ cash: true, paidThrough: undefined });
    expect(checkEqubDraft({ ...newEqubDraft(at(9, 20)), name: 'A', amount: '100', members: '5', paidThrough: '2026-10-20' }, () => 'x').equb!.paidThrough).toBe('2026-10-20');
    expect(equbLine(daily, formatEtb)).toContain('· cash');
  });
});

describe('reminders about your turn', () => {
  const mine: Equb = { ...monthly, myRound: 7, start: '2026-04-01', paidThrough: '2026-10-20' };
  const remind = (now: Date) => equbReminders([equbStatus(mine, [], now)], now, formatEtb).map((r) => r.id);

  it('comes a few days before the turn, with the pot in it, and not weeks ahead', () => {
    const next: Equb = { ...mine, myRound: 8 }; // round 8 is 1 November
    const soon = equbReminders([equbStatus(next, [], at(9, 29))], at(9, 29), formatEtb);
    expect(soon.map((r) => r.id)).toEqual(['equb:eq:payout:soon']);
    expect(soon[0]!.title).toBe('Office equb: your turn is in 3 days');
    expect(soon[0]!.body).toContain('60,000');
    expect(equbReminders([equbStatus(next, [], at(9, 20))], at(9, 20), formatEtb).map((r) => r.id)).toEqual([]); // 12 days away
  });

  it('asks whether the payout arrived when the turn has passed and nothing was marked', () => {
    expect(remind(at(9, 5))).toContain('equb:eq:payout:late');
    expect(remind(at(9, 25))).not.toContain('equb:eq:payout:late'); // too long ago to nag about
  });

  it('is sent for a daily equb too, unlike contribution reminders', () => {
    const d: Equb = { ...daily, myRound: 4 }; // 4 Oct
    const ids = equbReminders([equbStatus(d, [], at(9, 2))], at(9, 2), formatEtb).map((r) => r.id);
    expect(ids).toEqual(['equb:dq:payout:soon']);
  });

  it('stops once the payout is marked received', () => {
    const got: Equb = { ...mine, payoutReceived: '2026-10-02' };
    expect(equbReminders([equbStatus(got, [], at(9, 5))], at(9, 5), formatEtb).map((r) => r.id)).toEqual([]);
  });
});

describe('changing the schedule of an equb with rounds marked by hand', () => {
  const marked = [equbPaidKey('eq', 3)];

  it('warns when the start day, frequency or members change, but not for other edits', () => {
    expect(movesMarkedRounds(monthly, { ...monthly, start: '2026-05-01' }, marked)).toBe(true);
    expect(movesMarkedRounds(monthly, { ...monthly, frequency: 'WEEKLY' }, marked)).toBe(true);
    expect(movesMarkedRounds(monthly, { ...monthly, members: 10 }, marked)).toBe(true);
    expect(movesMarkedRounds(monthly, { ...monthly, name: 'Renamed', amount: 600_000, payee: 'Other' }, marked)).toBe(false);
  });

  it('stays quiet when nothing was marked, or the marks belong to another equb', () => {
    expect(movesMarkedRounds(monthly, { ...monthly, start: '2026-05-01' }, [])).toBe(false);
    expect(movesMarkedRounds(monthly, { ...monthly, start: '2026-05-01' }, [equbPaidKey('other', 2)])).toBe(false);
  });
});
