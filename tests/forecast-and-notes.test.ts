import { Bill } from '@/application/bills';
import { addTag, annotate, annotationOf, applyAnnotations, assignMany, matchesAnnotation, normalizeTag, parseTags, recentTags, removeTag, sanitizeAnnotations } from '@/application/annotations';
import { EMPTY_RULES, resolveBucket } from '@/application/categorization';
import { Equb } from '@/application/equb';
import { canAfford, expectedSalary, forecast } from '@/application/forecast';
import { planCycle } from '@/application/pay-cycle';
import { cloneBuckets, DEFAULT_BUCKETS } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({ id: `f${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `f${n}`, isInternal: false, ...o });
const at = (m: number, d: number) => new Date(2026, m, d, 12);
const salary = (m: number, d: number, birr = 30_000) => tx({ direction: 'CREDIT', isSalary: true, amount: birr * 100, counterparty: 'EMPLOYER', occurredAt: at(m, d) });
const buckets = cloneBuckets(DEFAULT_BUCKETS).map((b) => ({ ...b, fixed: false }));
const key = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;

describe('the balance forecast', () => {
  const now = at(9, 10); // 10 Oct
  const water: Bill = { id: 'water', name: 'Water', amount: 100_000, dayFrom: 15, dayTo: 17 };
  const equb: Equb = { id: 'eq', name: 'Office equb', amount: 500_000, frequency: 'MONTHLY', members: 12, start: '2026-10-20', payee: 'Selam Equb' };
  const txs = [salary(9, 1), tx({ amount: 30_000, counterparty: 'Cafe', bucket: 'FOOD', occurredAt: at(9, 5) }), tx({ amount: 30_000, counterparty: 'Cafe', bucket: 'FOOD', occurredAt: at(9, 8) })];
  const plan = planCycle(txs, { buckets, now, bills: [water], equbs: [equb] });

  it('needs a balance to say anything', () => {
    expect(forecast(plan, undefined, now)).toBeUndefined();
  });

  it('puts bills and equb rounds on the days they fall and takes the usual spending off every day', () => {
    const f = forecast(plan, 5_000_000, now)!;
    expect(f.events.map((e) => [key(e.at), e.kind, e.amount])).toEqual([['10/15', 'BILL', -100_000], ['10/20', 'EQUB', -500_000]]);
    // The 14 days from the 10th: 5,000 out for the equb and 1,000 for the water, plus the usual spending each day.
    const last = f.days[f.days.length - 1]!;
    expect(plan.spentToday).toBe(0); // nothing spent yet today, so today counts as a whole day
    expect(f.start - last.balance).toBe(600_000 + 15 * f.dailySpend);
    expect(f.days).toHaveLength(15);
  });

  it('includes the salary when it is expected, marked uncertain, and the balance picks it up', () => {
    const f = forecast(plan, 100_000, now, { days: 30, salary: { at: at(9, 25), amount: 3_000_000 } })!;
    const pay = f.events.find((e) => e.kind === 'SALARY')!;
    expect(pay).toMatchObject({ amount: 3_000_000, certain: false });
    const before = f.days.find((d) => key(d.date) === '10/24')!;
    const after = f.days.find((d) => key(d.date) === '10/25')!;
    expect(after.balance - before.balance).toBeGreaterThan(2_500_000);
  });

  it('says when the balance would run short, and when it would be lowest', () => {
    const tight = forecast(plan, 400_000, now)!;
    expect(tight.shortOn).toBeDefined();
    expect(tight.lowest.balance).toBeLessThan(0);
    const fine = forecast(plan, 90_000_000, now)!;
    expect(fine.shortOn).toBeUndefined();
    expect(fine.lowest.date.getTime()).toBe(fine.days[fine.days.length - 1]!.date.getTime()); // only falls
  });

  it('counts only what is left of today\'s usual spending, not all of it again', () => {
    const f = forecast(plan, 1_000_000, now)!;
    const today = f.days[0]!;
    const tomorrow = f.days[1]!;
    expect(1_000_000 - today.balance).toBeLessThanOrEqual(f.dailySpend);
    expect(today.balance - tomorrow.balance).toBe(f.dailySpend);
  });

  it('folds a daily equb into one row instead of fourteen', () => {
    const daily: Equb = { id: 'dq', name: 'Market equb', amount: 10_000, frequency: 'DAILY', members: 100, start: '2026-10-01', payee: 'Collector' };
    const p = planCycle(txs, { buckets, now, equbs: [daily] });
    const f = forecast(p, 5_000_000, now)!;
    expect(f.events.filter((e) => e.kind === 'EQUB').length).toBeGreaterThan(10);
    const rows = f.highlights.filter((e) => e.kind === 'EQUB');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.count).toBe(f.events.filter((e) => e.kind === 'EQUB').length);
    expect(rows[0]!.amount).toBe(f.events.filter((e) => e.kind === 'EQUB').reduce((s, e) => s + e.amount, 0));
  });

  it('puts a late bill or equb round on today, and a monthly payment on its usual day', () => {
    const lateBill: Bill = { ...water, dayFrom: 3, dayTo: 4 };
    const history = [...txs, tx({ amount: 300_000, counterparty: 'Tutor Sara', occurredAt: at(8, 20) })];
    const p = planCycle(history, { buckets, now, bills: [lateBill], monthlyPayees: ['payee:tutor sara'] });
    const f = forecast(p, 5_000_000, now)!;
    expect(f.events.find((e) => e.kind === 'BILL')!.at.getTime()).toBe(new Date(2026, 9, 10).getTime());
    expect(key(f.events.find((e) => e.kind === 'MONTHLY')!.at)).toBe('10/20');
  });

  it('finds the next salary from the pay history, using the latest day it could arrive', () => {
    const paydays = [salary(7, 25), salary(8, 25), salary(9, 25)];
    const s = expectedSalary(paydays, null, at(10, 2))!;
    expect(s.amount).toBe(3_000_000);
    expect(key(s.at)).toBe('11/25');
    expect(expectedSalary([], null, now)).toBeUndefined();
  });
});

describe('can I afford it', () => {
  const now = at(9, 10);
  const plan = planCycle([salary(9, 1), tx({ amount: 20_000, counterparty: 'Cafe', bucket: 'FOOD', occurredAt: at(9, 5) })], { buckets, now });

  it('says yes when it fits today\'s allowance', () => {
    const a = canAfford(plan, Math.floor(plan.leftToday / 2));
    expect(a.verdict).toBe('YES');
    expect(a.leftToday).toBeGreaterThan(0);
  });

  it('says tight when it only fits the period, and shows what every remaining day drops to', () => {
    const amount = plan.leftToday + 100_000;
    const a = canAfford(plan, amount);
    expect(a.verdict).toBe('TIGHT');
    expect(a.leftToday).toBeLessThan(0);
    expect(a.newAllowance).toBeLessThan(plan.dailyAllowance);
    expect(a.leftPeriod).toBeGreaterThanOrEqual(0);
  });

  it('says no when it is more than the period can take, or would leave the balance short', () => {
    expect(canAfford(plan, plan.flexibleBudget * 2).verdict).toBe('NO');
    const f = forecast(plan, 600_000, now)!; // 6,000 ETB in the bank, about 20 ETB a day going out
    const a = canAfford(plan, 580_000, f);
    expect(a.verdict).toBe('NO');
    expect(a.reason).toContain('short');
    expect(a.lowest!.balance).toBeLessThan(0);
  });
});

describe('notes and tags', () => {
  const a = tx({ counterparty: 'Abebe' });
  const b = tx({ counterparty: 'Cafe', alsoIds: ['dup-1'] });

  it('cleans tags into lower case words with no hash or commas, and parses what is typed', () => {
    expect(normalizeTag('  #Wedding, ')).toBe('wedding');
    expect(normalizeTag('x'.repeat(40))).toHaveLength(24);
    expect(parseTags('Wedding, mum #gift, wedding')).toEqual(['wedding', 'mum', 'gift']);
    expect(parseTags('a,b,c,d,e,f,g,h,i,j')).toHaveLength(8);
  });

  it('keeps a note and tags, changes one without losing the other, and stores nothing once both are empty', () => {
    let rules = annotate(EMPTY_RULES, a, { note: '  for mum  ', tags: ['Family'] });
    expect(annotationOf(rules, a)).toEqual({ note: 'for mum', tags: ['family'] });
    rules = annotate(rules, a, { note: 'for mum and dad' });
    expect(annotationOf(rules, a)).toEqual({ note: 'for mum and dad', tags: ['family'] });
    rules = addTag(addTag(rules, a, '#Gift'), a, 'gift');
    expect(annotationOf(rules, a)!.tags).toEqual(['family', 'gift']);
    rules = removeTag(rules, a, 'FAMILY');
    expect(annotationOf(rules, a)!.tags).toEqual(['gift']);
    rules = annotate(annotate(rules, a, { note: null }), a, { tags: [] });
    expect(annotationOf(rules, a)).toBeUndefined();
    expect(rules.notes).toEqual({});
  });

  it('follows a payment that was merged with a duplicate, and does not disturb the other rules', () => {
    const rules = annotate({ ...EMPTY_RULES, byTx: { z: 'FOOD' } }, { id: 'dup-1' }, { note: 'lunch' });
    expect(annotationOf(rules, b)).toEqual({ note: 'lunch' });
    expect(rules.byTx).toEqual({ z: 'FOOD' });
    const txs = applyAnnotations([a, b], rules);
    expect(txs[1]).toMatchObject({ note: 'lunch' });
    expect(txs[0]!.note).toBeUndefined();
  });

  it('is found by search, with or without the hash, and the most used tags come first', () => {
    const t = { note: 'Wedding gift for Sara', tags: ['gift', 'family'] };
    expect(matchesAnnotation(t, 'sara')).toBe(true);
    expect(matchesAnnotation(t, '#family')).toBe(true);
    expect(matchesAnnotation(t, 'fam')).toBe(true);
    expect(matchesAnnotation(t, 'mum')).toBe(false);
    expect(matchesAnnotation(t, '  ')).toBe(false);
    expect(recentTags([{ tags: ['a', 'b'] }, { tags: ['b'] }, { tags: ['b', 'c'] }, {}], 2)).toEqual(['b', 'a']);
  });

  it('puts several payments in one bucket at once, each by itself', () => {
    const x = tx({ counterparty: 'Shop A' });
    const y = tx({ counterparty: 'Shop B' });
    const rules = assignMany(EMPTY_RULES, [x, y], 'SHOPPING');
    expect(rules.byTx).toEqual({ [x.id]: 'SHOPPING', [y.id]: 'SHOPPING' });
    expect(rules.byCounterparty).toEqual({}); // not every payment to those names
    expect(resolveBucket(x, rules, buckets)).toBe('SHOPPING');
    expect(assignMany(rules, [x], null).byTx).toEqual({ [y.id]: 'SHOPPING' });
  });

  it('survives a damaged file', () => {
    expect(sanitizeAnnotations({ a: { note: 'ok', tags: ['T', 3, ''] }, b: { note: '   ' }, c: 'nope', d: null })).toEqual({ a: { note: 'ok', tags: ['t'] } });
    expect(sanitizeAnnotations([1, 2])).toEqual({});
    expect(sanitizeAnnotations(undefined)).toEqual({});
  });
});
