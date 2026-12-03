import { accountTitle, assignAutoAccounts, mergeAccounts, resolveAccount, suggestAccountMerges, summarizeAccounts } from '@/application/accounts';
import { buildTransactions } from '@/application/build-transactions';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { Transaction } from '@/domain/transaction';
import { sms } from './fixtures';

let n = 0;
const tx = (provider: string, accountHint?: string, balance = 100): Transaction => ({
  id: `t${++n}`, provider, direction: 'DEBIT', kind: 'TRANSFER', amount: 1, occurredAt: new Date(2026, 9, 1, 12, n),
  sourceSmsId: 's', isInternal: false, accountHint, balanceAfter: balance,
});
const label = (id: string) => ({ AWASH: 'Awash Bank', DASHEN: 'Dashen Bank', TELEBIRR: 'telebirr', CBO: 'Coop Bank of Oromia', CBE: 'CBE' } as Record<string, string>)[id] ?? id;
const summarize = (txs: Transaction[]) => summarizeAccounts(assignAutoAccounts(txs), []);

describe('wallet or bank account', () => {
  it('only telebirr and tagged wallets are called wallets; a bank account with no number is still a bank account', () => {
    const s = summarize([tx('AWASH'), tx('AWASH', '****1500'), tx('DASHEN'), tx('TELEBIRR'), tx('CBO', 'EBirr wallet')]);
    const titles = s.map((a) => accountTitle(a, label)).sort();
    expect(titles).toEqual(['Awash Bank account', 'Awash Bank ••1500', 'Coop Bank of Oromia wallet', 'Dashen Bank account', 'telebirr wallet']);
  });

  it('shows the name the user chose', () => {
    const named = { id: 'A', name: 'Salary', provider: 'AWASH', digits: '1500', type: 'SPENDING' as const, aliases: [] };
    const [a] = summarizeAccounts([], [named]);
    expect(accountTitle(a!, label)).toBe('Salary');
  });
});

describe('offering to merge "number not shown" into the numbered account', () => {
  const awash = [...Array.from({ length: 5 }, () => tx('AWASH')), tx('AWASH', '****1500'), tx('AWASH', '****1500')];

  it('suggests it when a bank has one numbered account and one group with no number', () => {
    const [m] = suggestAccountMerges(summarize(awash));
    expect(m).toMatchObject({ provider: 'AWASH' });
    expect(m!.numberless.count).toBe(5);
    expect(m!.target.digits).toBe('1500');
  });

  it('does not guess when it is ambiguous, for wallets, or after the user said no', () => {
    expect(suggestAccountMerges(summarize([...awash, tx('AWASH', '****9999')]))).toEqual([]); // two numbered accounts
    expect(suggestAccountMerges(summarize([tx('TELEBIRR'), tx('TELEBIRR')]))).toEqual([]);
    expect(suggestAccountMerges(summarize([tx('AWASH'), tx('AWASH')]))).toEqual([]); // nothing numbered to join
    expect(suggestAccountMerges(summarize(awash), ['merge:AWASH'])).toEqual([]);
  });

  it('after merging, messages with no number follow the account, and the duplicate disappears', () => {
    const found = summarize(awash);
    const [m] = suggestAccountMerges(found);
    const accounts = mergeAccounts([], [m!.numberless, m!.target], 'Awash Bank ••1500');
    expect(accounts[0]).toMatchObject({ digits: '1500', absorbsNumberless: true });
    expect(resolveAccount({ provider: 'AWASH' }, accounts)?.id).toBe(accounts[0]!.id);
    expect(resolveAccount({ provider: 'AWASH', accountHint: '****1500' }, accounts)?.id).toBe(accounts[0]!.id);
    expect(resolveAccount({ provider: 'AWASH', accountHint: '****7777' }, accounts)).toBeUndefined();

    const after = summarizeAccounts(assignAutoAccounts(awash.map((t) => ({ ...t, accountId: resolveAccount(t, accounts)?.id }))), accounts);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ count: 7, kind: 'bank' });
    expect(suggestAccountMerges(after)).toEqual([]);
  });

  it('does not let an absorbing bank account take another bank\'s unnumbered messages', () => {
    const accounts = mergeAccounts([], summarize(awash), 'Awash main');
    expect(resolveAccount({ provider: 'DASHEN' }, accounts)).toBeUndefined();
  });

  it('is remembered when saved', () => {
    const accounts = mergeAccounts([], summarize(awash), 'Awash main');
    expect(sanitizeSettings(JSON.parse(JSON.stringify({ accounts }))).accounts[0]!.absorbsNumberless).toBe(true);
  });
});

describe('through the whole pipeline', () => {
  const transfer = sms('1', 'AwashBank', 'Dear Customer , You have transferred to other bank ETB  225  To 961175 (ABEL TESFAYE KEBEDE) In Bank of Abyssinia with charge of 1.35 VAT: 0.21  EDRRF 0.07 ETB. Your available Balance is  ETB 369.72.', new Date(2026, 9, 1, 10));
  const withNumber = sms('2', 'AwashBank', 'Your account ****1500 has been debited with ETB 100.00 on 01/10/2026 11:00:00. Your available balance is ETB 269.72', new Date(2026, 9, 1, 11));

  it('shows one Awash account once confirmed, even though only some messages print the number', () => {
    const first = buildTransactions([transfer, withNumber], undefined, undefined, cloneDefaults());
    const found = summarizeAccounts(first, []);
    expect(found).toHaveLength(2);
    const [m] = suggestAccountMerges(found);
    const accounts = mergeAccounts([], [m!.numberless, m!.target], 'Awash Bank ••1500');
    const after = buildTransactions([transfer, withNumber], undefined, undefined, { ...cloneDefaults(), accounts });
    const merged = summarizeAccounts(after, accounts);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ count: 2, balance: 26_972 }); // the latest balance, 269.72
  });
});
