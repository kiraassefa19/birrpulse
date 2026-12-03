import { addMove } from '@/application/bucket-moves';
import { isMarkedMonthly, monthlyItems, monthlyLine, sanitizeMonthly, setMonthly, suggestMonthlyPayments } from '@/application/monthly-payments';
import { planCycle } from '@/application/pay-cycle';
import { sanitizeSettings } from '@/application/settings';
import { cloneBuckets, DEFAULT_BUCKETS } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `m${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `m${n}`, isInternal: false, ...o,
});
const at = (m: number, d: number) => new Date(2026, m, d, 12);
const salary = (m: number, d: number, birr = 30_000) => tx({ direction: 'CREDIT', isSalary: true, amount: birr * 100, counterparty: 'EMPLOYER', occurredAt: at(m, d) });
/** Rent sent to a person: no bucket keyword matches a name like this, so it stays unsorted. */
const rent = (m: number, d: number, birr = 9_000) => tx({ amount: birr * 100, counterparty: 'ABEBE KEBEDE', occurredAt: at(m, d) });
const coffee = (m: number, d: number) => tx({ amount: 15_000, counterparty: 'Cafe', kind: 'PAYMENT', bucket: 'FOOD', occurredAt: at(m, d) });
const buckets = cloneBuckets(DEFAULT_BUCKETS);

describe('marking a payment as monthly', () => {
  const t = rent(9, 3);

  it('applies to every payment to that name, and can be undone', () => {
    const marks = setMonthly([], t, true);
    expect(marks).toEqual(['payee:abebe kebede']);
    expect(isMarkedMonthly(rent(10, 3), marks)).toBe(true); // next month's, same name in different case
    expect(isMarkedMonthly({ ...rent(10, 3), counterparty: 'abebe kebede ' }, marks)).toBe(true);
    expect(isMarkedMonthly(coffee(9, 3), marks)).toBe(false);
    expect(setMonthly(marks, t, false)).toEqual([]);
  });

  it('applies to one payment only when it has no name', () => {
    const nameless = tx({ counterparty: undefined });
    const marks = setMonthly([], nameless, true);
    expect(marks).toEqual([`tx:${nameless.id}`]);
    expect(isMarkedMonthly(nameless, marks)).toBe(true);
    expect(isMarkedMonthly(tx({ counterparty: undefined }), marks)).toBe(false);
  });

  it('survives a reload, dropping junk', () => {
    expect(sanitizeSettings(JSON.parse(JSON.stringify({ monthlyPayees: ['payee:abebe', 'payee:abebe', 'tx:t1', 'rubbish', 7, 'payee:'] }))).monthlyPayees).toEqual(['payee:abebe', 'tx:t1']);
    expect(sanitizeMonthly('nope')).toEqual([]);
  });
});

describe('the daily plan with rent sent to a landlord', () => {
  const now = at(9, 6); // 6 Oct: rent paid on the 3rd
  const base = [salary(9, 1), rent(9, 3), coffee(9, 4), coffee(9, 5)];
  const marks = ['payee:abebe kebede'];

  it('counts the rent as everyday spending until it is marked monthly', () => {
    const plan = planCycle(base, { buckets, now });
    expect(plan.fixedSpent).toBe(0);
    expect(plan.flexibleSpent).toBe(900_000 + 30_000);
  });

  it('keeps it out of the daily figures once marked', () => {
    const before = planCycle(base, { buckets, now });
    const plan = planCycle(base, { buckets, now, monthlyPayees: marks });
    expect(plan.fixedSpent).toBe(900_000);
    expect(plan.flexibleSpent).toBe(30_000);
    // The budget is one fixed total, so once the rent is paid the daily figure is the same either way. What was wrong
    // is everything built on "spent so far": the average per day, the pace and the projection.
    expect(plan.dailyAllowance).toBe(before.dailyAllowance);
    expect(plan.avgDailySpend).toBeLessThan(before.avgDailySpend);
    expect(plan.avgDailySpend).toBe(Math.round(30_000 / 6));
    expect(plan.projectedSpend).toBeLessThan(before.projectedSpend);
    expect(plan.monthlyItems).toEqual([expect.objectContaining({ name: 'ABEBE KEBEDE', paid: true, amount: 900_000 })]);
  });

  it('does not change what is safe to spend when the rent is paid, because it was already set aside', () => {
    // Next month, before and after the rent goes out.
    const history = [salary(9, 1), rent(9, 3), salary(10, 1)];
    const when = at(10, 5);
    const before = planCycle(history, { buckets, now: when, monthlyPayees: marks });
    const after = planCycle([...history, rent(10, 4)], { buckets, now: when, monthlyPayees: marks });
    expect(before.monthlyItems).toEqual([expect.objectContaining({ paid: false, amount: 900_000 })]);
    expect(before.reserved).toBeGreaterThanOrEqual(900_000);
    expect(after.dailyAllowance).toBe(before.dailyAllowance);
    expect(after.avgDailySpend).toBe(before.avgDailySpend);
    expect(after.reserved).toBe(before.reserved - 900_000);
  });

  it('lowers what is safe to spend before the rent is paid, instead of letting it be spent on groceries', () => {
    const history = [salary(9, 1), rent(9, 3), salary(10, 1)];
    const when = at(10, 5); // rent is due but not paid yet
    const unmarked = planCycle(history, { buckets, now: when });
    const marked = planCycle(history, { buckets, now: when, monthlyPayees: marks });
    expect(marked.dailyAllowance).toBeLessThan(unmarked.dailyAllowance);
    expect(Math.round((unmarked.dailyAllowance - marked.dailyAllowance) * unmarked.cycle.daysLeft)).toBeGreaterThanOrEqual(890_000);
  });

  it('does not set the rent aside twice when it already sits in a monthly bucket or a bill', () => {
    const inHousing = rent(9, 3);
    const history = [salary(9, 1), { ...inHousing, bucket: 'HOUSING' }, salary(10, 1)];
    const items = monthlyItems(history, marks, buckets, at(10, 1), at(11, 1), at(10, 5));
    expect(items).toEqual([]); // Housing already sets its whole limit aside
    const unsorted = [salary(9, 1), rent(9, 3), salary(10, 1)];
    expect(monthlyItems(unsorted, marks, buckets, at(10, 1), at(11, 1), at(10, 5), new Set(['abebe kebede']))).toEqual([]); // a bill covers it
  });

  it('forgets a payee that stopped paying long ago', () => {
    expect(monthlyItems([rent(2, 3)], marks, buckets, at(9, 1), at(10, 1), at(9, 6))).toEqual([]);
  });

  it('lists what is paid and what is still to come on the plan card', () => {
    const line = monthlyLine([{ key: 'a', name: 'Landlord', amount: 900_000, paid: true, day: 3 }, { key: 'b', name: 'Tutor', amount: 300_000, paid: false, day: 5 }]);
    expect(line).toBe('Tutor to pay · Landlord paid');
    expect(monthlyLine([1, 2, 3, 4, 5].map((i) => ({ key: `${i}`, name: `P${i}`, amount: i, paid: false, day: 1 })), 2)).toBe('P5 to pay · P4 to pay · +3 more');
    expect(monthlyLine([])).toBe('');
  });
});

describe('asking whether a payment is monthly', () => {
  const twoMonths = [rent(8, 3), rent(9, 3)];
  const now = at(9, 20);

  it('offers a payee paid about the same a month apart after only two payments', () => {
    expect(suggestMonthlyPayments(twoMonths, [], buckets, [], now)).toEqual([expect.objectContaining({ kind: 'monthlyPayment', payee: 'ABEBE KEBEDE', payeeKey: 'abebe kebede', amount: 900_000, count: 2 })]);
  });

  it('stays quiet once marked or declined, and for things that are not monthly', () => {
    expect(suggestMonthlyPayments(twoMonths, ['payee:abebe kebede'], buckets, [], now)).toEqual([]);
    expect(suggestMonthlyPayments(twoMonths, [], buckets, ['monthly:abebe kebede'], now)).toEqual([]);
    expect(suggestMonthlyPayments([rent(8, 3), rent(9, 20)], [], buckets, [], now)).toEqual([]); // 48 days apart
    expect(suggestMonthlyPayments([rent(8, 3, 9_000), rent(9, 3, 4_000)], [], buckets, [], now)).toEqual([]); // amounts differ
    expect(suggestMonthlyPayments([rent(8, 3, 100), rent(9, 3, 100)], [], buckets, [], now)).toEqual([]); // too small
    expect(suggestMonthlyPayments(twoMonths, [], buckets, [], at(11, 20))).toEqual([]); // stopped
    expect(suggestMonthlyPayments(twoMonths.map((t) => ({ ...t, bucket: 'HOUSING' })), [], buckets, [], now)).toEqual([]); // already a monthly bucket
    expect(suggestMonthlyPayments(twoMonths.map((t) => ({ ...t, equb: 'e1' })), [], buckets, [], now)).toEqual([]); // equb has its own page
  });
});

describe('covering a bucket reaches the plan Home shows', () => {
  it('passes moves through planCycle, as Home does', () => {
    const txs = [salary(9, 1), tx({ amount: 260_000, counterparty: 'Cafe', bucket: 'FOOD', occurredAt: at(9, 5) })];
    const now = at(9, 10);
    const plan = planCycle(txs, { buckets, now });
    const over = plan.summary.buckets.find((b) => b.id === 'FOOD')!;
    expect(over.overspent).toBe(true);
    const moves = addMove([], plan.cycle.start, 'GROCERIES', 'FOOD', 50_000);
    expect(planCycle(txs, { buckets, now, bucketMoves: moves }).summary.buckets.find((b) => b.id === 'FOOD')).toMatchObject({ moved: 50_000, overspent: false });
  });
});
