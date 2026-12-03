import { CLASSIC_BUCKETS } from '@/domain/budget';
import { summarizePeriod } from '@/application/analytics/analytics-service';
import { computeInsights, monthRange } from '@/application/analytics/insights';
import { buildTransactions } from '@/application/build-transactions';
import { applySalary, isSalarySender, toggleSalarySender } from '@/application/salary';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { AccountConfig } from '@/domain/accounts';
import { formatEtb } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { CBE_REAL_CREDIT, CBE_REAL_SETTLEMENT } from './fixtures';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'CREDIT', kind: 'TRANSFER', amount: 3_000_000,
  occurredAt: new Date(2026, 9, 3, 12), sourceSmsId: `s${n}`, isInternal: false, ...o,
});
const salaryAccount: AccountConfig = { id: 'ACC_PAY', name: 'Salary', provider: 'CBE', digits: '2266', type: 'SPENDING', aliases: [], isSalary: true };
const range = [new Date(2026, 9, 1), new Date(2026, 10, 1)] as const;

describe('currency comes last', () => {
  it('writes the number then ETB', () => {
    expect(formatEtb(123450)).toBe('1,234.50 ETB');
    expect(formatEtb(-500)).toBe('-5.00 ETB');
  });
});

describe('salary detection', () => {
  const senders = ['suspense settlment bridge account'];

  it('flags credits from a salary sender, ignoring case and spacing', () => {
    const r = applySalary([tx({ counterparty: ' Suspense Settlment  BRIDGE account'.replace('  ', ' ') })], { salarySenders: senders, accounts: [] });
    expect(r[0]!.isSalary).toBe(true);
    expect(isSalarySender('Someone Else', senders)).toBe(false);
  });

  it('flags outside credits into a salary account, but not transfers, debits or paybacks', () => {
    const rules = { salarySenders: [], accounts: [salaryAccount] };
    const into = tx({ accountId: 'ACC_PAY' });
    const internal = tx({ accountId: 'ACC_PAY', isInternal: true });
    const debit = tx({ accountId: 'ACC_PAY', direction: 'DEBIT' });
    const payback = tx({ accountId: 'ACC_PAY', amount: 100, paybackApplied: 100, paybackFor: 'x' });
    const r = applySalary([into, internal, debit, payback], rules);
    expect(r.map((t) => !!t.isSalary)).toEqual([true, false, false, false]);
  });

  it('adds and removes senders case-insensitively', () => {
    expect(toggleSalarySender([], 'ACME PLC')).toEqual(['acme plc']);
    expect(toggleSalarySender(['acme plc'], ' Acme Plc ')).toEqual([]);
    expect(toggleSalarySender(['a'], '   ')).toEqual(['a']);
  });
});

describe('budget percentages follow the chosen base', () => {
  const salary = tx({ id: 'sal', amount: 3_000_000, isSalary: true });
  const bonus = tx({ id: 'gift', amount: 1_000_000, occurredAt: new Date(2026, 9, 5, 12) });
  const all = [salary, bonus];
  const needs = (s: ReturnType<typeof summarizePeriod>) => s.buckets.find((b) => b.id === 'NEEDS')!.allocated;

  it('uses all income by default', () => {
    const s = summarizePeriod(all, ...range, CLASSIC_BUCKETS);
    expect(s.income).toBe(4_000_000);
    expect(s.salaryIncome).toBe(3_000_000);
    expect(needs(s)).toBe(2_000_000);
  });

  it('uses salary only when asked: 50% of 30,000 = 15,000', () => {
    const s = summarizePeriod(all, ...range, CLASSIC_BUCKETS, 'SALARY');
    expect(s.budgetBase).toBe(3_000_000);
    expect(needs(s)).toBe(1_500_000);
    expect(s.income).toBe(4_000_000);
  });

  it('flows through insights', () => {
    const i = computeInsights(all, monthRange(new Date(2026, 9, 20)), CLASSIC_BUCKETS, new Date(2026, 9, 20), 'SALARY');
    expect(i.current.budgetBase).toBe(3_000_000);
  });
});

describe('end to end with a real message', () => {
  it('marks the settlement-account credit as salary once its sender is a salary source', () => {
    const settings = { ...cloneDefaults(), salarySenders: ['suspense settlment bridge account'] };
    const txs = buildTransactions([CBE_REAL_SETTLEMENT, CBE_REAL_CREDIT], undefined, undefined, settings);
    expect(txs.find((t) => t.amount === 11_036_080)?.isSalary).toBe(true);
    expect(txs.find((t) => t.amount === 74_200)?.isSalary).toBeUndefined();
  });

  it('marks credits into a salary account by its digits', () => {
    const settings = { ...cloneDefaults(), accounts: [salaryAccount] };
    const txs = buildTransactions([CBE_REAL_CREDIT], undefined, undefined, settings);
    expect(txs[0]).toMatchObject({ accountId: 'ACC_PAY', isSalary: true });
  });
});

describe('saved salary settings', () => {
  it('keeps valid values and falls back otherwise', () => {
    expect(sanitizeSettings({ salarySenders: [' ACME ', 'acme', ''], budgetBase: 'SALARY' })).toMatchObject({ salarySenders: ['acme'], budgetBase: 'SALARY' });
    expect(sanitizeSettings({ budgetBase: 'weird' }).budgetBase).toBe('ALL');
    expect(sanitizeSettings({}).salarySenders).toEqual([]);
    expect(sanitizeSettings({ accounts: [{ ...salaryAccount }] }).accounts[0]!.isSalary).toBe(true);
  });
});
