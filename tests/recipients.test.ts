import { applyAccounts } from '@/application/accounts';
import { buildTransactions } from '@/application/build-transactions';
import { cloneDefaults } from '@/application/settings';
import { AccountConfig } from '@/domain/accounts';
import { extractRecipient } from '@/infrastructure/parsers/shared';
import { GenericSmsParser } from '@/infrastructure/parsers/generic.parser';
import { sms } from './fixtures';

const debit = (body: string) => extractRecipient(body, 'DEBIT');

describe('"to <account number> (<name>)" in every layout', () => {
  it('brackets around the account, name after a dash', () => {
    expect(debit('You have sent ETB 250.00 To (1000123456) - SELAM TESFAYE by Transaction on 01/10/2026')).toEqual({ account: '1000123456', name: 'SELAM TESFAYE', bank: undefined });
  });

  it('"to account 1000123456 (NAME)" with the bank named after it', () => {
    expect(debit('You have transferred ETB 1,000.00 to account 1000123456 (ABEBE KEBEDE) at Awash Bank on 01/10/2026.')).toEqual({
      account: '1000123456', name: 'ABEBE KEBEDE', bank: 'Awash Bank',
    });
  });

  it('"to A/C <number> (NAME) - Dashen Bank" and masked numbers', () => {
    expect(debit('debited with ETB 500.00 to A/C 5387****3456 (SELAM TESFAYE) - Dashen Bank.')).toEqual({ account: '5387****3456', name: 'SELAM TESFAYE', bank: 'Dashen Bank' });
  });

  it('bank before the number: "to Awash Bank 01320123456 (NAME)"', () => {
    expect(debit('You sent ETB 100 to Awash Bank 01320123456 (ABEBE KEBEDE) Ref AB12CD34EF')).toEqual({ account: '01320123456', name: 'ABEBE KEBEDE', bank: 'Awash Bank' });
  });

  it('"to <number> <NAME>" with no brackets or dash', () => {
    expect(debit('ETB 250.00 sent to 1000123456 ABEBE KEBEDE on 02/10/2026')).toMatchObject({ account: '1000123456', name: 'ABEBE KEBEDE' });
  });

  it('name first: "to NAME (number)", "to NAME account number", "to NAME - number"', () => {
    expect(debit('Transfer to ABEBE KEBEDE (1000123456) successful.')).toMatchObject({ name: 'ABEBE KEBEDE', account: '1000123456' });
    expect(debit('sent ETB 90 to SELAM TESFAYE account no 1000999888 on 01/10/2026')).toMatchObject({ name: 'SELAM TESFAYE', account: '1000999888' });
    expect(debit('sent ETB 90 to SELAM TESFAYE - 1000999888')).toMatchObject({ name: 'SELAM TESFAYE', account: '1000999888' });
  });

  it('an account with no name', () => {
    expect(debit('debited ETB 75.00 to account number 1000123456 on 01/10/2026')).toEqual({ account: '1000123456', name: undefined, bank: undefined });
  });

  it('credits read "from <number> (<name>)" too', () => {
    expect(extractRecipient('credited with ETB 900.00 from account 1000123456 (KIDUS ALEMU) on 01/10/2026', 'CREDIT')).toMatchObject({ account: '1000123456', name: 'KIDUS ALEMU' });
  });

  it('does not take your own account or a sign-off line for the recipient', () => {
    expect(debit('ETB 100.00 was debited to your account 1000123456 on 01/10/2026')).toEqual({ name: undefined });
    expect(debit('debited ETB 20 to Sheger Cafe on 01/10/2026. Thank you for banking with CBE')).toEqual({ name: 'Sheger Cafe' });
  });

  it('does not treat a bank name as a person', () => {
    const r = debit('sent ETB 10 to account 1000123456 (Awash Bank)');
    expect(r.account).toBe('1000123456');
    expect(r.name).toBeUndefined();
  });
});

describe('through the parsers', () => {
  const generic = new GenericSmsParser({ id: 'CUSTOM_X', label: 'X', senders: ['xbank'], enabled: true, builtin: false });

  it('the generic parser keeps name, account and bank', () => {
    const t = generic.parse(sms('1', 'XBank', 'You have transferred ETB 1,000.00 to account 1000123456 (ABEBE KEBEDE) at Awash Bank on 01/10/2026 Ref FT12345678'))!;
    expect(t).toMatchObject({ direction: 'DEBIT', amount: 100_000, counterparty: 'ABEBE KEBEDE', counterpartyAccount: '1000123456', counterpartyBank: 'Awash Bank' });
  });

  it('CBE messages naming another bank are read the same way', () => {
    const registry = cloneDefaults();
    const [t] = buildTransactions(
      [sms('2', 'CBE', 'Dear Customer your Account ****2266 has been Debited with ETB2000.00 Service Charge of ETB5.00 and VAT(15%) of ETB0.75 a Total amount of 2005.75 Ref: FT2627ZZZZ99 Transfer ON 02 OCT 2026 10:00 TO 1000123456 (SELAM TESFAYE) Awash Bank. Your Current Balance is ETB 9000.00.')],
      undefined, undefined, registry,
    );
    expect(t).toMatchObject({ counterparty: 'SELAM TESFAYE', counterpartyAccount: '1000123456', counterpartyBank: 'Awash Bank', fee: 575 });
  });

  it('a named own account is recognised by the destination number, in another bank', () => {
    const savings: AccountConfig = { id: 'ACC_AWASH', name: 'Awash savings', provider: 'CUSTOM_AWASH', digits: '3456', type: 'SAVINGS', aliases: [] };
    const t = generic.parse(sms('3', 'XBank', 'You sent ETB 5,000.00 to account 1000123456 (MY NAME) at Awash Bank'))!;
    const [r] = applyAccounts([{ ...t, id: 'x', isInternal: false }], [savings]);
    expect(r).toMatchObject({ isInternal: true, transferKind: 'SAVINGS' });
  });
});
