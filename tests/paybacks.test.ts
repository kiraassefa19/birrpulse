import { CLASSIC_BUCKETS } from '@/domain/budget';
import { summarizePeriod } from '@/application/analytics/analytics-service';
import { computeInsights, monthRange } from '@/application/analytics/insights';
import { applyPaybacks, expenseCandidates, incomeCandidates, paybackOffsetDays, updatePaybackLinks, EMPTY_PAYBACK_RULES, WIDE_REACH } from '@/application/paybacks';
import { netAmount, Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'TELEBIRR', direction: 'DEBIT', kind: 'PAYMENT', amount: 100_000,
  occurredAt: new Date(2026, 9, 5, 13), sourceSmsId: `s${n}`, isInternal: false, ...o,
});

describe('splitting a lunch', () => {
  const lunch = tx({ id: 'lunch', amount: 100_000, counterparty: 'Sheger Restaurant', bucket: 'WANTS' });
  const friends = ['a', 'b', 'c'].map((id, i) =>
    tx({ id, direction: 'CREDIT', amount: 25_000, counterparty: `Friend ${id}`, occurredAt: new Date(2026, 9, 5, 15 + i) }),
  );
  const link = (ids: string[]) => updatePaybackLinks(EMPTY_PAYBACK_RULES, Object.fromEntries(ids.map((i) => [i, 'lunch'])));

  it('reduces the expense by what friends paid back', () => {
    const r = applyPaybacks([lunch, ...friends], link(['a', 'b', 'c']));
    const l = r.find((t) => t.id === 'lunch')!;
    expect(l.repaid).toBe(75_000);
    expect(netAmount(l)).toBe(25_000);
    expect(r.filter((t) => t.paybackFor === 'lunch')).toHaveLength(3);
  });

  it('keeps paybacks out of income and counts only your share as spending', () => {
    const r = applyPaybacks([lunch, ...friends], link(['a', 'b', 'c']));
    const s = summarizePeriod(r, new Date(2026, 9, 1), new Date(2026, 10, 1), CLASSIC_BUCKETS);
    expect(s.income).toBe(0);
    expect(s.expenses).toBe(25_000);
    expect(s.paidBack).toBe(75_000);
    expect(s.buckets.find((b) => b.id === 'WANTS')!.spent).toBe(25_000);
  });

  it('treats an overpayment beyond the cost as ordinary income', () => {
    const big = tx({ id: 'big', direction: 'CREDIT', amount: 130_000, occurredAt: new Date(2026, 9, 6) });
    const r = applyPaybacks([lunch, big], updatePaybackLinks(EMPTY_PAYBACK_RULES, { big: 'lunch' }));
    expect(netAmount(r.find((t) => t.id === 'lunch')!)).toBe(0);
    expect(netAmount(r.find((t) => t.id === 'big')!)).toBe(30_000);
    expect(summarizePeriod(r, new Date(2026, 9, 1), new Date(2026, 10, 1), CLASSIC_BUCKETS).income).toBe(30_000);
  });

  it('unlinking restores the full amounts', () => {
    const linked = link(['a']);
    const unlinked = updatePaybackLinks(linked, { a: null });
    const r = applyPaybacks([lunch, ...friends], unlinked);
    expect(netAmount(r.find((t) => t.id === 'lunch')!)).toBe(100_000);
  });

  it('ignores links to missing or internal transactions', () => {
    const own = { ...lunch, isInternal: true };
    expect(applyPaybacks([own, friends[0]!], link(['a']))[1]!.paybackFor).toBeUndefined();
    expect(applyPaybacks([friends[0]!], link(['a']))[0]!.paybackFor).toBeUndefined();
  });

  it('does not mutate its input', () => {
    applyPaybacks([lunch, ...friends], link(['a']));
    expect(lunch.repaid).toBeUndefined();
  });

  it('flows through insights net of paybacks', () => {
    const r = applyPaybacks([lunch, ...friends], link(['a', 'b', 'c']));
    const i = computeInsights(r, monthRange(new Date(2026, 9, 20)), CLASSIC_BUCKETS, new Date(2026, 9, 20));
    expect(i.dailySpend[4]).toBe(25_000);
    expect(i.topPayees[0]).toMatchObject({ name: 'Sheger Restaurant', total: 25_000 });
    expect(i.current.income).toBe(0);
  });
});

