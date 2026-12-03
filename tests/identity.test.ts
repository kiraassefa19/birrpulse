import { applyAccounts, resolveAccount } from '@/application/accounts';
import { buildTransactions } from '@/application/build-transactions';
import { isOwnName } from '@/application/own-name';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { AccountConfig, lastDigits, matchesAccountNumber, parseVisibleNumber } from '@/domain/accounts';
import { Transaction } from '@/domain/transaction';
import { sms } from './fixtures';

describe('reading the part of an account number a message shows', () => {
  it.each([
    ['****2266', { prefix: '', suffix: '2266', masked: true }],
    ['XXXX2266', { prefix: '', suffix: '2266', masked: true }],
    ['1*****1234', { prefix: '1', suffix: '1234', masked: true }],
    ['5387********011', { prefix: '5387', suffix: '011', masked: true }],
    ['1000123456', { prefix: '1000123456', suffix: '1000123456', masked: false }],
    ['1000-123-456', { prefix: '1000123456', suffix: '1000123456', masked: false }],
  ])('%s', (hint, expected) => expect(parseVisibleNumber(hint)).toEqual(expected));

  it('ignores wallet names, empty text and too few digits', () => {
    for (const hint of ['EBirr wallet', '', undefined, '**12', '12', 'acct 1234']) expect(parseVisibleNumber(hint)).toBeUndefined();
  });
});

describe('matching a shown number to the full account number by its first and last digits', () => {
  const full = '5387123456789011';

  it('accepts every way the bank may print it', () => {
    expect(matchesAccountNumber('5387********011', full)).toBe(true); // Dashen: first four and last three
    expect(matchesAccountNumber('****9011', full)).toBe(true); // CBE: last four only
    expect(matchesAccountNumber('5*****9011', full)).toBe(true);
    expect(matchesAccountNumber('5387123456789011', full)).toBe(true);
    expect(matchesAccountNumber('5387-1234-5678-9011', full)).toBe(true);
  });

  it('rejects another account that shares only one end', () => {
    expect(matchesAccountNumber('5387********012', full)).toBe(false);
    expect(matchesAccountNumber('5388********011', full)).toBe(false);
    expect(matchesAccountNumber('****1111', full)).toBe(false);
  });

  it('ignores leading zeros and short or missing input', () => {
    expect(matchesAccountNumber('1000123456', '01000123456')).toBe(true);
    expect(matchesAccountNumber('**11', full)).toBe(false);
    expect(matchesAccountNumber(undefined, full)).toBe(false);
    expect(matchesAccountNumber('****9011', '')).toBe(false);
  });

  it('remembers the last digits of a full number', () => {
    expect(lastDigits('5387123456789011')).toBe('9011');
  });
});

describe('recognising the user by name', () => {
  const me = 'Selam Tesfaye Kebede';

  it('matches the same names in any order and with different capitals', () => {
    expect(isOwnName('SELAM TESFAYE KEBEDE', me)).toBe(true);
    expect(isOwnName('Kebede Selam Tesfaye', me)).toBe(true);
    expect(isOwnName(' selam   tesfaye  kebede ', me)).toBe(true);
  });

  it('matches a shorter or longer form that starts with the same given name', () => {
    expect(isOwnName('SELAM TESFAYE', me)).toBe(true);
    expect(isOwnName('Selam Tesfaye Kebede Alemu', me)).toBe(true);
  });

  it('does not match relatives who share the father\'s and grandfather\'s names', () => {
    expect(isOwnName('ABEL TESFAYE KEBEDE', me)).toBe(false); // sibling
    expect(isOwnName('TESFAYE KEBEDE', me)).toBe(false); // father
    expect(isOwnName('SELAM ALEMU', me)).toBe(false);
  });

  it('never matches a single name or when the name is not known', () => {
    expect(isOwnName('SELAM', me)).toBe(false);
    expect(isOwnName('SELAM TESFAYE', '')).toBe(false);
    expect(isOwnName('SELAM TESFAYE', 'Selam')).toBe(false);
    expect(isOwnName(undefined, me)).toBe(false);
  });
});

