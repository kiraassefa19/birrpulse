import { assignBucket, resolveBucket, EMPTY_RULES } from '@/application/categorization';
import { assignIncome, EMPTY_INCOME_RULES } from '@/application/income';
import { assignTransfer, EMPTY_TRANSFER_RULES, resolveTransfer } from '@/application/transfer-rules';
import { mergeDuplicates } from '@/application/merge-duplicates';
import { DEFAULT_BUCKETS } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

const merged = { id: 'a', alsoIds: ['b'], counterparty: 'Shop', direction: 'DEBIT', kind: 'TRANSFER', isInternal: false, amount: 100 } as Transaction;

describe('a payment heard twice can be sorted again', () => {
  it('a new bucket replaces a choice left on the other message', () => {
    const old = { ...EMPTY_RULES, byTx: { b: 'FOOD' } };
    expect(resolveBucket(merged, old, DEFAULT_BUCKETS)).toBe('FOOD');
    const next = assignBucket(old, merged, 'TRANSPORT', false);
    expect(resolveBucket(merged, next, DEFAULT_BUCKETS)).toBe('TRANSPORT');
    expect(next.byTx).toEqual({ a: 'TRANSPORT' });
  });

  it('back to automatic clears every message of it', () => {
    const next = assignBucket({ ...EMPTY_RULES, byTx: { a: 'FOOD', b: 'TRANSPORT' } }, merged, null, false);
    expect(next.byTx).toEqual({});
  });

  it('a transfer choice and an income choice behave the same way', () => {
    const t = assignTransfer({ ...EMPTY_TRANSFER_RULES, byTx: { b: 'OWN' } }, merged, 'LOAN', false);
    expect(resolveTransfer(merged, t)).toBe('LOAN');
    const i = assignIncome({ ...EMPTY_INCOME_RULES, byTx: { b: 'GIFT' } }, merged, null, false);
    expect(i.byTx).toEqual({});
  });
});

describe('the same bank under two provider names', () => {
  const t = (o: Partial<Transaction>): Transaction => ({ id: `x${Math.random()}`, provider: 'DASHEN', direction: 'DEBIT', kind: 'TRANSFER', amount: 130_000, occurredAt: new Date(2026, 10, 21, 15, 17, 21), sourceSmsId: 's', isInternal: false, balanceAfter: 24_013, accountHint: '5123**456', ...o });
  it('is one payment when amount, balance and account all agree', () => {
    expect(mergeDuplicates([t({ via: 'Dashen Bank' }), t({ via: 'Dashen Super App', provider: 'CUSTOM-1' })]).txs).toHaveLength(1);
  });
  it('is one payment even when one message names no account', () => {
    expect(mergeDuplicates([t({ via: 'Dashen Bank' }), t({ via: 'Dashen Super App', provider: 'CUSTOM-1', accountHint: undefined })]).txs).toHaveLength(1);
  });
  it('is two payments when the accounts differ', () => {
    expect(mergeDuplicates([t({ via: 'Dashen Bank' }), t({ via: 'Dashen Super App', provider: 'CUSTOM-1', accountHint: '9999**222' })]).txs).toHaveLength(2);
  });
  it('is two payments when the balance differs or is missing', () => {
    expect(mergeDuplicates([t({ via: 'Dashen Bank' }), t({ via: 'Dashen Super App', provider: 'CUSTOM-1', balanceAfter: 5 })]).txs).toHaveLength(2);
    expect(mergeDuplicates([t({ via: 'Dashen Bank' }), t({ via: 'Dashen Super App', provider: 'CUSTOM-1', balanceAfter: undefined })]).txs).toHaveLength(2);
  });
});

import { buildTransactions } from '@/application/build-transactions';
import { NO_BUCKET } from '@/application/categorization';
import { matchesFilter } from '@/application/activity-filter';

describe('"No bucket" is a choice of its own', () => {
  const sms = { id: 'a', sender: 'CBE', body: 'Dear X your Account 1*****1234 has been debited with ETB 120.00 .Your Current Balance is ETB 500.00. Thank you for Banking with CBE!', receivedAt: new Date(2026, 10, 20, 12) };
  const first = () => buildTransactions([sms]).find((t) => t.direction === 'DEBIT')!;

  it('keeps a payment out of every bucket, and out of Unsorted', () => {
    const t = first();
    const rules = assignBucket(EMPTY_RULES, t, NO_BUCKET, false);
    const after = buildTransactions([sms], rules).find((x) => x.direction === 'DEBIT')!;
    expect(after.bucket).toBeUndefined();
    expect(after.noBucket).toBe(true);
    expect(matchesFilter(after, 'UNSORTED')).toBe(false);
  });

  it('automatic is different: clearing the choice lets the app suggest again', () => {
    const t = first();
    const none = assignBucket(EMPTY_RULES, t, NO_BUCKET, false);
    const back = assignBucket(none, t, null, false);
    expect(back.byTx).toEqual({});
    expect(buildTransactions([sms], back).find((x) => x.direction === 'DEBIT')!.noBucket).toBeUndefined();
  });

  it('can be applied to a payee, and replaced by a real bucket later', () => {
    const t = { ...first(), counterparty: 'Abebe Shop' };
    const rules = assignBucket(EMPTY_RULES, t, NO_BUCKET, true);
    expect(resolveBucket(t, rules, DEFAULT_BUCKETS)).toBeUndefined();
    const food = assignBucket(rules, t, 'FOOD', false);
    expect(resolveBucket(t, food, DEFAULT_BUCKETS)).toBe('FOOD');
  });
});
