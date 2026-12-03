import { Bill } from '@/application/bills';
import { summarizeCommitments, sortCommitments, commitmentProgress } from '@/application/commitments';
import { Equb } from '@/application/equb';
import { addDeposit, finishGoal, Goal, goalPaidIds, GoalDeposit, goalStatus, monthsLeft, openGoals, payYearly, sanitizeDeposits, sanitizeGoals, savingGoalsMonthly, yearlyReserve } from '@/application/goals';
import { planCycle } from '@/application/pay-cycle';
import { sanitizeSettings } from '@/application/settings';
import { cloneBuckets, DEFAULT_BUCKETS } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({ id: `g${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `g${n}`, isInternal: false, ...o });
const at = (m: number, d: number, y = 2026) => new Date(y, m, d, 12);
const salary = (m: number, d: number, birr = 30_000) => tx({ direction: 'CREDIT', isSalary: true, amount: birr * 100, counterparty: 'EMPLOYER', occurredAt: at(m, d) });
const buckets = cloneBuckets(DEFAULT_BUCKETS);

/** School fees: 12,000 ETB due 1 Oct 2027, starting from nothing on 1 Oct 2026. */
const fees: Goal = { id: 'fees', name: 'School fees', kind: 'YEARLY', target: 1_200_000, due: '2027-10-01', saved: 0, since: '2026-10-01' };
const phone: Goal = { id: 'phone', name: 'New phone', kind: 'GOAL', target: 3_600_000, due: '2027-01-01', saved: 600_000, since: '2026-10-01' };
const dep = (goalId: string, birr: number, m: number, d: number, y = 2026): GoalDeposit => ({ id: `d${++n}`, goalId, at: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, amount: birr * 100 });

describe('how much to put aside', () => {
  it('counts the months to the due day, including this one, and at least one', () => {
    expect(monthsLeft(at(9, 1), at(9, 1, 2027))).toBe(12);
    expect(monthsLeft(at(9, 1), at(0, 1, 2027))).toBe(3); // 1 Oct, 1 Nov, 1 Dec
    expect(monthsLeft(at(9, 5), at(11, 20))).toBe(3);
    expect(monthsLeft(at(9, 1), at(9, 20))).toBe(1);
    expect(monthsLeft(at(9, 1), at(8, 1))).toBe(1); // already past
  });

  it('spreads what is still needed over the months left, rounded up to whole birr', () => {
    const s = goalStatus(fees, [], at(9, 10), at(9, 1));
    expect(s).toMatchObject({ funded: 0, remaining: 1_200_000, monthsLeft: 12, monthly: 100_000, state: 'ON_TRACK', progress: 0 });
    const p = goalStatus(phone, [], at(9, 10), at(9, 1)); // 30,000 still needed over 3 months
    expect(p.monthly).toBe(1_000_000);
  });

  it('keeps the monthly amount steady through the month, however much has been put in since it began', () => {
    const before = goalStatus(fees, [], at(9, 10), at(9, 1));
    const after = goalStatus(fees, [dep('fees', 1_000, 9, 12)], at(9, 15), at(9, 1));
    expect(after.monthly).toBe(before.monthly);
    expect(after.thisPeriod).toBe(100_000);
    expect(after.funded).toBe(100_000);
    // Next month it works from the new balance: 11,000 over 11 months is still 1,000 a month.
    expect(goalStatus(fees, [dep('fees', 1_000, 9, 12)], at(10, 5), at(10, 1)).monthly).toBe(100_000);
  });

  it('reports being behind, funded and overdue', () => {
    const half = goalStatus(phone, [], at(11, 1), at(11, 1)); // two thirds of the time gone, only the 6,000 start
    expect(half.state).toBe('BEHIND');
    expect(goalStatus(phone, [dep('phone', 30_000, 10, 1)], at(11, 1), at(11, 1))).toMatchObject({ state: 'FUNDED', monthly: 0, progress: 1 });
    expect(goalStatus(phone, [], at(1, 1, 2027), at(1, 1, 2027)).state).toBe('OVERDUE');
  });
});

describe('paying a yearly cost', () => {
  it('takes the payment out of the envelope and moves the due day on a year, leaving the rest in', () => {
    const funded = [dep('fees', 13_000, 7, 1, 2027)];
    const { goal, deposits } = payYearly({ ...fees, due: '2027-09-01' }, funded, 1_200_000, at(8, 2, 2027), 'sms-9', () => 'w1');
    expect(goal.due).toBe('2028-09-01');
    expect(goal.paidTx).toEqual(['sms-9']);
    expect(goal.since).toBe('2027-09-02'); // next year is judged from the payment, so it does not start out looking behind
    expect(goalStatus(goal, deposits, at(8, 10, 2027), at(8, 1, 2027)).state).not.toBe('BEHIND');
    expect(goalStatus(goal, deposits, at(8, 3, 2027), at(8, 1, 2027)).funded).toBe(100_000); // 13,000 in, 12,000 paid
  });

  it('keeps a 29 Feb due day valid in a year without one', () => {
    expect(payYearly({ ...fees, due: '2028-02-29' }, [], 1, at(1, 28, 2028), undefined, () => 'x').goal.due).toBe('2029-02-28');
  });

  it('finishes a saving goal, emptying its envelope and taking it off the open list', () => {
    const { goal, deposits } = finishGoal(phone, [dep('phone', 30_000, 10, 1)], at(11, 20), 'sms-1', () => 'w2');
    expect(goal.doneAt).toBe('2026-12-20');
    expect(goalStatus(goal, deposits, at(11, 21)).state).toBe('DONE');
    expect(openGoals([goal], deposits, at(11, 21))).toEqual([]);
  });
});

describe('goals in the daily plan', () => {
  const now = at(9, 10);
  const base = [salary(9, 1)];

  it('sets a steady monthly share of a yearly cost aside, and shows it in commitments', () => {
    const plain = planCycle(base, { buckets, now });
    const plan = planCycle(base, { buckets, now, goals: [fees] });
    expect(plan.flexibleBudget).toBe(plain.flexibleBudget - 100_000);
    expect(plan.dailyAllowance).toBeLessThan(plain.dailyAllowance);
    expect(plan.commitments.find((c) => c.kind === 'GOAL')).toMatchObject({ name: 'School fees', amount: 100_000, state: 'UPCOMING' });
    expect(yearlyReserve(plan.goals)).toBe(100_000);
  });

  it('does not give the money back when it is put aside: the allowance stays the same', () => {
    const before = planCycle(base, { buckets, now, goals: [fees] });
    const after = planCycle(base, { buckets, now, goals: [fees], goalDeposits: addDeposit([], 'fees', 100_000, at(9, 9), () => 'a') });
    expect(after.dailyAllowance).toBe(before.dailyAllowance);
    expect(after.reserved).toBe(before.reserved);
  });

  it('leaves a saving goal to the Savings share, and says when that falls short', () => {
    const plan = planCycle(base, { buckets, now, goals: [phone] });
    expect(plan.flexibleBudget).toBe(planCycle(base, { buckets, now }).flexibleBudget); // not taken from spending
    expect(savingGoalsMonthly(plan.goals)).toBe(1_000_000);
    expect(plan.goalsMonthly).toBe(1_000_000);
    expect(plan.savingsTarget).toBe(450_000); // 15% of 30,000
    expect(plan.goalsShort).toBe(550_000);
  });

  it('does not count the payment that spent the envelope as this month\'s spending', () => {
    const feePayment = tx({ amount: 1_200_000, counterparty: 'Hope Academy', bucket: 'EDUCATION', occurredAt: at(9, 5) });
    const counted = planCycle([...base, feePayment], { buckets, now });
    const excluded = planCycle([...base, feePayment], { buckets, now, goals: [{ ...fees, paidTx: [feePayment.id] }] });
    expect(counted.spent).toBeGreaterThanOrEqual(1_200_000);
    expect(excluded.spent).toBeLessThan(counted.spent - 1_000_000);
    expect(goalPaidIds([{ ...fees, paidTx: ['a', 'b'] }, phone])).toEqual(new Set(['a', 'b']));
  });
});

describe('the commitments list', () => {
  const now = at(9, 10);
  const rentBill: Bill = { id: 'water', name: 'Water', amount: 80_000, dayFrom: 20, dayTo: 22 };
  const equb: Equb = { id: 'eq', name: 'Office equb', amount: 600_000, frequency: 'MONTHLY', members: 12, start: '2026-10-20', payee: 'Selam Equb' };
  const txs = [
    salary(9, 1),
    tx({ amount: 600_000, counterparty: 'Landlord', bucket: 'HOUSING', occurredAt: at(9, 3) }), // rent in a monthly bucket
    tx({ amount: 300_000, counterparty: 'Tutor Sara', occurredAt: at(8, 5) }), // last month, marked monthly, not paid yet
    tx({ amount: 150_000, counterparty: 'Tailor', bucket: 'FOOD', occurredAt: at(9, 4) }),
    tx({ amount: 50_000, counterparty: 'Cafe', bucket: 'FOOD', occurredAt: at(9, 6) }),
  ];

  it('adds up to exactly what the plan took out of day-to-day money', () => {
    const plan = planCycle(txs, { buckets, now, bills: [rentBill], equbs: [equb], monthlyPayees: ['payee:tutor sara'], goals: [fees] });
    const sum = summarizeCommitments(plan.commitments);
    expect(sum.total).toBe(plan.fixedSpent + plan.reserved);
    expect(sum.paid).toBe(plan.fixedSpent);
    expect(sum.toPay).toBe(plan.reserved);
    const kinds = new Set(plan.commitments.map((c) => c.kind));
    expect([...kinds].sort()).toEqual(['BILL', 'BUCKET', 'EQUB', 'GOAL', 'MONTHLY']);
  });

  it('shows what was paid outside the monthly buckets by name, and puts what is late or due first', () => {
    const marked = tx({ amount: 300_000, counterparty: 'Tutor Sara', occurredAt: at(9, 5) });
    const plan = planCycle([...txs, marked], { buckets, now, monthlyPayees: ['payee:tutor sara'] });
    expect(plan.commitments.find((c) => c.name === 'Tutor Sara')).toMatchObject({ kind: 'MONTHLY', state: 'PAID', amount: 300_000, paid: 300_000 });
    const late = planCycle([salary(9, 1)], { buckets, now: at(9, 25), bills: [{ ...rentBill, dayFrom: 5, dayTo: 6 }] });
    expect(late.commitments[0]).toMatchObject({ name: 'Water', state: 'LATE' });
  });

  it('is exact for each source on its own', () => {
    for (const opts of [{ bills: [rentBill] }, { equbs: [equb] }, { monthlyPayees: ['payee:tutor sara'] }, { goals: [fees] }, {}]) {
      const plan = planCycle(txs, { buckets, now, ...opts });
      expect(summarizeCommitments(plan.commitments).total).toBe(plan.fixedSpent + plan.reserved);
    }
  });

  it('sorts, summarises and measures progress', () => {
    const items = sortCommitments([
      { id: 'a', kind: 'BILL', name: 'B', amount: 100, paid: 100, state: 'PAID' },
      { id: 'b', kind: 'BILL', name: 'A', amount: 100, paid: 0, state: 'LATE' },
      { id: 'c', kind: 'BILL', name: 'C', amount: 100, paid: 50, state: 'PART' },
    ]);
    expect(items.map((i) => i.id)).toEqual(['b', 'c', 'a']);
    expect(summarizeCommitments(items)).toEqual({ total: 300, paid: 150, toPay: 150, lateCount: 1 });
    expect(commitmentProgress({ amount: 200, paid: 50 })).toBe(0.25);
    expect(commitmentProgress({ amount: 0, paid: 0 })).toBe(0);
  });
});

describe('saving goals and yearly costs, saved and loaded', () => {
  it('survive a reload, dropping junk and deposits to goals that no longer exist', () => {
    const deposits = [dep('fees', 500, 9, 2), { id: 'x', goalId: 'gone', at: '2026-10-02', amount: 100 }, { id: 'y', goalId: 'fees', at: 'soon', amount: 100 }, { id: 'z', goalId: 'fees', at: '2026-10-02', amount: 0 }];
    const saved = sanitizeSettings(JSON.parse(JSON.stringify({ goals: [fees, { ...phone, id: 'bad', target: 0 }, { ...fees, id: 'k', kind: 'LOOT' }, { ...fees, id: 'd', due: 'someday' }], goalDeposits: deposits })));
    expect(saved.goals).toEqual([fees]);
    expect(saved.goalDeposits).toEqual([deposits[0]]);
    expect(sanitizeGoals('nope')).toEqual([]);
    expect(sanitizeDeposits('nope', [])).toEqual([]);
  });
});
