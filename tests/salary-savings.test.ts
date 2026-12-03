import { cloneBuckets, CLASSIC_BUCKETS } from '@/domain/budget';
import { summarizePeriod } from '@/application/analytics/analytics-service';
import { suggestBucket } from '@/application/categorization';
import { planCycle } from '@/application/pay-cycle';
import { applySalary } from '@/application/salary';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { AccountConfig } from '@/domain/accounts';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'CREDIT', kind: 'TRANSFER', amount: 3_000_000, accountId: 'ACC_PAY',
  occurredAt: new Date(2026, 9, 3, 12), sourceSmsId: `s${n}`, isInternal: false, ...o,
});
const salaryAccount: AccountConfig = { id: 'ACC_PAY', name: 'Salary account', provider: 'CBE', digits: '2266', type: 'SPENDING', aliases: [], isSalary: true };
const range = [new Date(2026, 9, 1), new Date(2026, 10, 1)] as const;

describe('which deposits into the salary account count as salary', () => {
  const payer = tx({ counterparty: 'ACME PLC' });
  const friend = tx({ counterparty: 'A FRIEND', amount: 500_000 });
  const gift = tx({ counterparty: undefined, amount: 100_000 });

  it('only the salary payer once a payer has been named', () => {
    const r = applySalary([payer, friend, gift], { salarySenders: ['acme plc'], accounts: [salaryAccount] });
    expect(r.map((t) => !!t.isSalary)).toEqual([true, false, false]);
  });

  it('any outside deposit until a payer is named, so setup still works with just the account', () => {
    const r = applySalary([payer, friend], { salarySenders: [], accounts: [salaryAccount] });
    expect(r.map((t) => !!t.isSalary)).toEqual([true, true]);
  });

  it('never counts transfers between your own accounts or paybacks', () => {
    const own = tx({ counterparty: 'ACME PLC', isInternal: true });
    const payback = tx({ counterparty: 'ACME PLC', paybackApplied: 3_000_000, paybackFor: 'x' });
    expect(applySalary([own, payback], { salarySenders: ['acme plc'], accounts: [salaryAccount] }).some((t) => t.isSalary)).toBe(false);
  });
});

describe('the Savings limit comes from salary, not from every deposit', () => {
  const salary = tx({ counterparty: 'ACME PLC', isSalary: true, amount: 3_000_000 });
  const gift = tx({ counterparty: 'A FRIEND', amount: 1_000_000 }); // not salary
  const txs = [salary, gift];
  const savings = (s: ReturnType<typeof summarizePeriod>) => s.buckets.find((b) => b.id === 'SAVINGS')!;
  const needs = (s: ReturnType<typeof summarizePeriod>) => s.buckets.find((b) => b.id === 'NEEDS')!;

  it('works out Savings from salary (20% of 30,000), while the other buckets still use all income', () => {
    const s = summarizePeriod(txs, ...range, CLASSIC_BUCKETS);
    expect(savings(s).allocated).toBe(600_000); // 20% of the 30,000 salary
    expect(needs(s).allocated).toBe(2_000_000); // 50% of all 40,000 income
  });

  it('a gift never raises it, however big', () => {
    const big = summarizePeriod([salary, tx({ counterparty: 'A FRIEND', amount: 90_000_000 })], ...range, CLASSIC_BUCKETS);
    expect(savings(big).allocated).toBe(600_000);
  });

  it('can be switched off, to treat Savings like the other buckets', () => {
    const s = summarizePeriod(txs, ...range, CLASSIC_BUCKETS, 'ALL', false);
    expect(savings(s).allocated).toBe(800_000); // 20% of all 40,000
  });

  it('falls back to all income while no salary has been recognised', () => {
    const s = summarizePeriod([gift], ...range, CLASSIC_BUCKETS);
    expect(savings(s).allocated).toBe(200_000);
  });

  it('is unchanged when the budget is already salary-only, and for a fixed-amount Savings bucket', () => {
    expect(savings(summarizePeriod(txs, ...range, CLASSIC_BUCKETS, 'SALARY')).allocated).toBe(600_000);
    const fixed = CLASSIC_BUCKETS.map((b) => (b.id === 'SAVINGS' ? { ...b, share: 0, mode: 'AMOUNT' as const, amount: 123_400 } : b));
    const withFixed = [...fixed.slice(0, 2), { ...fixed[2]!, share: 0 }];
    expect(() => summarizePeriod(txs, ...range, withFixed)).not.toThrow();
    expect(savings(summarizePeriod(txs, ...range, withFixed)).allocated).toBe(123_400);
  });

  it('flows into the payday plan\'s savings target', () => {
    const plan = planCycle(txs, { buckets: CLASSIC_BUCKETS, now: new Date(2026, 9, 5), period: 'MONTH' });
    expect(plan.savingsTarget).toBe(600_000);
    expect(planCycle(txs, { buckets: CLASSIC_BUCKETS, now: new Date(2026, 9, 5), period: 'MONTH', savingsFromSalaryOnly: false }).savingsTarget).toBe(800_000);
  });
});

describe('nothing is filed under Savings by accident', () => {
  const buckets = cloneBuckets(CLASSIC_BUCKETS);
  const debit = (counterparty: string) => ({ id: 'x', direction: 'DEBIT' as const, kind: 'TRANSFER' as const, isInternal: false, counterparty });

  it('"deposit" in a payee name no longer means Savings', () => {
    expect(suggestBucket(debit('COOPay Deposit'), buckets)).toBeUndefined();
    expect(suggestBucket(debit('Cash Deposit Bole'), buckets)).toBeUndefined();
  });

  it('real savings words still do', () => {
    expect(suggestBucket(debit('Equb Savings'), buckets)).toBe('SAVINGS');
    expect(suggestBucket(debit('Investment fund'), buckets)).toBe('SAVINGS');
  });

  it('updates the old default keyword list but leaves a list the user edited alone', () => {
    const oldDefault = CLASSIC_BUCKETS.map((b) => (b.id === 'SAVINGS' ? { ...b, keywords: ['saving', 'equb', 'invest', 'deposit'] } : b));
    expect(sanitizeSettings({ buckets: oldDefault }).buckets.find((b) => b.id === 'SAVINGS')!.keywords).toEqual(['saving', 'equb', 'invest']);
    const custom = CLASSIC_BUCKETS.map((b) => (b.id === 'SAVINGS' ? { ...b, keywords: ['deposit', 'my fund'] } : b));
    expect(sanitizeSettings({ buckets: custom }).buckets.find((b) => b.id === 'SAVINGS')!.keywords).toEqual(['deposit', 'my fund']);
  });

  it('remembers the new setting, defaulting to on', () => {
    expect(sanitizeSettings({}).savingsFromSalaryOnly).toBe(true);
    expect(sanitizeSettings({ savingsFromSalaryOnly: false }).savingsFromSalaryOnly).toBe(false);
  });
});
