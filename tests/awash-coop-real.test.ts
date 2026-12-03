import { computeInsights, monthRange } from '@/application/analytics/insights';
import { buildTransactions } from '@/application/build-transactions';
import { accountLabel } from '@/application/format';
import { cloneDefaults } from '@/application/settings';
import { AccountConfig } from '@/domain/accounts';
import { DEFAULT_PROVIDERS } from '@/domain/providers';
import { netAmount } from '@/domain/transaction';
import { extractFees, findDate } from '@/infrastructure/parsers/shared';
import { buildRegistry } from '@/infrastructure/parsers/registry-factory';
import { AWASH_OTHER_BANK, CBE_REAL_DEBIT, EBIRR_RECEIVED, EBIRR_TRANSFER, sms } from './fixtures';

const registry = buildRegistry(cloneDefaults().providers);

describe('Awash Bank transfer to another bank', () => {
  const t = registry.parse(AWASH_OTHER_BANK)!;

  it('is filed under Awash and read as money out', () => {
    expect(t).toMatchObject({ provider: 'AWASH', direction: 'DEBIT', amount: 22_500, balanceAfter: 36_972 });
  });

  it('finds the recipient name, account number and bank', () => {
    expect(t).toMatchObject({ counterparty: 'ABEL TESFAYE KEBEDE', counterpartyAccount: '961175', counterpartyBank: 'Bank of Abyssinia' });
  });

  it('adds the charge, VAT and EDRRF levy as a fee, so the payment costs 226.63', () => {
    expect(t.fee).toBe(163);
    expect(netAmount(t)).toBe(22_663);
  });

  it('does not take the recipient account for the user\'s own', () => {
    expect(t.accountHint).toBeUndefined();
  });
});

describe('Coop EBirr wallet messages', () => {
  const debit = registry.parse(EBIRR_TRANSFER)!;
  const credit = registry.parse(EBIRR_RECEIVED)!;

  it('reads a transfer to a bank account with name, account number, fees and Transfer ID', () => {
    expect(debit).toMatchObject({
      provider: 'CBO', direction: 'DEBIT', amount: 800_000, balanceAfter: 794_470,
      counterparty: 'SELAM TESFAYE ALEMU', counterpartyAccount: '01335269171500', reference: '2781889859',
    });
    expect(debit.fee).toBe(2_304); // 19.20 + 3.84 VAT
  });

  it('reads money received with the sender, the two-digit-year date and the balance', () => {
    expect(credit).toMatchObject({
      provider: 'CBO', direction: 'CREDIT', amount: 35_500, balanceAfter: 829_970,
      counterparty: 'Kidus Alemu Bekele', counterpartyAccount: '911223344', reference: '2790365944',
    });
    expect(credit.occurredAt).toEqual(new Date(2026, 9, 1, 14, 28, 6));
  });

  it('keeps the wallet separate from the bank account, with a readable label', () => {
    expect(debit.accountHint).toBe('EBirr wallet');
    expect(credit.accountHint).toBe('EBirr wallet');
    expect(accountLabel({ provider: 'CBO', accountHint: 'EBirr wallet' }, [], DEFAULT_PROVIDERS)).toBe('Coop Bank of Oromia (EBirr wallet)');
    expect(accountLabel({ provider: 'CBO', accountHint: '****1234' }, [], DEFAULT_PROVIDERS)).toBe('Coop Bank of Oromia ••1234');
  });

  it('is read for any sender spelling that mentions Coop', () => {
    for (const sender of ['COOPAYEBIRR', 'CoopPay-Ebirr', 'EBIRR COOP']) expect(registry.parse(sms('x', sender, EBIRR_TRANSFER.body))).not.toBeNull();
  });
});

describe('Coop bank and wallet are two accounts of one bank', () => {
  const wallet: AccountConfig = { id: 'ACC_WALLET', name: 'Coop EBirr wallet', provider: 'CBO', digits: '', type: 'SPENDING', aliases: ['COOPay Deposit'] };
  const bank: AccountConfig = { id: 'ACC_BANK', name: 'Coop bank', provider: 'CBO', digits: '1234', type: 'SPENDING', aliases: [] };
  const settings = { ...cloneDefaults(), accounts: [wallet, bank] };

  it('a CBE transfer "TO COOPay Deposit" is recognised as moving money to your own wallet', () => {
    const [t] = buildTransactions([CBE_REAL_DEBIT], undefined, undefined, settings);
    expect(t).toMatchObject({ isInternal: true, transferKind: 'OWN' });
  });

  it('pairs a transfer from the Coop bank account with the same amount arriving in the wallet', () => {
    const out = sms('30', 'CBO', 'Dear Customer your Account ****1234 has been Debited with ETB355.00 Service Charge of ETB0 and VAT(15%) of ETB0 a Total amount of 355.00 Ref: FT2627AAAA11 Transfer ON 01 OCT 2026 14:27 TO COOPay Deposit. Your Current Balance is ETB 100.00.', new Date(2026, 9, 1, 14, 28));
    const txs = buildTransactions([out, EBIRR_RECEIVED], undefined, undefined, settings);
    expect(txs.map((t) => [t.provider, t.isInternal])).toEqual([['CBO', true], ['CBO', true]]);
    expect(txs.map((t) => t.accountId).sort()).toEqual(['ACC_BANK', 'ACC_WALLET']);
  });

  it('counts the fee in spending but leaves a transfer between your own accounts out of it', () => {
    const txs = buildTransactions([EBIRR_TRANSFER, AWASH_OTHER_BANK], undefined, undefined, settings);
    const i = computeInsights(txs, monthRange(new Date(2026, 9, 20)), undefined, new Date(2026, 9, 20));
    expect(i.current.expenses).toBe(800_000 + 2_304 + 22_500 + 163);
  });
});

describe('fees and dates in other wordings', () => {
  it('adds every part that is shown', () => {
    expect(extractFees('with charge of 1.35 VAT: 0.21  EDRRF 0.07 ETB')).toBe(163);
    expect(extractFees('Charges: ETB19.20 with VAT: ETB3.84')).toBe(2304);
    expect(extractFees('charge- 2.00 VAT- 0.30')).toBe(230);
    expect(extractFees('Service Charge of ETB5.00 and VAT(15%) of ETB0.75')).toBe(575);
    expect(extractFees('no fees mentioned here')).toBe(0);
  });

  it('reads two-digit years', () => {
    const fallback = new Date(2000, 0, 1);
    expect(findDate('Date: 01/10/26 14:28:06, your', fallback)).toEqual(new Date(2026, 9, 1, 14, 28, 6));
    expect(findDate('on 01/10/2026 at 09:15:00', fallback)).toEqual(new Date(2026, 9, 1, 9, 15, 0));
  });
});
