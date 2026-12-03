import { computeInsights, monthRange } from '@/application/analytics/insights';
import { applyAccounts, resolveAccount, summarizeAccounts, upgradePairsToSavings } from '@/application/accounts';
import { buildTransactions } from '@/application/build-transactions';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { AccountConfig, accountDigits, digitsMatch } from '@/domain/accounts';
import { Transaction } from '@/domain/transaction';
import { extractCounterpartyAccount } from '@/infrastructure/parsers/shared';
import { sms } from './fixtures';

const salary: AccountConfig = { id: 'ACC_SALARY', name: 'Salary account', provider: 'CBE', digits: '1111', type: 'SPENDING', aliases: [] };
const savings: AccountConfig = { id: 'ACC_SAVINGS', name: 'Savings', provider: 'CBE', digits: '2222', type: 'SAVINGS', aliases: ['equb savings'] };
const wallet: AccountConfig = { id: 'ACC_TELE', name: 'Telebirr', provider: 'TELEBIRR', digits: '', type: 'SPENDING', aliases: [] };

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 500_000,
  occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `s${n}`, isInternal: false, ...o,
});

describe('account digits', () => {
  it('takes the visible end of masked numbers', () => {
    expect(accountDigits('1*****1234')).toBe('1234');
    expect(accountDigits('5387********011')).toBe('011');
    expect(accountDigits('1000123456')).toBe('3456');
    expect(accountDigits('1234****')).toBe('1234');
    expect(accountDigits(undefined)).toBe('');
  });
  it('matches digits that end the same way', () => {
    expect(digitsMatch('7011', '011')).toBe(true);
    expect(digitsMatch('1111', '2222')).toBe(false);
    expect(digitsMatch('', '1')).toBe(false);
  });
});

describe('resolving accounts', () => {
  it('matches by bank and digits, wallets without digits take unnumbered messages', () => {
    expect(resolveAccount({ provider: 'CBE', accountHint: '1*****1111' }, [salary, savings])?.id).toBe('ACC_SALARY');
    expect(resolveAccount({ provider: 'CBE', accountHint: '1*****9999' }, [salary, savings])).toBeUndefined();
    expect(resolveAccount({ provider: 'TELEBIRR' }, [wallet])?.id).toBe('ACC_TELE');
    expect(resolveAccount({ provider: 'CBE' }, [wallet])).toBeUndefined();
  });
});

describe('own-account transfers', () => {
  const accounts = [salary, savings];

  it('treats a payment to a savings account number as moved to savings', () => {
    const [t] = applyAccounts([tx({ accountHint: '1*****1111', counterpartyAccount: '1000002222' })], accounts);
    expect(t).toMatchObject({ accountId: 'ACC_SALARY', isInternal: true, transferKind: 'SAVINGS' });
  });

  it('recognises alias names, including a plain account as an own transfer', () => {
    expect(applyAccounts([tx({ counterparty: 'Equb Savings' })], accounts)[0]).toMatchObject({ isInternal: true, transferKind: 'SAVINGS' });
    const own = applyAccounts([tx({ counterpartyAccount: '1000001111', accountHint: '1*****2222' })], accounts)[0]!;
    expect(own).toMatchObject({ isInternal: true, transferKind: 'OWN' });
  });

  it('never overrides a decision the user made, and ignores credits', () => {
    const locked = tx({ counterparty: 'Equb Savings', internalLocked: true });
    expect(applyAccounts([locked], accounts)[0]!.isInternal).toBe(false);
    expect(applyAccounts([tx({ direction: 'CREDIT', counterparty: 'Equb Savings' })], accounts)[0]!.isInternal).toBe(false);
  });

  it('upgrades an automatically paired transfer into savings', () => {
    const out = tx({ id: 'o', accountHint: '1*****1111', isInternal: true, transferKind: 'OWN', pairedWith: 'i' });
    const into = tx({ id: 'i', direction: 'CREDIT', accountHint: '1*****2222', accountId: 'ACC_SAVINGS', isInternal: true, transferKind: 'OWN', pairedWith: 'o' });
    const r = upgradePairsToSavings([out, into], accounts);
    expect(r.every((t) => t.transferKind === 'SAVINGS')).toBe(true);
  });
});

describe('salary to savings, end to end', () => {
  const debit = sms('1', 'CBE', 'Dear Customer, your Account 1*****1111 has been Debited with ETB 4,000.00. Your Current Balance is ETB 6,000.00. Thank you for Banking with CBE', new Date(2026, 9, 1, 12, 0));
  const credit = sms('2', 'CBE', 'Dear Customer, your Account 1*****2222 has been Credited with ETB 4,000.00 from Kebede, on 01/10/2026 at 12:01:00 with Ref No FT1 Your Current Balance is ETB 9,000.00 Thank you for Banking with CBE', new Date(2026, 9, 1, 12, 1));
  const settings = { ...cloneDefaults(), accounts: [salary, savings] };

  it('pairs the two CBE accounts and counts it as savings', () => {
    const txs = buildTransactions([debit, credit], undefined, undefined, settings);
    expect(txs.every((t) => t.isInternal && t.transferKind === 'SAVINGS')).toBe(true);
    const i = computeInsights(txs, monthRange(new Date(2026, 9, 20)), undefined, new Date(2026, 9, 20));
    expect(i.current.expenses).toBe(0);
    expect(i.current.income).toBe(0);
    expect(i.current.savedToSavings).toBe(400_000);
  });

  it('summarises per-account balances and flags unnamed accounts', () => {
    const txs = buildTransactions([debit, credit], undefined, undefined, settings);
    const s = summarizeAccounts(txs, [salary, savings]);
    expect(s.find((a) => a.key === 'ACC_SALARY')).toMatchObject({ balance: 600_000, count: 1 });
    expect(s.find((a) => a.key === 'ACC_SAVINGS')).toMatchObject({ balance: 900_000 });
    const unnamed = summarizeAccounts(buildTransactions([debit, credit]), []);
    expect(unnamed.map((a) => a.digits).sort()).toEqual(['1111', '2222']);
    expect(unnamed.every((a) => !a.account)).toBe(true);
  });

  it('groups insights by account', () => {
    const txs = buildTransactions([debit, credit], undefined, undefined, { ...settings, accounts: [salary, savings] });
    const keys = computeInsights(txs.map((t) => ({ ...t, isInternal: false })), monthRange(new Date(2026, 9, 20)), undefined, new Date(2026, 9, 20)).byAccount.map((a) => a.key).sort();
    expect(keys).toEqual(['ACC_SALARY', 'ACC_SAVINGS']);
  });
});

describe('parsing and storing', () => {
  it('finds destination account numbers', () => {
    expect(extractCounterpartyAccount('You have sent ETB 250.00 To (1000123456) - SELAM by Transaction')).toBe('1000123456');
    expect(extractCounterpartyAccount('transferred to account 5001****23 on 01/10')).toBe('5001****23');
    expect(extractCounterpartyAccount('debited to your account 1000123456')).toBeUndefined();
  });

  it('keeps valid saved accounts and drops malformed ones', () => {
    const s = sanitizeSettings({ accounts: [{ ...savings, type: 'WEIRD' }, { id: 5 }, null] });
    expect(s.accounts).toHaveLength(1);
    expect(s.accounts[0]).toMatchObject({ id: 'ACC_SAVINGS', type: 'SPENDING' });
    expect(sanitizeSettings({}).accounts).toEqual([]);
  });
});
