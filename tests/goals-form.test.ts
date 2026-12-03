import { commitmentDueLabel, groupCommitments } from '@/application/commitments-view';
import { Commitment } from '@/application/commitments';
import { checkGoalDraft, goalTimeLeft, goalToDraft, monthlyToPutAside, newGoalDraft, suggestPayments } from '@/application/goals-form';
import { sanitizeGoals } from '@/application/goals';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({ id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 100_000, occurredAt: new Date(2026, 10, 1, 12), sourceSmsId: `s${n}`, isInternal: false, ...o });
const today = new Date(2026, 10, 9, 12);
const draft = { ...newGoalDraft('GOAL', today), name: ' Phone ', target: '15,000' };

describe('goal form', () => {
  it('defaults the due day to six months out, a year for a yearly cost', () => {
    expect(newGoalDraft('GOAL', today).due).toBe('2027-05-09');
    expect(newGoalDraft('YEARLY', today).due).toBe('2027-11-09');
  });

  it('builds a goal that survives sanitising unchanged', () => {
    const { goal, errors } = checkGoalDraft({ ...draft, saved: '2000' }, today, () => 'g1');
    expect(errors).toEqual({});
    expect(goal).toMatchObject({ id: 'g1', name: 'Phone', kind: 'GOAL', target: 1_500_000, saved: 200_000, since: '2026-11-09' });
    expect(sanitizeGoals([goal], today)[0]).toEqual(goal);
  });

  it('is not an error while required fields are still empty, but offers no goal', () => {
    const r = checkGoalDraft(newGoalDraft('GOAL', today), today);
    expect(r.errors).toEqual({});
    expect(r.goal).toBeUndefined();
  });

  it('flags a bad amount, saved above target and a past due day for a new goal', () => {
    expect(checkGoalDraft({ ...draft, target: 'abc' }, today).errors.target).toBeDefined();
    expect(checkGoalDraft({ ...draft, target: '0' }, today).errors.target).toBeDefined();
    expect(checkGoalDraft({ ...draft, saved: '20000' }, today).errors.saved).toBeDefined();
    expect(checkGoalDraft({ ...draft, due: '2026-10-01' }, today).errors.due).toBeDefined();
    expect(checkGoalDraft({ ...draft, due: '' }, today).goal).toBeUndefined();
  });

  it('lets an existing goal keep a due day that has passed, and keeps what was recorded', () => {
    const old = { id: 'g', name: 'Fees', kind: 'YEARLY' as const, target: 500_000, due: '2026-10-01', saved: 0, since: '2025-10-01', paidTx: ['t1'] };
    const r = checkGoalDraft({ ...goalToDraft(old), name: 'School fees' }, today);
    expect(r.errors).toEqual({});
    expect(r.goal).toMatchObject({ name: 'School fees', since: '2025-10-01', paidTx: ['t1'] });
  });

  it('puts aside only what is left of this month, never more than remains', () => {
    expect(monthlyToPutAside({ monthly: 100_000, thisPeriod: 30_000, remaining: 900_000 })).toBe(70_000);
    expect(monthlyToPutAside({ monthly: 100_000, thisPeriod: 100_000, remaining: 900_000 })).toBe(0);
    expect(monthlyToPutAside({ monthly: 100_000, thisPeriod: 0, remaining: 40_000 })).toBe(40_000);
  });

  it('words the time left', () => {
    expect(goalTimeLeft({ daysLeft: -3, monthsLeft: 1 })).toBe('Overdue by 3 days');
    expect(goalTimeLeft({ daysLeft: 0, monthsLeft: 1 })).toBe('Due today');
    expect(goalTimeLeft({ daysLeft: 20, monthsLeft: 1 })).toBe('20 days left');
    expect(goalTimeLeft({ daysLeft: 120, monthsLeft: 4 })).toBe('4 months left');
  });
});

describe('payment suggestions', () => {
  it('lists near-target debits first, skips used, internal, old and credit ones', () => {
    const near = tx({ amount: 480_000, occurredAt: new Date(2026, 9, 1) });
    const newer = tx({ amount: 20_000, occurredAt: new Date(2026, 10, 5) });
    const closer = tx({ amount: 500_000, occurredAt: new Date(2026, 8, 1) });
    const list = suggestPayments(
      [newer, near, closer, tx({ amount: 500_000, isInternal: true }), tx({ amount: 500_000, direction: 'CREDIT' }), tx({ amount: 500_000, occurredAt: new Date(2025, 1, 1) }), tx({ id: 'used', amount: 500_000 })],
      500_000,
      [{ id: 'g', name: 'x', kind: 'YEARLY', target: 1, due: '2026-12-01', saved: 0, since: '2026-01-01', paidTx: ['used'] }],
      today,
    );
    expect(list.map((s) => s.tx.id)).toEqual([closer.id, near.id, newer.id]);
    expect(list.map((s) => s.near)).toEqual([true, true, false]);
  });
});

describe('commitments view', () => {
  const c = (o: Partial<Commitment>): Commitment => ({ id: 'a', kind: 'BILL', name: 'Rent', amount: 1, paid: 0, state: 'UPCOMING', ...o });
  it('groups by what needs attention and drops empty groups', () => {
    const g = groupCommitments([c({ state: 'LATE' }), c({ state: 'DUE' }), c({ state: 'PART' }), c({ state: 'PAID' })]);
    expect(g.map((x) => [x.key, x.items.length])).toEqual([['attention', 2], ['coming', 1], ['paid', 1]]);
    expect(groupCommitments([c({ state: 'PAID' })]).map((x) => x.key)).toEqual(['paid']);
    expect(groupCommitments([])).toEqual([]);
  });
  it('words the due day', () => {
    expect(commitmentDueLabel(c({ state: 'PAID' }), today)).toBe('Paid');
    expect(commitmentDueLabel(c({ state: 'UPCOMING' }), today)).toBeUndefined();
    expect(commitmentDueLabel(c({ state: 'LATE', due: new Date(2026, 10, 3) }), today)).toBe('Late since 3 Nov');
    expect(commitmentDueLabel(c({ due: new Date(2026, 10, 9) }), today)).toBe('Due today');
    expect(commitmentDueLabel(c({ due: new Date(2026, 10, 20) }), today)).toBe('Due 20 Nov');
  });
});
