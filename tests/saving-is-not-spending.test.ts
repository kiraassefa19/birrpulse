import { buildActivityView } from '@/application/activity-view';
import { matchesFilter } from '@/application/activity-filter';
import { resolveRange } from '@/application/date-ranges';
import { lastDaysSpend } from '@/application/home-summary';
import { savingOf, spendingOf } from '@/application/splits';
import { Transaction } from '@/domain/transaction';

let n = 0;
const base = { provider: 'CBE', kind: 'TRANSFER' as const, isInternal: false, sourceSmsId: 'x' };
const debit = (birr: number, o: Partial<Transaction> = {}): Transaction => ({ ...base, id: `d${++n}`, direction: 'DEBIT', amount: birr * 100, occurredAt: new Date(2026, 9, 10, 12), counterparty: 'Shop', ...o });

const equbPay = debit(1000, { equb: 'eq1', bucket: 'SAVINGS', counterparty: 'Almaz Equb' });
const savingsBucketPay = debit(300, { bucket: 'SAVINGS' });
const groceries = debit(200, { bucket: 'FOOD' });

describe('saving is not spending', () => {
  it('splits what a payment is into spending and saving', () => {
    expect(spendingOf(equbPay)).toBe(0);
    expect(savingOf(equbPay)).toBe(100_000);
    expect(spendingOf(savingsBucketPay)).toBe(0);
    expect(savingOf(savingsBucketPay)).toBe(30_000);
    expect(spendingOf(groceries)).toBe(20_000);
    expect(savingOf(groceries)).toBe(0);
  });

  it('an equb filed under another bucket by hand still counts as saving', () => {
    const odd = debit(500, { equb: 'eq1', bucket: 'FAMILY' });
    expect(spendingOf(odd)).toBe(0);
    expect(savingOf(odd)).toBe(50_000);
  });

  it('Activity totals, Spent and Saved filters keep them apart', () => {
    const txs = [equbPay, savingsBucketPay, groceries];
    const q = { filter: 'ALL' as const, range: resolveRange('ALL', new Date(2026, 9, 31)), accountKey: 'ALL', query: '', sort: 'NEWEST' as const, now: new Date(2026, 9, 31) };
    expect(buildActivityView(txs, q as never).spent).toBe(20_000);
    expect(txs.filter((t) => matchesFilter(t, 'SPENT'))).toEqual([groceries]);
    expect(txs.filter((t) => matchesFilter(t, 'SAVED'))).toEqual([equbPay, savingsBucketPay]);
  });

  it("Home's daily bars ignore saving", () => {
    const bars = lastDaysSpend([equbPay, savingsBucketPay, groceries], new Date(2026, 9, 10, 18), 7);
    expect(bars.reduce((s, v) => s + v, 0)).toBe(20_000);
  });
});
