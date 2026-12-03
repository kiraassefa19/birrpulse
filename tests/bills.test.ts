import { applyBills, Bill, billOccurrences, billReminders, manualBucketChoice, matchesBill, reservedForBills, sanitizeBills, suggestBills } from '@/application/bills';
import { notifyBillReminders } from '@/application/bill-alerts';
import { planCycle } from '@/application/pay-cycle';
import { sanitizeSettings } from '@/application/settings';
import { EMPTY_RULES } from '@/application/categorization';
import { cloneBuckets, DEFAULT_BUCKETS } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

/** No monthly-fixed buckets, so these tests see only what bills set aside. */
const noFixed = cloneBuckets(DEFAULT_BUCKETS).map((b) => ({ ...b, fixed: false }));

const tx = (id: string, y: number, m: number, d: number, amount: number, o: Partial<Transaction> = {}): Transaction => ({
  id, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount, occurredAt: new Date(y, m, d, 10), sourceSmsId: id, isInternal: false, ...o,
});
const rent: Bill = { id: 'rent', name: 'Rent', amount: 1_200_000, dayFrom: 1, dayTo: 5, payee: 'LANDLORD', bucket: 'NEEDS' };
const fmt = (n: number) => `${n / 100}`;

describe('bills', () => {
  it('keeps valid bills and drops bad ones', () => {
    expect(sanitizeBills([rent, { ...rent, id: 'rent' }, { id: 'x', name: '', amount: 1, dayFrom: 1, dayTo: 1 }, { id: 'y', name: 'Y', amount: 5, dayFrom: 9, dayTo: 3 }, { id: 'z', name: 'Z', amount: 0, dayFrom: 1, dayTo: 1 }])).toHaveLength(1);
    expect(sanitizeSettings({ bills: [rent] }).bills).toHaveLength(1);
    expect(sanitizeSettings({}).bills).toEqual([]);
    expect(sanitizeSettings({}).billReminders).toBe(true);
  });

  it('matches by payee and amount', () => {
    expect(matchesBill(rent, tx('a', 2026, 9, 2, 1_200_000, { counterparty: 'Landlord' }))).toBe(true);
    expect(matchesBill(rent, tx('a', 2026, 9, 2, 1_200_000, { counterparty: 'Other' }))).toBe(false);
    expect(matchesBill(rent, tx('a', 2026, 9, 2, 900_000, { counterparty: 'Landlord' }))).toBe(false);
    expect(matchesBill({ ...rent, approx: true }, tx('a', 2026, 9, 2, 1_000_000, { counterparty: 'Landlord' }))).toBe(true);
    expect(matchesBill(rent, tx('a', 2026, 9, 2, 1_200_000, { counterparty: 'Landlord', isInternal: true }))).toBe(false);
  });

  it('knows upcoming, due, overdue and paid', () => {
    const at = (d: number) => billOccurrences([rent], [], new Date(2026, 9, d, 9), new Date(2026, 9, 20))[0]!;
    expect(at(1)).toMatchObject({ state: 'DUE' });
    expect(at(5)).toMatchObject({ state: 'DUE' });
    expect(at(6)).toMatchObject({ state: 'OVERDUE' });
    const before = billOccurrences([rent], [], new Date(2026, 8, 20, 9), new Date(2026, 9, 10)).find((o) => o.start.getMonth() === 9)!;
    expect(before).toMatchObject({ state: 'UPCOMING', daysToStart: 11 });
    const paid = billOccurrences([rent], [tx('p', 2026, 9, 3, 1_200_000, { counterparty: 'Landlord' })], new Date(2026, 9, 10), new Date(2026, 9, 20))[0]!;
    expect(paid).toMatchObject({ state: 'PAID' });
  });

  it('counts rent paid a few days early as that month\'s, and does not let it settle the next', () => {
    const early = tx('e', 2026, 8, 28, 1_200_000, { counterparty: 'Landlord' });
    const occs = billOccurrences([rent], [early], new Date(2026, 9, 3, 9), new Date(2026, 10, 10));
    expect(occs.find((o) => o.start.getMonth() === 9)!.state).toBe('PAID');
    expect(occs.find((o) => o.start.getMonth() === 10)!.state).toBe('UPCOMING');
  });

  it('reserves only unpaid bills', () => {
    const occs = billOccurrences([rent], [], new Date(2026, 9, 3), new Date(2026, 9, 20));
    expect(reservedForBills(occs)).toBe(1_200_000);
    expect(reservedForBills(billOccurrences([rent], [], new Date(2026, 9, 3), new Date(2026, 10, 3)))).toBe(2_400_000); // next month's is due before that payday too
    expect(reservedForBills(billOccurrences([rent], [tx('p', 2026, 9, 3, 1_200_000, { counterparty: 'LANDLORD' })], new Date(2026, 9, 4), new Date(2026, 9, 20)))).toBe(0);
  });

  it('files payments in the bill bucket unless chosen by hand', () => {
    const t = tx('a', 2026, 9, 2, 1_200_000, { counterparty: 'Landlord', bucket: 'WANTS' });
    expect(applyBills([t], [rent], () => false)[0]!.bucket).toBe('NEEDS');
    expect(applyBills([t], [rent], manualBucketChoice({ byTx: { a: 'WANTS' }, byCounterparty: {} }))[0]!.bucket).toBe('WANTS');
    expect(applyBills([t], [rent], manualBucketChoice({ byTx: {}, byCounterparty: { landlord: 'WANTS' } }))[0]!.bucket).toBe('WANTS');
    expect(applyBills([t], [{ ...rent, payee: undefined }], () => false)[0]!.bucket).toBe('WANTS'); // no payee: never reassign
    void EMPTY_RULES;
  });

  it('suggests a monthly payment with its usual days, once', () => {
    const history = [tx('1', 2026, 6, 2, 1_200_000, { counterparty: 'LANDLORD' }), tx('2', 2026, 7, 3, 1_200_000, { counterparty: 'LANDLORD' }), tx('3', 2026, 8, 4, 1_200_000, { counterparty: 'LANDLORD' })];
    const s = suggestBills(history, [], [], new Date(2026, 8, 20));
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ payee: 'LANDLORD', amount: 1_200_000, dayFrom: 2, dayTo: 4 });
    expect(suggestBills(history, [rent], [], new Date(2026, 8, 20))).toHaveLength(0);
    expect(suggestBills(history, [], ['bill:landlord'], new Date(2026, 8, 20))).toHaveLength(0);
  });

  it('reminds before the window and when it passes unpaid', () => {
    const soon = billReminders(billOccurrences([rent], [], new Date(2026, 8, 29), new Date(2026, 9, 10)).filter((o) => o.start.getMonth() === 9), fmt);
    expect(soon.map((r) => r.id)).toEqual(['bill:rent:2026-10:soon']);
    expect(billReminders(billOccurrences([rent], [], new Date(2026, 8, 20), new Date(2026, 9, 10)).filter((o) => o.start.getMonth() === 9), fmt)).toHaveLength(0);
    const late = billReminders(billOccurrences([rent], [], new Date(2026, 9, 8), new Date(2026, 9, 20)), fmt);
    expect(late.map((r) => r.id)).toEqual(['bill:rent:2026-10:late']);
  });

  it('notifies each reminder once, and silently on the first run', async () => {
    const sent: string[] = [];
    let state = { initialized: true, ids: [] as string[] };
    const ledger = { load: async () => state, save: async (s: typeof state) => { state = s; } };
    const notifier = { notify: async (c: { title: string }) => { sent.push(c.title); } };
    const occs = billOccurrences([rent], [], new Date(2026, 9, 8), new Date(2026, 9, 20));
    expect(await notifyBillReminders(occs, ledger, notifier)).toBe(1);
    expect(await notifyBillReminders(occs, ledger, notifier)).toBe(0);
    state = { initialized: true, ids: [] };
    expect(await notifyBillReminders(occs, ledger, notifier, { silent: true })).toBe(0);
    expect(sent).toHaveLength(1);
    expect(state.ids).toHaveLength(1);
  });

  it('takes unpaid bills out of the daily allowance, but not ones paid', () => {
    const salary = tx('s', 2026, 8, 26, 3_000_000, { direction: 'CREDIT', isSalary: true });
    const base = { period: 'PAYDAY' as const, now: new Date(2026, 9, 10, 9), buckets: noFixed };
    const without = planCycle([salary], base);
    const withBill = planCycle([salary], { ...base, bills: [{ ...rent, dayFrom: 20, dayTo: 20, payee: undefined }] });
    expect(withBill.reserved).toBe(1_200_000);
    expect(withBill.dailyAllowance).toBeLessThan(without.dailyAllowance);
    const paid = planCycle([salary, tx('r', 2026, 9, 10, 1_200_000, { counterparty: 'X' })], { ...base, bills: [{ ...rent, dayFrom: 10, dayTo: 10, payee: undefined, bucket: undefined }] });
    expect(paid.reserved).toBe(0);
    expect(paid.spentToday).toBe(0);
  });

  it('ignores bills due after the next payday', () => {
    const salary = tx('s', 2026, 8, 26, 3_000_000, { direction: 'CREDIT', isSalary: true });
    const plan = planCycle([salary], { period: 'PAYDAY', now: new Date(2026, 9, 10, 9), buckets: noFixed, bills: [{ ...rent, dayFrom: 29, dayTo: 29 }] });
    expect(plan.reserved).toBe(0);
  });
});

