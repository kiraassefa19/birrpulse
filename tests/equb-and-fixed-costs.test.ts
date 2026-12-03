import { summarizePeriod } from '@/application/analytics/analytics-service';
import { Bill } from '@/application/bills';
import { applyEqubs, Equb, equbPaidKey, equbReminders, equbStatus, formatDay, roundDue, sanitizeEqubs } from '@/application/equb';
import { planCycle } from '@/application/pay-cycle';
import { sanitizeSettings } from '@/application/settings';
import { cloneBuckets, DEFAULT_BUCKETS } from '@/domain/budget';
import { formatEtb } from '@/domain/money';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `s${n}`, isInternal: false, ...o,
});
const at = (m: number, d: number, h = 12) => new Date(2026, m, d, h);
const salary = (m: number, d: number, birr = 30_000) => tx({ direction: 'CREDIT', isSalary: true, amount: birr * 100, counterparty: 'EMPLOYER', occurredAt: at(m, d, 9) });
const spend = (m: number, d: number, birr: number, o: Partial<Transaction> = {}) => tx({ amount: birr * 100, occurredAt: at(m, d, 14), bucket: 'FOOD', ...o });
const buckets = cloneBuckets(DEFAULT_BUCKETS);
/** The same buckets with no monthly-fixed ones, for tests about bills and equb alone. */
const noFixed = buckets.map((b) => ({ ...b, fixed: false }));

/** 5,000 ETB a month to "Selam Equb", 12 members, from 1 Oct 2026. */
const equb: Equb = { id: 'eq1', name: 'Office equb', amount: 500_000, frequency: 'MONTHLY', members: 12, start: '2026-10-01', payee: 'Selam Equb' };
const contribution = (m: number, d: number, o: Partial<Transaction> = {}) => tx({ amount: 500_000, counterparty: 'SELAM EQUB', occurredAt: at(m, d), ...o });

