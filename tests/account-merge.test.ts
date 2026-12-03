import { accountKeyOf, assignAutoAccounts, mergeAccounts, removeHint, resolveAccount, summarizeAccounts } from '@/application/accounts';
import { buildTransactions } from '@/application/build-transactions';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { AccountConfig, sameAccountHint } from '@/domain/accounts';
import { Transaction } from '@/domain/transaction';
import { sms } from './fixtures';

let n = 0;
const tx = (provider: string, accountHint?: string, balance = 100): Transaction => ({
  id: `t${++n}`, provider, direction: 'DEBIT', kind: 'TRANSFER', amount: 1, occurredAt: new Date(2026, 9, 1, 12, n),
  sourceSmsId: 's', isInternal: false, accountHint, balanceAfter: balance,
});

describe('one account printed in different ways', () => {
  it.each([
    ['5387********011', '****7011', true], // Dashen: last three digits in one message, last four in another
    ['****2266', '1*****2266', true],
    ['****2266', '****2266', true],
    ['5387********011', '5388********011', false], // different start
    ['****2266', '****2267', false],
    ['EBirr wallet', 'EBirr wallet', true],
    ['EBirr wallet', '****2266', false],
    [undefined, undefined, true],
    [undefined, '****2266', false],
  ])('%s and %s', (a, b, expected) => expect(sameAccountHint(a, b)).toBe(expected));
});

describe('automatic accounts', () => {
  it('shows an account once however the bank prints it', () => {
    const txs = assignAutoAccounts([tx('DASHEN', '5387********011'), tx('DASHEN', '****7011'), tx('DASHEN', '****7011'), tx('CBE', '****2266'), tx('CBE', '1*****2266')]);
    const summary = summarizeAccounts(txs, []);
    expect(summary.map((a) => [a.provider, a.digits, a.count])).toEqual([['DASHEN', '7011', 3], ['CBE', '2266', 2]]);
    expect(summary[0]!.hints.sort()).toEqual(['****7011', '5387********011']);
  });

  it('bridges groups that only join up later', () => {
    const txs = assignAutoAccounts([tx('DASHEN', '****011'), tx('DASHEN', '****7011'), tx('DASHEN', '5387********011')]);
    expect(new Set(txs.map((t) => t.accountId)).size).toBe(1);
  });

  it('keeps accounts at different banks, and a wallet apart from a bank account', () => {
    const txs = assignAutoAccounts([tx('CBO', '****1234'), tx('CBO', 'EBirr wallet'), tx('CBO'), tx('CBE', '****1234')]);
    expect(new Set(txs.map((t) => t.accountId)).size).toBe(4);
  });

  it('gives the same account the same id every time, in any message order', () => {
    const a = assignAutoAccounts([tx('DASHEN', '****011'), tx('DASHEN', '****7011')]);
    const b = assignAutoAccounts([tx('DASHEN', '****7011'), tx('DASHEN', '****011')]);
    expect(a[0]!.accountId).toBe(b[0]!.accountId);
    expect(a[0]!.accountId).toBe('auto:DASHEN|7011');
  });

  it('leaves accounts the user already named alone', () => {
    const named = { ...tx('CBE', '****2266'), accountId: 'ACC_MINE' };
    expect(assignAutoAccounts([named])[0]!.accountId).toBe('ACC_MINE');
  });

  it('lets Activity filter by an account no matter which printed form a transaction used', () => {
    const txs = assignAutoAccounts([tx('DASHEN', '5387********011'), tx('DASHEN', '****7011')]);
    expect(accountKeyOf(txs[0]!)).toBe(accountKeyOf(txs[1]!));
  });
});

describe('merging accounts by hand', () => {
  const summaries = (txs: Transaction[], accounts: AccountConfig[] = []) => summarizeAccounts(txs, accounts);

  it('merges two detected accounts into one named account that recognises both', () => {
    const txs = [tx('CBE', '****2266'), tx('CBE', '****9999')]; // two accounts, but the user knows they are one
    const found = summaries(assignAutoAccounts(txs));
    expect(found).toHaveLength(2);
    const accounts = mergeAccounts([], found, 'Salary account');
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ name: 'Salary account', provider: 'CBE' });
    expect(accounts[0]!.hints!.sort()).toEqual(['****2266', '****9999']);
    // after merging, both kinds of message belong to the one account
    expect(resolveAccount({ provider: 'CBE', accountHint: '****9999' }, accounts)?.id).toBe(accounts[0]!.id);
    expect(resolveAccount({ provider: 'CBE', accountHint: '****2266' }, accounts)?.id).toBe(accounts[0]!.id);
    const after = summaries(assignAutoAccounts(txs.map((t) => ({ ...t, accountId: resolveAccount(t, accounts)?.id }))), accounts);
    expect(after).toHaveLength(1);
    expect(after[0]!.count).toBe(2);
  });

  it('keeps the first named account and absorbs the rest, keeping salary, aliases and the number', () => {
    const a: AccountConfig = { id: 'A', name: 'Salary', provider: 'CBE', digits: '2266', number: '1000012266', type: 'SPENDING', aliases: ['pay'], isSalary: true };
    const b: AccountConfig = { id: 'B', name: 'Old copy', provider: 'CBE', digits: '9999', type: 'SPENDING', aliases: ['copy'] };
    const c: AccountConfig = { id: 'C', name: 'Other bank', provider: 'AWASH', digits: '1', type: 'SPENDING', aliases: [] };
    const out = mergeAccounts([a, b, c], summaries([tx('CBE', '****2266'), tx('CBE', '****9999')], [a, b]), '');
    expect(out.map((x) => x.id)).toEqual(['A', 'C']);
    expect(out[0]).toMatchObject({ name: 'Salary', number: '1000012266', isSalary: true });
    expect(out[0]!.aliases.sort()).toEqual(['copy', 'pay']);
  });

  it('refuses to merge accounts at different banks, and does nothing for fewer than two', () => {
    const found = summaries(assignAutoAccounts([tx('CBE', '****2266'), tx('AWASH', '****2266')]));
    expect(() => mergeAccounts([], found, 'X')).toThrow(/same bank/);
    expect(mergeAccounts([], found.slice(0, 1), 'X')).toEqual([]);
  });

  it('can take a printed form back off, splitting the account again', () => {
    const merged = mergeAccounts([], summaries(assignAutoAccounts([tx('CBE', '****2266'), tx('CBE', '****9999')])), 'Both');
    const split = removeHint(merged, merged[0]!.id, '****9999');
    expect(split[0]!.hints).toEqual(['****2266']);
    expect(resolveAccount({ provider: 'CBE', accountHint: '****9999' }, split)).toBeUndefined();
  });

  it('survives being saved and read back', () => {
    const merged = mergeAccounts([], summaries(assignAutoAccounts([tx('CBE', '****2266'), tx('CBE', '****9999')])), 'Both');
    const saved = JSON.parse(JSON.stringify({ accounts: merged }));
    expect(sanitizeSettings(saved).accounts[0]!.hints!.sort()).toEqual(['****2266', '****9999']);
  });
});

describe('through the whole pipeline', () => {
  const debit = (hint: string, id: string) => sms(id, 'DASHENBANK', `Your account ${hint} has been debited with ETB 100.00 on 01/10/2026 10:00:00. Your current balance is ETB 900.00`, new Date(2026, 9, 1, 10, Number(id)));

  it('Home and My accounts list one Dashen account, not two', () => {
    const txs = buildTransactions([debit('5387********011', '1'), debit('****7011', '2')], undefined, undefined, cloneDefaults());
    expect(summarizeAccounts(txs, [])).toHaveLength(1);
  });
});
