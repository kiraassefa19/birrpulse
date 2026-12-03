import { buildWithDiagnostics } from '@/application/build-transactions';
import { EMPTY_RULES } from '@/application/categorization';
import { EMPTY_PAYBACK_RULES } from '@/application/paybacks';
import { MAX_PLAUSIBLE_AMOUNT, ParserRegistry } from '@/application/parsing/sms-parser';
import { cloneDefaults } from '@/application/settings';
import { EMPTY_TRANSFER_RULES } from '@/application/transfer-rules';
import { RawSms } from '@/domain/transaction';
import { GenericSmsParser } from '@/infrastructure/parsers/generic.parser';

const EBIRR = '[-EBIRR-COOPay-]\nWith Ref No:2915541002 ETB200,Charges: ETB0 with VAT: ETB0 sent to Tewodros Bekure Tsegaye(912095508) at 10/11/26 08:39:32, Your balance is ETB203.74.\nhttps://receipt.ebirr.com/coopay/SGJ9WqGML6CQSIYStfXJeA';
const sms = (body: string, sender = 'COOPay-ebirr'): RawSms => ({ id: 'm1', sender, body, receivedAt: new Date(2026, 10, 10, 8, 39, 40) });
const read = (body: string, sender?: string) => buildWithDiagnostics([sms(body, sender)], EMPTY_RULES, EMPTY_TRANSFER_RULES, cloneDefaults(), EMPTY_PAYBACK_RULES).transactions[0];

describe('a CoopPay EBirr payment whose reference number sits right before the amount', () => {
  it('reads the 200 birr, not the 10-digit reference as 2.9 billion', () => {
    const t = read(EBIRR)!;
    expect(t).toMatchObject({ provider: 'CBO', direction: 'DEBIT', amount: 20_000, balanceAfter: 20_374, counterparty: 'Tewodros Bekure Tsegaye', reference: '2915541002', accountHint: 'EBirr wallet' });
    expect(t.fee).toBeUndefined(); // "Charges: ETB0 with VAT: ETB0"
    expect(t.occurredAt).toEqual(new Date(2026, 10, 10, 8, 39, 32)); // 10/11/26 is 10 November, the day it was received
    expect(t.bucket).toBeUndefined(); // a person's name says nothing about a bucket
  });

  it('reads the same whichever name the sender uses', () => {
    for (const sender of ['COOPay-ebirr', 'EBIRR', 'CoopPay', 'cbo']) expect(read(EBIRR, sender)!.amount).toBe(20_000);
  });

  it('still takes a charge the message adds on top', () => {
    const t = read(EBIRR.replace('Charges: ETB0 with VAT: ETB0', 'Charges: ETB2.50 with VAT: ETB0.38'))!;
    expect(t.amount).toBe(20_000);
    expect(t.fee).toBe(288);
  });
});

describe('amounts written the other way round are still read', () => {
  const g = new GenericSmsParser({ id: 'X', label: 'X', senders: ['x'], enabled: true, builtin: false });
  const amount = (body: string) => g.parse(sms(body, 'x'))?.amount;

  it('takes a number followed by the currency', () => {
    expect(amount('You have paid 1,500.00 ETB to Shoa Supermarket. Your balance is 2,000.00 ETB')).toBe(150_000);
    expect(amount('Amount:1,500.00 ETB debited from your account')).toBe(150_000);
    expect(amount('Dear customer 500 Birr was debited. Balance ETB 1,200.00')).toBe(50_000);
  });

  it('skips a reference or account number written before the currency, whatever the label', () => {
    expect(amount('Txn ID: 123456789012 ETB 300 sent to Abel')).toBe(30_000);
    expect(amount('Reference 98765 ETB 250 paid to Abel')).toBe(25_000);
    expect(amount('Receipt #4455667788 ETB400 paid to Abel')).toBe(40_000);
    expect(amount('Ref No:2915541002 ETB200 sent to Abel')).toBe(20_000);
  });
});

describe('an absurd amount is never kept', () => {
  it('leaves a payment of more than a billion birr unread, so it cannot wreck the totals', () => {
    const parser = { id: 'p', canParse: () => true, parse: (m: RawSms) => ({ provider: 'X', direction: 'DEBIT' as const, kind: 'TRANSFER' as const, amount: MAX_PLAUSIBLE_AMOUNT + 1, occurredAt: m.receivedAt, sourceSmsId: m.id }) };
    expect(new ParserRegistry([parser]).parse(sms('x'))).toBeNull();
    const fine = { ...parser, parse: (m: RawSms) => ({ provider: 'X', direction: 'DEBIT' as const, kind: 'TRANSFER' as const, amount: 5_000_000_000, occurredAt: m.receivedAt, sourceSmsId: m.id }) };
    expect(new ParserRegistry([fine]).parse(sms('x'))?.amount).toBe(5_000_000_000); // 50 million birr is a lot, but possible
  });
});