describe('the equb schedule', () => {
  it('falls on the same day each month, or the month\'s last day when it is shorter', () => {
    const e = { start: '2027-01-31', frequency: 'MONTHLY' as const };
    expect([1, 2, 3].map((r) => formatDay(roundDue(e, r)))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(formatDay(roundDue({ start: '2026-10-01', frequency: 'WEEKLY' }, 3))).toBe('2026-10-15');
    expect(formatDay(roundDue({ start: '2026-10-01', frequency: 'DAILY' }, 31))).toBe('2026-10-31');
  });
});

describe('equb rounds', () => {
  it('matches each contribution to the collector to one round, early or late', () => {
    const s = equbStatus(equb, [contribution(8, 28), contribution(10, 9)], at(10, 10)); // Oct paid early, Nov paid late
    expect(s.rounds.slice(0, 3).map((r) => r.state)).toEqual(['PAID', 'PAID', 'UPCOMING']);
    expect(s).toMatchObject({ paidCount: 2, contributed: 1_000_000, pot: 6_000_000, lateCount: 0 });
    expect(s.next?.round).toBe(3);
  });

  it('flags a round as late after its grace days, and lets the user mark a cash contribution', () => {
    const late = equbStatus(equb, [contribution(9, 1)], at(10, 8));
    expect(late.rounds[1]!.state).toBe('LATE');
    expect(late.next?.round).toBe(2);
    const cash = equbStatus(equb, [contribution(9, 1)], at(10, 8), [equbPaidKey('eq1', 2)]);
    expect(cash.rounds[1]).toMatchObject({ state: 'PAID', manual: true });
  });

  it('ignores other payees, other amounts, and a nameless daily equb that would match every coffee', () => {
    const s = equbStatus(equb, [tx({ amount: 500_000, counterparty: 'SOMEONE ELSE', occurredAt: at(9, 1) }), contribution(9, 1, { amount: 50_000 })], at(9, 2));
    expect(s.paidCount).toBe(0);
    const daily: Equb = { ...equb, frequency: 'DAILY', amount: 10_000, payee: undefined };
    expect(equbStatus(daily, [tx({ amount: 10_000, counterparty: 'Cafe', occurredAt: at(9, 1) })], at(9, 1)).paidCount).toBe(0);
  });

  it('spots the payout from the collector and works out what is still owed after it', () => {
    const won = tx({ direction: 'CREDIT', amount: 6_000_000, counterparty: 'Selam Equb', occurredAt: at(10, 3) });
    const s = equbStatus(equb, [contribution(9, 1), contribution(10, 1), won], at(10, 5));
    expect(s.payout).toMatchObject({ state: 'RECEIVED', tx: won });
    expect(s.owedAfterPayout).toBe(10 * 500_000); // rounds 3 to 12
  });

  it('expects the payout on the member\'s round when it is known, and accepts a payout marked by hand', () => {
    expect(equbStatus({ ...equb, myRound: 4 }, [], at(9, 1)).payout).toMatchObject({ state: 'EXPECTED', round: 4, at: new Date(2027, 0, 1) });
    expect(equbStatus({ ...equb, payoutReceived: '2026-11-02' }, [], at(10, 5)).payout).toMatchObject({ state: 'RECEIVED', at: new Date(2026, 10, 2) });
    expect(equbStatus(equb, [], at(9, 1)).payout.state).toBe('UNKNOWN');
  });
});

describe('equb money in the rest of the app', () => {
  it('files contributions under Savings and marks the payout, unless the user chose a bucket by hand', () => {
    const c = contribution(9, 1, { bucket: 'OTHER' });
    const mine = contribution(10, 1, { bucket: 'FAMILY' });
    const won = tx({ direction: 'CREDIT', amount: 6_000_000, counterparty: 'Selam Equb', occurredAt: at(10, 3) });
    const out = applyEqubs([c, mine, won], [equb], 'SAVINGS', (t) => t.id === mine.id, at(10, 5));
    expect(out[0]).toMatchObject({ equb: 'eq1', bucket: 'SAVINGS' });
    expect(out[1]).toMatchObject({ equb: 'eq1', bucket: 'FAMILY' });
    expect(out[2]).toMatchObject({ equb: 'eq1', equbPayout: true });
  });

  it('never lets a payout inflate the month\'s bucket limits', () => {
    const won = tx({ direction: 'CREDIT', amount: 6_000_000, counterparty: 'Selam Equb', occurredAt: at(9, 3), equbPayout: true });
    const s = summarizePeriod([salary(9, 1), won], at(9, 1, 0), at(10, 1, 0), buckets);
    expect(s.income).toBe(9_000_000); // still shown as money in
    expect(s.budgetBase).toBe(3_000_000); // but limits come from the salary alone
  });

  it('survives saving: bad equbs are dropped and hand-marked rounds kept', () => {
    const saved = sanitizeSettings(JSON.parse(JSON.stringify({ equbs: [equb, { ...equb, id: 'bad', members: 1 }, { ...equb, id: 'x', start: 'soon' }], equbPaid: ['eq1:2', 'eq1:2', 'nonsense'] })));
    expect(saved.equbs).toEqual([equb]);
    expect(saved.equbPaid).toEqual(['eq1:2']);
    expect(sanitizeEqubs([{ ...equb, myRound: 99 }])[0]!.myRound).toBeUndefined();
  });

  it('reminds the day before and once when late, but never for a daily equb', () => {
    const due = equbReminders([equbStatus(equb, [contribution(9, 1)], at(9, 31))], at(9, 31), formatEtb);
    expect(due.map((r) => r.id)).toEqual(['equb:eq1:2:soon']);
    expect(equbReminders([equbStatus(equb, [contribution(9, 1)], at(10, 9))], at(10, 9), formatEtb).map((r) => r.id)).toEqual(['equb:eq1:2:late']);
    const daily: Equb = { ...equb, frequency: 'DAILY', amount: 10_000 };
    expect(equbReminders([equbStatus(daily, [], at(9, 5))], at(9, 5), formatEtb)).toEqual([]);
  });
});

describe('the daily plan keeps fixed monthly costs out of per-day figures', () => {
  const rent: Bill = { id: 'rent', name: 'Rent', amount: 1_000_000, dayFrom: 1, dayTo: 5, payee: 'LANDLORD', bucket: 'HOUSING' };
  const now = at(9, 5, 18); // 5 Oct, evening
  const coffee = [1, 2, 3, 4, 5].map((d) => spend(9, d, 150));
  const paidRent = spend(9, 2, 10_000, { counterparty: 'Landlord', bucket: 'HOUSING' });

  it('does not treat rent paid on day 2 as "spending too fast"', () => {
    const plan = planCycle([salary(9, 1), paidRent, ...coffee], { buckets, now, bills: [rent] });
    expect(plan.fixedSpent).toBe(1_000_000);
    expect(plan.flexibleSpent).toBe(75_000);
    expect(plan.avgDailySpend).toBe(15_000); // 150 a day, not (10,000 + 750) / 5
    expect(plan.pace).not.toBe('AHEAD');
    expect(plan.projectedOver).toBe(false);
  });

  it('spreads only what is left after the monthly buckets over the remaining days', () => {
    const plan = planCycle([salary(9, 1), paidRent, ...coffee], { buckets, now, bills: [rent] });
    // 85% of 30,000 is for spending. Housing (6,600 limit, 10,000 paid), Utilities (2,100) and Education (1,200) are
    // monthly, so 13,300 comes off before the rest is shared over the 27 days left.
    expect(plan.spendBudget).toBe(2_550_000);
    expect(plan.flexibleBudget).toBe(1_220_000);
    expect(plan.dailyAllowance).toBe(Math.round((1_220_000 - 60_000) / 27));
    expect(plan.spentToday).toBe(15_000);
    expect(plan.reserved).toBe(330_000); // utilities and school fees, not paid yet
  });

  it('sets the rent aside from day one, so paying it does not change what is safe to spend', () => {
    const before = planCycle([salary(9, 1), ...coffee], { buckets, now });
    const rentOk = spend(9, 5, 6_000, { counterparty: 'Landlord', bucket: 'HOUSING' });
    const after = planCycle([salary(9, 1), ...coffee, rentOk], { buckets, now });
    expect(after.dailyAllowance).toBe(before.dailyAllowance);
    expect(after.leftToday).toBe(before.leftToday);
    expect(after.avgDailySpend).toBe(before.avgDailySpend);
    expect(after.pace).toBe(before.pace);
    expect(after.reserved).toBe(before.reserved - 600_000);
  });

  it('lets a bucket be switched to day-to-day spending', () => {
    const daily = buckets.map((b) => (b.id === 'HOUSING' ? { ...b, fixed: false } : b));
    expect(planCycle([salary(9, 1)], { buckets: daily, now }).flexibleBudget - planCycle([salary(9, 1)], { buckets, now }).flexibleBudget).toBe(660_000);
  });

  it('takes rent above the Housing limit out of day-to-day money too', () => {
    const big = spend(9, 2, 9_000, { counterparty: 'Landlord', bucket: 'HOUSING' }); // 2,400 over the 6,600 limit
    expect(planCycle([salary(9, 1), big], { buckets, now }).flexibleBudget).toBe(planCycle([salary(9, 1)], { buckets, now }).flexibleBudget - 240_000);
  });

  it('recognises rent paid every month even when it was never set up as a bill', () => {
    const history = [6, 7, 8].map((m) => spend(m, 2, 10_000, { counterparty: 'Landlord', bucket: 'HOUSING' }));
    const plan = planCycle([...history, salary(8, 1), salary(9, 1), paidRent, ...coffee], { buckets, now });
    expect(plan.fixedSpent).toBe(1_000_000);
    expect(plan.avgDailySpend).toBe(15_000);
  });

  it('sets aside equb contributions the savings share cannot cover', () => {
    const big: Equb = { ...equb, amount: 600_000, start: '2026-10-20' }; // 6,000 due on the 20th; savings share is 4,500
    const plan = planCycle([salary(9, 1), ...coffee], { buckets: noFixed, now, equbs: [big] });
    expect(plan.equbDue).toBe(600_000);
    expect(plan.reserved).toBe(600_000 - 450_000);
    expect(plan.equbs[0]!.next?.round).toBe(1);
  });

  it('keeps the balance runway honest by setting aside what is still due', () => {
    const plan = planCycle([salary(9, 1), ...coffee], { buckets: noFixed, now, bills: [{ ...rent, dayFrom: 20, dayTo: 22 }], balance: 1_100_000 });
    // 11,000 in the bank, 10,000 promised to the landlord: 1,000 left at 150 a day lasts 6 days.
    expect(plan.runwayDays).toBe(6);
    expect(plan.runsOutBeforePayday).toBe(true);
  });
});
