import { discoverSenders } from '@/application/discover-senders';
import { DEFAULT_PROVIDERS, presetFor, senderMatches } from '@/domain/providers';
import { GenericSmsParser } from '@/infrastructure/parsers/generic.parser';
import { extractCounterparty, findDate } from '@/infrastructure/parsers/shared';
import { sms } from './fixtures';

const bank = (senders: string[]) => ({ id: 'CUSTOM', label: 'Bank', senders, enabled: true, builtin: false });

describe('tolerant sender matching', () => {
  it('ignores case, spaces and punctuation', () => {
    for (const a of ['AwashBank', 'AWASH', 'Awash Bank', 'AWASH-BANK']) expect(senderMatches(a, ['awash'])).toBe(true);
    expect(senderMatches('Dashen', ['DashenBank'])).toBe(true);
  });

  it('keeps short codes and short names exact', () => {
    expect(senderMatches('127', ['127'])).toBe(true);
    expect(senderMatches('0911127555', ['127'])).toBe(false);
    expect(senderMatches('CBE', ['cbe'])).toBe(true);
    expect(senderMatches('ACBEX', ['cbe'])).toBe(false);
    expect(senderMatches('CBO', ['cbo'])).toBe(true);
  });

  it('recognises preset banks', () => {
    expect(presetFor('AwashBank')?.label).toBe('Awash Bank');
    expect(presetFor('Unknown')).toBeUndefined();
  });
});

describe('generic parser on varied wording', () => {
  const p = new GenericSmsParser(bank(['awash']));
  const parse = (body: string) => p.parse(sms('1', 'AwashBank', body, new Date(2026, 9, 1, 12)));

  it('reads "debited by" with ISO dates and an account number', () => {
    const t = parse('Dear Customer, your account 0132****8901 has been debited by ETB 1,200.00 on 2026-10-01 14:05. Current balance is ETB 5,000.00.')!;
    expect(t).toMatchObject({ direction: 'DEBIT', amount: 120000, balanceAfter: 500000, accountHint: '0132****8901' });
    expect(t.occurredAt).toEqual(new Date(2026, 9, 1, 14, 5, 0));
  });

  it('reads Birr after the number and "Bal:" balances', () => {
    const t = parse('Your A/C 5001****23 is Credited with 2,500.00 Birr from ABEBE on 01-Oct-2026. Bal: 9,000.00 Birr')!;
    expect(t).toMatchObject({ direction: 'CREDIT', amount: 250000, balanceAfter: 900000, counterparty: 'ABEBE', accountHint: '5001****23' });
    expect(t.occurredAt.getDate()).toBe(1);
  });

  it('reads withdrawals written with Br', () => {
    expect(parse('Br 300.00 withdrawn from your a/c ****1234 at ATM Bole')).toMatchObject({ direction: 'DEBIT', amount: 30000, accountHint: '****1234' });
  });

  it('ignores OTPs and alerts without amounts', () => {
    expect(parse('Your OTP is 482913')).toBeNull();
    expect(parse('Your account was debited. Visit a branch.')).toBeNull();
  });
});

describe('date formats', () => {
  const fb = new Date(2000, 0, 1);
  it('handles common bank formats', () => {
    expect(findDate('on 01/10/2026 at 09:15:00', fb)).toEqual(new Date(2026, 9, 1, 9, 15, 0));
    expect(findDate('2026-10-05 18:30', fb)).toEqual(new Date(2026, 9, 5, 18, 30, 0));
    expect(findDate('15-Oct-2026', fb)).toEqual(new Date(2026, 9, 15));
    expect(findDate('no date here', fb)).toBe(fb);
  });
});