describe('bills marked paid by hand', () => {
  const { billPaidKey, billsSummary, groupBills, BILL_TEMPLATES } = require('@/application/bills');
  it('counts as paid when no message came, and only for that month', () => {
    const key = billPaidKey('rent', new Date(2026, 9, 1));
    expect(key).toBe('rent:2026-10');
    const occs = billOccurrences([rent], [], new Date(2026, 9, 10), new Date(2026, 10, 10), [key]);
    expect(occs.find((o) => o.start.getMonth() === 9)).toMatchObject({ state: 'PAID', manual: true });
    expect(occs.find((o) => o.start.getMonth() === 10)!.state).toBe('UPCOMING');
  });

  it('is not reserved out of the daily allowance or reminded about', () => {
    const occs = billOccurrences([rent], [], new Date(2026, 9, 10), new Date(2026, 9, 20), ['rent:2026-10']);
    expect(reservedForBills(occs)).toBe(0);
    expect(billReminders(occs, (n: number) => `${n}`)).toEqual([]);
  });

  it('prefers a real payment over the manual mark', () => {
    const paid = tx('p', 2026, 9, 3, 1_200_000, { counterparty: 'Landlord' });
    const o = billOccurrences([rent], [paid], new Date(2026, 9, 10), new Date(2026, 9, 20), ['rent:2026-10'])[0]!;
    expect(o).toMatchObject({ state: 'PAID' });
    expect(o.manual).toBeUndefined();
    expect(o.paidBy).toBeDefined();
  });

  it('reaches the plan and the settings', () => {
    const salary = tx('s', 2026, 8, 26, 3_000_000, { direction: 'CREDIT', isSalary: true });
    const base = { period: 'PAYDAY' as const, now: new Date(2026, 9, 10, 9), buckets: noFixed, bills: [{ ...rent, dayFrom: 8, dayTo: 8, payee: undefined }] };
    expect(planCycle([salary], base).reserved).toBe(1_200_000);
    expect(planCycle([salary], { ...base, billsPaid: ['rent:2026-10'] }).reserved).toBe(0);
    expect(sanitizeSettings({ billsPaid: ['rent:2026-10', 'junk', 5] }).billsPaid).toEqual(['rent:2026-10']);
    expect(sanitizeSettings({}).billsPaid).toEqual([]);
  });

  it('summarises the month and groups the list', () => {
    const water: Bill = { id: 'water', name: 'Water', amount: 50_000, dayFrom: 20, dayTo: 20 };
    const power: Bill = { id: 'power', name: 'Power', amount: 80_000, dayFrom: 25, dayTo: 25 };
    const occs = billOccurrences([rent, water, power], [tx('p', 2026, 9, 3, 1_200_000, { counterparty: 'Landlord' })], new Date(2026, 9, 22), new Date(2026, 9, 22));
    expect(occs.map((o) => [o.bill.id, o.state])).toEqual([['rent', 'PAID'], ['water', 'OVERDUE'], ['power', 'UPCOMING']]);
    expect(billsSummary(occs)).toEqual({ count: 3, paidCount: 1, total: 1_330_000, paid: 1_200_000, remaining: 130_000, overdueCount: 1 });
    expect(groupBills(occs).map((g: { key: string; items: unknown[] }) => [g.key, g.items.length])).toEqual([['attention', 1], ['coming', 1], ['paid', 1]]);
  });

  it('leaves out empty groups and offers sensible templates', () => {
    expect(groupBills([])).toEqual([]);
    for (const t of BILL_TEMPLATES) expect(t.dayFrom <= t.dayTo && t.dayTo <= 31).toBe(true);
  });
});
