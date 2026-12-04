import { computeInsights, monthRange } from '@/application/analytics/insights';
import { answerQuestion, QUESTIONS, suggestedQuestions } from '@/application/assistant/advisor';
import { explainSafeToSpend } from '@/application/assistant/explain-plan';
import { explainTransaction } from '@/application/assistant/explain-transaction';
import { planCycle } from '@/application/pay-cycle';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 100_000,
  occurredAt: new Date(2026, 9, 3, 12), sourceSmsId: `s${n}`, isInternal: false, ...o,
});
const ctx = { bucketLabel: (id: string) => ({ FOOD: 'Food', SAVINGS: 'Savings' } as Record<string, string>)[id], isManualBucket: () => false };
const texts = (e: { points: Array<{ text: string }> }) => e.points.map((p) => p.text).join(' | ');

describe('explaining a message', () => {
  it('says how it was read, merged and counted', () => {
    const e = explainTransaction(tx({ amount: 130_000, via: 'Dashen Bank', balanceAfter: 24_013, accountHint: '5123**456', reference: 'R1', duplicateCount: 2, counterparty: 'Samson', bucket: 'FOOD' }), ctx);
    expect(e.title).toBe('Paid Samson');
    const t = texts(e);
    expect(t).toMatch(/money out of 1,300.00 ETB, from Dashen Bank/);
    expect(t).toMatch(/reported 2 times.*counted once/);
    expect(t).toMatch(/balance afterwards was 240.13/);
    expect(t).toMatch(/Filed in Food automatically/);
  });

  it('calls an equb contribution saving and a manual choice yours', () => {
    expect(texts(explainTransaction(tx({ equb: 'e1', bucket: 'SAVINGS' }), ctx))).toMatch(/saving, not spending/);
    expect(texts(explainTransaction(tx({ bucket: 'FOOD' }), { ...ctx, isManualBucket: () => true }))).toMatch(/You put it in Food/);
  });

  it('flags unsorted spending, honours no-bucket, and treats transfers as neutral', () => {
    expect(explainTransaction(tx({}), ctx).points.some((p) => p.tone === 'warn')).toBe(true);
    expect(texts(explainTransaction(tx({ noBucket: true }), ctx))).toMatch(/out of every bucket/);
    expect(texts(explainTransaction(tx({ isInternal: true }), ctx))).toMatch(/not spending or income/);
  });

  it('shows the net cost with charges and paybacks', () => {
    expect(texts(explainTransaction(tx({ fee: 500, bucket: 'FOOD' }), ctx))).toMatch(/cost you 1,005.00/);
    expect(texts(explainTransaction(tx({ repaid: 40_000, bucket: 'FOOD' }), ctx))).toMatch(/400.00 ETB was paid back, so your share is 600.00/);
  });
});