describe('discovering bank senders', () => {
  const inbox = [
    sms('1', 'ZemenBank', 'Your account has been debited with ETB 100.00'),
    sms('2', 'ZemenBank', 'Your account has been credited with ETB 900.00'),
    sms('3', 'Wegagen', 'A/C credited Birr 50.00. Bal: 70.00 Birr'),
    sms('4', 'CBE', 'Your Account 1*****1 has been Debited with ETB 5.00'),
    sms('5', '0911223344', 'hi, can you send 500 birr?'),
    sms('6', 'Wegagen', 'Your OTP is 123456. Never share. Paid ETB 0'),
    sms('7', 'Promo', 'Win a prize! Credit your wallet today'),
  ];

  it('lists unconfigured senders that move money, busiest first', () => {
    const found = discoverSenders(inbox, DEFAULT_PROVIDERS);
    expect(found.map((f) => [f.sender, f.count])).toEqual([['ZemenBank', 2], ['Wegagen', 1]]);
  });

  it('skips senders already added', () => {
    expect(discoverSenders(inbox, [...DEFAULT_PROVIDERS, bank(['zemen'])]).map((f) => f.sender)).toEqual(['Wegagen']);
  });
});

describe('"by" and "to" name markers', () => {
  it('reads the sender after "by" on credits', () => {
    expect(extractCounterparty('Birr 500.00 credited to your account by ABEBE KEBEDE on 01/10/2026', 'CREDIT')).toBe('ABEBE KEBEDE');
    expect(extractCounterparty('ETB 900 deposited by SELAM TESFAYE. Bal 1,000', 'CREDIT')).toBe('SELAM TESFAYE');
  });

  it('prefers "from" over "by" when both appear', () => {
    expect(extractCounterparty('credited with ETB 100 from ACME PLC by Transaction', 'CREDIT')).toBe('ACME PLC');
  });

  it('ends a "to" name at "by" and ignores channels and amounts after "by"', () => {
    expect(extractCounterparty('transferred ETB 300 to KIDUS ALEMU by mobile banking', 'DEBIT')).toBe('KIDUS ALEMU');
    expect(extractCounterparty('Your account was debited by ETB 1,200.00 on 01/10/2026', 'DEBIT')).toBeUndefined();
    expect(extractCounterparty('sent via Transaction by ATM', 'CREDIT')).toBeUndefined();
    expect(extractCounterparty('credited by Birr 500', 'CREDIT')).toBeUndefined();
  });

  it('does not treat "by" as a payee marker on debits', () => {
    expect(extractCounterparty('ETB 50 paid by ABEBE', 'DEBIT')).toBeUndefined();
  });
});

describe('amounts written with irregular spacing (as real CBE-style messages do)', () => {
  const coop = new GenericSmsParser(bank(['acmebank']));
  const credit = 'Dear Customer your Account ****2266 has been Credited with ETB  110360.80  Ref: FT2626F4G5H6 ON 26 SEP 2026 10:05 BY SUSPENSE SETTLMENT BRIDGE ACCOUNT. Your Current Balance is ETB 110418.54.';
  const debit = 'Dear Customer your Account ****2266 has been Debited with ETB18000.00 Service Charge of ETB0 and VAT(15%) of ETB0 a Total amount of   18000.00  Ref: FT2627C1D2E3 Transfer ON 28 SEP 2026 19:24 TO COOPay Deposit. Your Current Balance is ETB 54418.54.';

  it('the generic reader handles double spaces and no space after ETB', () => {
    expect(coop.parse(sms('1', 'ACMEBANK', credit))).toMatchObject({
      direction: 'CREDIT', amount: 11_036_080, balanceAfter: 11_041_854, counterparty: 'SUSPENSE SETTLMENT BRIDGE ACCOUNT', accountHint: '****2266', reference: 'FT2626F4G5H6',
    });
    expect(coop.parse(sms('2', 'ACMEBANK', debit))).toMatchObject({ direction: 'DEBIT', amount: 1_800_000, counterparty: 'COOPay Deposit' });
  });

  it('"Find my banks" lists a sender whose messages use that spacing', () => {
    const found = discoverSenders([sms('1', 'ACMEBANK', credit), sms('2', 'ACMEBANK', debit)], DEFAULT_PROVIDERS);
    expect(found.map((f) => [f.sender, f.count])).toEqual([['ACMEBANK', 2]]);
  });

});
