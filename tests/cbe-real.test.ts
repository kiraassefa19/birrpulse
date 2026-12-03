import { buildTransactions } from '@/application/build-transactions';
import { netAmount } from '@/domain/transaction';
import { CbeSmsParser } from '@/infrastructure/parsers/cbe.parser';
import { CBE_REAL_CREDIT, CBE_REAL_DEBIT, CBE_REAL_DEBIT_WITH_FEE, CBE_REAL_SETTLEMENT } from './fixtures';

const parser = new CbeSmsParser();

describe('CBE messages as the bank really writes them', () => {
  it('reads a credit with double spaces, "Ref:", a day-month-name date and "BY <name>"', () => {
    const t = parser.parse(CBE_REAL_CREDIT)!;
    expect(t).toMatchObject({
      direction: 'CREDIT', amount: 74_200, balanceAfter: 5_549_054, counterparty: 'ABEBE KEBEDE',
      reference: 'FT2627AB1CD2', accountHint: '****2266',
    });
    expect(t.occurredAt).toEqual(new Date(2026, 8, 29, 15, 51, 0));
  });

  it('reads a debit with no space after ETB, a zero service charge and "TO <name>"', () => {
    const t = parser.parse(CBE_REAL_DEBIT)!;
    expect(t).toMatchObject({
      direction: 'DEBIT', amount: 1_800_000, balanceAfter: 5_441_854, counterparty: 'COOPay Deposit',
      reference: 'FT2627C1D2E3', accountHint: '****2266',
    });
    expect(t.fee).toBeUndefined();
    expect(t.occurredAt).toEqual(new Date(2026, 8, 28, 19, 24, 0));
  });

  it('adds service charge and VAT as a fee that counts toward what the payment cost', () => {
    const t = parser.parse(CBE_REAL_DEBIT_WITH_FEE)!;
    expect(t.amount).toBe(100_000);
    expect(t.fee).toBe(575);
    expect(netAmount({ ...t, direction: 'DEBIT' })).toBe(100_575);
  });

  it('reads a large credit from a bank settlement account, keeping the long sender name', () => {
    const t = parser.parse(CBE_REAL_SETTLEMENT)!;
    expect(t).toMatchObject({
      direction: 'CREDIT', amount: 11_036_080, balanceAfter: 11_041_854,
      counterparty: 'SUSPENSE SETTLMENT BRIDGE ACCOUNT', reference: 'FT2626F4G5H6', accountHint: '****2266',
    });
    expect(t.occurredAt).toEqual(new Date(2026, 8, 26, 10, 5, 0));
  });

  it('still reads the older layout used in earlier fixtures', () => {
    const old = parser.parse({ id: 'x', sender: 'CBE', receivedAt: new Date(2026, 9, 1), body: 'Dear Customer, your Account 1*****1234 has been Credited with ETB 15,000.00 from ACME PLC, on 01/10/2026 at 09:15:00 with Ref No FT26274ABCD Your Current Balance is ETB 24,234.50 Thank you for Banking with CBE' })!;
    expect(old).toMatchObject({ amount: 1_500_000, counterparty: 'ACME PLC', reference: 'FT26274ABCD' });
  });

  it('counts the fee in spending and keeps dates in the right month', () => {
    const txs = buildTransactions([CBE_REAL_CREDIT, CBE_REAL_DEBIT, CBE_REAL_DEBIT_WITH_FEE]);
    expect(txs).toHaveLength(3);
    expect(txs.find((t) => t.fee)?.occurredAt.getMonth()).toBe(8);
  });
});
