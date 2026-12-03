import { buildSampleReport, maskSensitive } from '@/application/sample-report';
import { GenericSmsParser } from '@/infrastructure/parsers/generic.parser';
import { sms } from './fixtures';

const bank = (senders: string[]) => ({ id: 'CUSTOM_B', label: 'Test Bank', senders, enabled: true, builtin: false });
const awash = new GenericSmsParser(bank(['awash']));
const dashen = new GenericSmsParser(bank(['dashen']));
const run = (p: GenericSmsParser, sender: string, body: string) => p.parse(sms('1', sender, body))!;

// Layouts reported by an open-source parser for these banks; real wording may differ, so these are unverified.
describe('layouts reported for Awash Bank', () => {
  it('credit with Txn ID and available balance', () => {
    const t = run(awash, 'AWASHBANK', 'ETB 1,500.00 has been credited to your account from ABEBE KEBEDE on: 01/10/2026 Txn ID: AB12CD34EF. Available balance ETB 6,500.00.');
    expect(t).toMatchObject({ direction: 'CREDIT', amount: 150000, balanceAfter: 650000, counterparty: 'ABEBE KEBEDE', reference: 'AB12CD34EF' });
  });

  it('bank transfer "You have sent ETB .. To (account) - NAME"', () => {
    const t = run(awash, 'AWASH BANK', 'You have sent ETB 250.00 To (1000123456) - SELAM TESFAYE by Transaction on 01/10/2026 charge- 2.00 VAT- 0.30. Available Balance 4,000.00');
    expect(t).toMatchObject({ direction: 'DEBIT', amount: 25000, counterparty: 'SELAM TESFAYE', balanceAfter: 400000 });
  });

  it('telebirr transfer layout "Transfer of 500 ETB to NAME - phone"', () => {
    const t = run(awash, 'AWASH', 'Telebirr Transfer of 500.00 ETB to KIDUS ALEMU - 0911223344 from your account. Charge 1.00 VAT: 0.15. Balance ETB 900.00');
    expect(t).toMatchObject({ direction: 'DEBIT', amount: 50000, counterparty: 'KIDUS ALEMU', balanceAfter: 90000 });
  });
});

describe('layouts reported for Dashen Bank', () => {
  it('credit with masked account, name and Ref No', () => {
    const t = run(dashen, 'DASHENBANK', 'Your account 5387********011 has been credited with ETB 2,000.00 from PERSON NAME on on 01/10/2026. Ref No:2209012000164277. Your current balance is ETB 1,846.06');
    expect(t).toMatchObject({ direction: 'CREDIT', amount: 200000, balanceAfter: 184606, counterparty: 'PERSON NAME', accountHint: '5387********011', reference: '2209012000164277' });
  });
});

describe('sample report for fixing a bank', () => {
  const provider = bank(['coop']);
  const inbox = [
    sms('1', 'COOPBANK', 'Dear Customer your a/c 1000123456789 was credited with ETB 10000.00 on 01/10/2026. Bal ETB 12,000.00', new Date(2026, 9, 1)),
    sms('2', 'COOPBANK', 'Maqaa kee: haala herrega keessanii ilaaluuf *847# tuqaa', new Date(2026, 9, 2)),
    sms('3', 'Other', 'ETB 5.00 credited', new Date(2026, 9, 3)),
  ];

  it('masks long numbers but keeps amounts readable', () => {
    expect(maskSensitive('a/c 1000123456789 ref 12345 ETB 10000.00 and 1,250.00')).toBe('a/c ############# ref ##### ETB 10000.00 and 1,250.00');
  });

  it('lists unreadable messages first and only for this bank', () => {
    const report = buildSampleReport(provider, inbox)!;
    expect(report).toContain('2 messages found');
    expect(report.indexOf('NOT READ')).toBeLessThan(report.indexOf('read OK'));
    expect(report).not.toContain('1000123456789');
    expect(report).not.toContain('Other');
  });

  it('returns null when the sender has no messages', () => {
    expect(buildSampleReport(bank(['zzz']), inbox)).toBeNull();
  });
});