describe('explaining safe to spend and answering questions', () => {
  const now = new Date(2026, 9, 12, 10);
  const txs = [
    tx({ direction: 'CREDIT', isSalary: true, amount: 3_000_000, counterparty: 'ACME', occurredAt: new Date(2026, 9, 1, 9) }),
    tx({ amount: 150_000, bucket: 'FOOD', counterparty: 'Market', occurredAt: new Date(2026, 9, 5, 12) }),
    tx({ amount: 100_000, equb: 'e1', bucket: 'SAVINGS', counterparty: 'Equb', occurredAt: new Date(2026, 9, 6, 12) }),
  ];
  const plan = planCycle(txs, { now });
  const insights = computeInsights(txs, monthRange(now), undefined, now);
  const input = { plan, insights, balance: 2_000_000 };

  it('shows the sum behind the number, with saving kept out', () => {
    const e = explainSafeToSpend(plan);
    expect(e.steps.map((s) => s.label)).toContain('Safe to spend today');
    expect(e.steps.find((s) => s.label === 'Spent before today')!.amount).toBe(plan.flexibleSpent - plan.spentToday);
    expect(e.steps.find((s) => s.label === 'Left before today')!.amount).toBe(plan.flexibleBudget - (plan.flexibleSpent - plan.spentToday));
    expect(e.points.map((p) => p.text).join(' ')).toMatch(/Saving .* kept out of this sum/);
    expect(e.headline).toMatch(/spend about|over today/);
  });

  it('says plainly when the period is already overspent', () => {
    const over = planCycle([...txs, tx({ amount: 9_000_000, bucket: 'FOOD', counterparty: 'Big', occurredAt: new Date(2026, 9, 8, 12) })], { now });
    const e = explainSafeToSpend(over);
    expect(e.steps.find((s) => s.label === 'Left before today')!.note).toMatch(/cannot go below zero/);
    expect(e.points.map((p) => p.text).join(' ')).toMatch(/already .* over, so every day's allowance is 0/);
  });

  it('describes the period in both payday and calendar-month plans', () => {
    expect(explainSafeToSpend(planCycle(txs, { now, period: 'MONTH' })).period).toMatch(/calendar month .* set aside once in the month/);
    const history = [tx({ direction: 'CREDIT', isSalary: true, amount: 3_000_000, counterparty: 'ACME', occurredAt: new Date(2026, 8, 25, 9) }), ...txs];
    const payday = explainSafeToSpend(planCycle(history, { now, period: 'PAYDAY' }));
    expect(payday.period).toMatch(/from payday .* to the next one/);
    expect(payday.period).toMatch(/set aside once in this period/);
  });

  it('flags a first-time monthly payment hiding in day-to-day money, and moves it out once marked monthly', () => {
    const rent = tx({ amount: 1_800_000, counterparty: 'LANDLORD', bucket: 'OTHER', occurredAt: new Date(2026, 9, 4, 12) });
    const before = explainSafeToSpend(planCycle([...txs, rent], { now }));
    expect(before.bigPayments[0]!.tx.counterparty).toBe('LANDLORD');
    expect(before.bigPayments[0]!.maybeMonthly).toBe(true);
    expect(before.points.map((p) => p.text).join(' ')).toMatch(/LANDLORD .* mark it as a monthly payment/);

    const marked = planCycle([...txs, rent], { now, monthlyPayees: ['payee:landlord'] });
    const after = explainSafeToSpend(marked);
    expect(after.bigPayments.some((b) => b.tx.counterparty === 'LANDLORD')).toBe(false);
    expect(after.fixed.some((f) => f.name === 'LANDLORD')).toBe(true);
    // Marking it monthly takes it out of day-to-day spending, so the daily allowance cannot be lower than before.
    expect(marked.flexibleSpent).toBeLessThan(planCycle([...txs, rent], { now }).flexibleSpent);
  });

  it('splits fixed costs into paid and still to pay', () => {
    const e = explainSafeToSpend(planCycle(txs, { now }));
    expect(e.steps.find((x) => x.label === 'Fixed costs')!.note).toMatch(/paid, .* still to pay/);
  });

  it('answers every question with a headline and the privacy note', () => {
    for (const q of QUESTIONS) {
      const a = answerQuestion(q.id, input);
      expect(a.headline.length).toBeGreaterThan(5);
      expect(a.note).toMatch(/not professional financial advice/);
    }
  });

  it('counts equb as saving when asked about saving', () => {
    const a = answerQuestion('saving_enough', input);
    expect(a.headline).toMatch(/saved 1,000.00 ETB/);
    expect(a.points.map((p) => p.text).join(' ')).toMatch(/Equb contributions count as saving/);
  });

  it('works out how long the money lasts, and says so when it cannot', () => {
    expect(answerQuestion('cushion', input).headline).toMatch(/month/);
    expect(answerQuestion('cushion', { ...input, balance: undefined }).headline).toMatch(/not enough information/);
  });

  it('suggests every question once, urgent ones first', () => {
    const s = suggestedQuestions(input);
    expect(new Set(s).size).toBe(QUESTIONS.length);
    const noSaving = suggestedQuestions({ ...input, insights: { ...insights, current: { ...insights.current, saved: 0 } } });
    expect(noSaving[0]).toBe('saving_enough');
  });

  it('handles an empty history without throwing', () => {
    const emptyPlan = planCycle([], { now });
    const emptyInsights = computeInsights([], monthRange(now), undefined, now);
    for (const q of QUESTIONS) expect(() => answerQuestion(q.id, { plan: emptyPlan, insights: emptyInsights })).not.toThrow();
  });
});