describe('accounts with a full number', () => {
  const salary: AccountConfig = { id: 'ACC_SAL', name: 'Salary', provider: 'DASHEN', digits: '9011', number: '5387123456789011', type: 'SPENDING', aliases: [] };
  const other: AccountConfig = { id: 'ACC_OTH', name: 'Other', provider: 'DASHEN', digits: '1111', number: '5387000000001111', type: 'SAVINGS', aliases: [] };
  const wallet: AccountConfig = { id: 'ACC_W', name: 'Wallet', provider: 'DASHEN', digits: '', type: 'SPENDING', aliases: [] };

  it('matches the bank first, then the visible digits', () => {
    expect(resolveAccount({ provider: 'DASHEN', accountHint: '5387********011' }, [salary, other])?.id).toBe('ACC_SAL');
    expect(resolveAccount({ provider: 'DASHEN', accountHint: '****1111' }, [salary, other])?.id).toBe('ACC_OTH');
    expect(resolveAccount({ provider: 'CBE', accountHint: '****9011' }, [salary])).toBeUndefined(); // same digits, different bank
    expect(resolveAccount({ provider: 'DASHEN', accountHint: '****7777' }, [salary, other])).toBeUndefined();
  });

  it('a wallet takes messages with no account number, a numbered account does not', () => {
    expect(resolveAccount({ provider: 'DASHEN' }, [salary, wallet])?.id).toBe('ACC_W');
    expect(resolveAccount({ provider: 'DASHEN' }, [salary])).toBeUndefined();
  });

  it('still works with only the last digits, for accounts added before numbers were supported', () => {
    const old: AccountConfig = { id: 'ACC_OLD', name: 'Old', provider: 'CBE', digits: '2266', type: 'SPENDING', aliases: [] };
    expect(resolveAccount({ provider: 'CBE', accountHint: '****2266' }, [old])?.id).toBe('ACC_OLD');
  });

  it('recognises a transfer to your savings account by its full number, however the bank prints it', () => {
    let n = 0;
    const tx = (counterpartyAccount: string): Transaction => ({
      id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 100_000, occurredAt: new Date(2026, 9, 1),
      sourceSmsId: 's', isInternal: false, counterpartyAccount,
    });
    const r = applyAccounts([tx('5387000000001111'), tx('5387********111'), tx('****1111'), tx('5387000000009999')], [other]);
    expect(r.map((t) => t.transferKind)).toEqual(['SAVINGS', 'SAVINGS', 'SAVINGS', undefined]);
  });
});

describe('transfers to or from your own name, even at another bank', () => {
  const settings = { ...cloneDefaults(), fullName: 'Selam Tesfaye Kebede' };
  const sent = sms('1', 'AwashBank', 'Dear Customer , You have transferred to other bank ETB  5000 To 1000123456 (SELAM TESFAYE KEBEDE) In Commercial Bank of Ethiopia with charge of 5.00 VAT: 0.75 EDRRF 0.25 ETB. Your available Balance is  ETB 100.00.');
  const received = sms('2', 'CBE', 'Dear Customer your Account ****2266 has been Credited with ETB  5000.00  Ref: FT2627AB1CD2 ON 29 SEP 2026 15:51 BY SELAM TESFAYE KEBEDE. Your Current Balance is ETB 6000.00.');
  const friend = sms('3', 'CBE', 'Dear Customer your Account ****2266 has been Credited with ETB  300.00  Ref: FT2627AB1CD3 ON 29 SEP 2026 16:51 BY ABEL TESFAYE KEBEDE. Your Current Balance is ETB 6300.00.');

  it('treats both legs as moving your own money, not spending or income', () => {
    const txs = buildTransactions([sent, received, friend], undefined, undefined, settings);
    const by = (amount: number) => txs.find((t) => t.amount === amount)!;
    expect(by(500_000).isInternal).toBe(true);
    expect(txs.filter((t) => t.amount === 500_000).every((t) => t.isInternal && t.transferKind === 'OWN')).toBe(true);
    expect(by(30_000).isInternal).toBe(false); // a sibling with the same father's and grandfather's name is someone else
  });

  it('does nothing without a name, and never overrides a decision the user made', () => {
    expect(buildTransactions([sent], undefined, undefined, cloneDefaults())[0]!.isInternal).toBe(false);
    const [locked] = applyAccounts([{ ...buildTransactions([sent])[0]!, internalLocked: true }], [], 'Selam Tesfaye Kebede');
    expect(locked!.isInternal).toBe(false);
  });
});

describe('saved identity settings', () => {
  it('keeps a cleaned name and valid account numbers, drops bad ones', () => {
    const acc = { id: 'A', name: 'Pay', provider: 'CBE', digits: '2266', type: 'SPENDING', aliases: [] };
    const s = sanitizeSettings({ fullName: '  Selam   Tesfaye ', accounts: [{ ...acc, number: '1000-1234-5678' }, { ...acc, id: 'B', number: '12' }, { ...acc, id: 'C' }] });
    expect(s.fullName).toBe('Selam Tesfaye');
    expect(s.accounts.map((a) => a.number)).toEqual(['100012345678', undefined, undefined]);
    expect(sanitizeSettings({ fullName: 42 }).fullName).toBe('');
    expect(sanitizeSettings({}).fullName).toBe('');
  });
});