describe('candidates for linking', () => {
  const lunch = tx({ id: 'lunch', amount: 100_000 });
  const old = tx({ id: 'old', occurredAt: new Date(2026, 8, 1) });
  const tooSmall = tx({ id: 'tiny', amount: 5_000, occurredAt: new Date(2026, 9, 5, 14) });
  const credit = tx({ id: 'c1', direction: 'CREDIT', amount: 25_000, occurredAt: new Date(2026, 9, 5, 16) });

  it('suggests recent, large-enough expenses newest first', () => {
    expect(expenseCandidates(credit, [old, tooSmall, lunch, credit]).map((t) => t.id)).toEqual(['lunch']);
  });

  it('suggests later credits that are not linked elsewhere', () => {
    const taken = tx({ id: 'c2', direction: 'CREDIT', occurredAt: new Date(2026, 9, 5, 17), paybackFor: 'other' });
    const mine = tx({ id: 'c3', direction: 'CREDIT', occurredAt: new Date(2026, 9, 5, 18), paybackFor: 'lunch' });
    expect(incomeCandidates(lunch, [lunch, credit, taken, mine]).map((t) => t.id)).toEqual(['c1', 'c3']);
  });
});

describe('paybacks sent before or long after the expense', () => {
  const day = (d: number, h = 12) => new Date(2026, 8, d, h);
  const base = { provider: 'CBE', kind: 'TRANSFER' as const, isInternal: false, sourceSmsId: 'x' };
  const lunch = { ...base, id: 'lunch', direction: 'DEBIT' as const, amount: 100_000, occurredAt: day(20), counterparty: 'Cafe' };
  const early = { ...base, id: 'early', direction: 'CREDIT' as const, amount: 25_000, occurredAt: day(17), counterparty: 'ABEL' };
  const late = { ...base, id: 'late', direction: 'CREDIT' as const, amount: 25_000, occurredAt: day(28), counterparty: 'MARTHA' };
  const veryLate = { ...base, id: 'veryLate', direction: 'CREDIT' as const, amount: 25_000, occurredAt: new Date(2026, 10, 25), counterparty: 'YONAS' };
  const txs = [lunch, early, late, veryLate];

  it('offers money sent days before the expense as well as after, closest first', () => {
    expect(incomeCandidates(lunch, txs).map((t) => t.id)).toEqual(['early', 'late']);
  });

  it('offers the expense to a payback that was sent in advance', () => {
    expect(expenseCandidates(early, txs).map((t) => t.id)).toEqual(['lunch']);
  });

  it('looks further when asked, but never beyond the wide limit', () => {
    expect(incomeCandidates(lunch, txs, WIDE_REACH).map((t) => t.id)).toEqual(['early', 'late', 'veryLate']);
    expect(incomeCandidates(lunch, [lunch, { ...veryLate, occurredAt: new Date(2027, 1, 1) }], WIDE_REACH)).toEqual([]);
  });

  it('treats an advance payback like any other: it reduces the expense', () => {
    const r = applyPaybacks(txs, { byCredit: { early: 'lunch', late: 'lunch' } });
    expect(r.find((t) => t.id === 'lunch')).toMatchObject({ repaid: 50_000 });
    expect(r.find((t) => t.id === 'early')).toMatchObject({ paybackFor: 'lunch', paybackApplied: 25_000 });
  });

  it('says how many days apart they are', () => {
    expect(paybackOffsetDays(lunch, early)).toBe(-3);
    expect(paybackOffsetDays(lunch, late)).toBe(8);
  });
});
