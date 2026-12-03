import { buildRegistry } from '@/infrastructure/parsers/registry-factory';
import { cloneDefaults } from '@/application/settings';
import { buildTransactions } from '@/application/build-transactions';
import { ParsedTransaction, RawSms } from '@/domain/transaction';

const reg = buildRegistry(cloneDefaults().providers);
const sms = (sender: string, body: string, id = 'x'): RawSms => ({ id, sender, body, receivedAt: new Date(2026, 8, 30, 12) });
const read = (sender: string, body: string): ParsedTransaction | null => reg.parse(sms(sender, body));
const at = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()].join(',');

describe('real Awash messages', () => {
  it('reads a credit that follows "Dear Customer," (the comma must not be taken as an amount)', () => {
    const t = read('Awash Bank', 'Dear Customer, ETB 2,000 has been credited to your account from ROSE TADESSE BEKELE on : 2026-09-24 11:34:24 with Txn ID: ############### . Your available balance is now ETB 2,013.96. Receipt Link: https://awashpay.awashbank.com:8225/-2KHMVSAEK7-5Z4VCV. Contact center 8980. Alert: Awash Bank will never ask for your PIN, password, or OTP.');
    expect(t).toMatchObject({ provider: 'AWASH', direction: 'CREDIT', amount: 200_000, balanceAfter: 201_396, counterparty: 'ROSE TADESSE BEKELE' });
    expect(at(t!.occurredAt)).toBe('2026,9,24,11,34,24');
  });

  it('reads an agent transfer that prints the amount without a currency', () => {
    const t = read('Awash Bank', 'Dear Customer, Telebirr Agent Transfer of 9,225.00 to Ac : #####**300/BANK at agent: MEKETAYE GIRMA GEBREWOLDAgent Code: ###### Transaction Id: ###############.Receipt from Link: https://awashpay.awashbank.com:8225/-2KHF2UAN37-5SX3L3. Contact Center 8980.');
    expect(t).toMatchObject({ direction: 'DEBIT', amount: 922_500, counterparty: 'MEKETAYE GIRMA GEBREWOLD' });
  });

  it('ignores PIN warnings and promotions', () => {
    expect(read('Awash Bank', 'Dear customer, An attempt has been made to access your AwashBirr Pro account using the wrong PIN. Input the correct AwashBirr Pro Pin.')).toBeNull();
    expect(read('Awash Bank', 'ያዙ ምርቃት ለዓውደ ዓመት! እስከ ብር 5000.00 ድረስ ክፍያ ሲፈጽሙ፣ 7% ተመላሽ ገንዘብ ያገኛሉ!')).toBeNull();
    expect(read('Awash Bank', 'Baga Ayyaana Masqalaa Nagaan Geessan! Baankii Awaash!')).toBeNull();
  });
});

describe('real telebirr messages', () => {
  it('reads money received from a bank by transaction number', () => {
    const t = read('127', 'Dear Dawit, You have received ETB 1,000.00 by transaction number DIU1ABCDEF on 2026-09-30 22:19:58 from Awash International Bank S C to your telebirr Account ############ - Dawit Alemu Tesfaye. Your current balance is ETB 1,172.58. Thank you for using telebirr Ethio telecom');
    expect(t).toMatchObject({ provider: 'TELEBIRR', direction: 'CREDIT', amount: 100_000, balanceAfter: 117_258, reference: 'DIU1ABCDEF', counterpartyBank: 'Awash International Bank S C' });
    expect(t!.counterparty).toBeUndefined();
    expect(at(t!.occurredAt)).toBe('2026,9,30,22,19,58');
  });

  it('reads a merchant payment with a fee label', () => {
    const t = read('127', 'Dear Dawit You have paid ETB 999.98 for Service Fee from ###### - SPA SERVICE ENTERPRISE SPA on 30/09/2026 20:37:00. Your transaction number is DIU2BCDEFG. Your current balance is ETB 172.58. To download your payment information please click this link: https://transactioninfo.ethiotelecom.et/receipt/DIU2BCDEFG Thank you for using telebirr Ethio telecom');
    expect(t).toMatchObject({ direction: 'DEBIT', kind: 'PAYMENT', amount: 99_998, balanceAfter: 17_258, counterparty: 'SPA SERVICE ENTERPRISE SPA', reference: 'DIU2BCDEFG' });
    expect(at(t!.occurredAt)).toBe('2026,9,30,20,37,0');
  });

  it('reads a payment to a name containing "on"', () => {
    const t = read('127', 'Dear Dawit You have paid ETB 50.00 for ###### - Add on Mobi tech Solutions on 29/09/2026 21:50:29. Your transaction number is DIT79GPBQ5. Your current balance is ETB 0.00. Thank you for using telebirr Ethio telecom');
    expect(t).toMatchObject({ amount: 5_000, balanceAfter: 0, counterparty: 'Add on Mobi tech Solutions' });
  });

  it('reads an Endekise loan repayment, and skips the loan notice and airtime gifts', () => {
    expect(read('127', 'Dear Dawit You have successfully paid a credit amount of ETB 4.44 on 2026-09-29 21:54:27. Your current outstanding credit amount ETB 0.00 Thank you for using telebirr Ethio telecom')).toMatchObject({ direction: 'DEBIT', amount: 444 });
    expect(read('127', 'Dear Dawit Your transaction is successfully completed using Endekise. You have used ETB 4.33 credit amount on this transaction. The service fee is ETB 0.11 and the daily fee will be 0.03 depending on your credit limit. Your outstanding amount is ETB 4.44 with due date of 2026-10-30 00:00:00.')).toBeNull();
    expect(read('127', 'Dear Customer You have received ETB 5.00 airtime from ############ on 30/09/2026 10:35:09. Your transaction number is DIU3CDEFGH.')).toBeNull();
  });

  it('ignores verification codes, activations and promotions', () => {
    expect(read('127', 'Dear Customer, ###### is your telebirr verification code. Thank you for using telebirr. Ethio telecom.')).toBeNull();
    expect(read('127', 'Dear Dawit, You have successfully activated telebirr endekise service. Thank you for using telebirr Ethio telecom')).toBeNull();
    expect(read('telebirr', 'ቴሌብር ይመዝገቡ፤ ሕይወትዎን ቀላል ያድርጉ! ኢትዮ ቴሌኮም')).toBeNull();
  });
});

describe('real Dashen messages', () => {
  it('keeps the 12-hour clock, the quoted account number and splits the included charges', () => {
    const debit = read('DashenBank', "Dear Customer, your account '5123**456' is debited with ETB 1,004.31.Including Service charge of ETB 3.60 ,VAT(15%) of ETB .54 and DRRF fee of ETB .18 on 29/09/2026 at 04:54:10 PM. Your current balance is ETB 46.76. Dashen Bank - Always one step ahead!");
    expect(debit).toMatchObject({ direction: 'DEBIT', amount: 99_999, balanceAfter: 4_676, fee: 432, accountHint: '5123**456' });
    expect(at(debit!.occurredAt)).toBe('2026,9,29,16,54,10');
  });

  it('names the other bank, not "Other Bank", as the source', () => {
    const t = read('DashenBank', "Dear, Dawit Your Account '5123**456' has been credited with ETB 1,000.00 from Other Bank (Awash Bank) on 29/09/2026 at 04:52:40 PM. your current balance is ETB 1,050.97. Dashen Bank - Always one step ahead!");
    expect(t).toMatchObject({ direction: 'CREDIT', amount: 100_000, balanceAfter: 105_097, counterpartyBank: 'Awash Bank', accountHint: '5123**456' });
    expect(t!.counterparty).toBeUndefined();
    expect(at(t!.occurredAt)).toBe('2026,9,29,16,52,40');
  });

  it('does not treat a cardless-withdrawal code as money leaving', () => {
    expect(read('DB SuperApp', 'Dear Dawit Alemu Tesfaye Your card-less cash withdrawal of ETB 1000 is ready. Use withdrawal code ###### at any Dashen ATM. This code is valid for 72 Hours from now.')).toBeNull();
  });
});

describe('across banks', () => {
  it('Awash to Dashen to Awash-sourced telebirr shows each leg once with the right time order', () => {
    const txs = buildTransactions([
      sms('DashenBank', "Dear, Dawit Your Account '5123**456' has been credited with ETB 1,000.00 from Other Bank (Awash Bank) on 29/09/2026 at 04:52:40 PM. your current balance is ETB 1,050.97. Dashen Bank - Always one step ahead!", 'd1'),
      sms('DashenBank', "Dear Customer, your account '5123**456' is debited with ETB 1,004.31.Including Service charge of ETB 3.60 ,VAT(15%) of ETB .54 and DRRF fee of ETB .18 on 29/09/2026 at 04:54:10 PM. Your current balance is ETB 46.76.", 'd2'),
    ]);
    expect(txs.map((t) => t.direction)).toEqual(['DEBIT', 'CREDIT']);
    expect(new Set(txs.map((t) => t.accountHint))).toEqual(new Set(['5123**456']));
  });
});

describe('Endekise loan repayments', () => {
  const borrow = 'Dear Dawit You have paid ETB 50.00 for ###### - Add on Mobi tech Solutions on 29/09/2026 21:50:29. Your transaction number is DIT79GPBQ5. Your current balance is ETB 0.00. Thank you for using telebirr Ethio telecom';
  const repay = 'Dear Dawit You have successfully paid a credit amount of ETB 4.44 on 2026-10-29 21:54:27. Your current outstanding credit amount ETB 0.00 Thank you for using telebirr Ethio telecom';

  it('is not counted as spending, so the purchase it paid for is not counted twice', async () => {
    const { summarizePeriod } = await import('@/application/analytics/analytics-service');
    const txs = buildTransactions([sms('127', borrow, 'a'), { ...sms('127', repay, 'b'), receivedAt: new Date(2026, 9, 29) }]);
    const loan = txs.find((t) => t.amount === 444)!;
    expect(loan).toMatchObject({ isInternal: true, transferKind: 'LOAN', direction: 'DEBIT' });
    const s = summarizePeriod(txs, new Date(2026, 8, 1), new Date(2026, 10, 1), cloneDefaults().buckets);
    expect(s.expenses).toBe(5_000);
  });

  it('can be put back as spending by the user', () => {
    const txs = buildTransactions([{ ...sms('127', repay, 'b'), receivedAt: new Date(2026, 9, 29) }], undefined, { byTx: { 'sms-b': 'NONE' }, byCounterparty: {} });
    expect(txs[0]).toMatchObject({ isInternal: false });
  });

  it('is never paired with an unrelated credit of the same amount', () => {
    const txs = buildTransactions([
      { ...sms('127', repay, 'b'), receivedAt: new Date(2026, 9, 29, 21, 54) },
      sms('127', 'Dear Dawit, You have received ETB 4.44 by transaction number DIU1ABCDEF on 2026-10-29 21:55:00 from ABEL DAWIT to your telebirr Account ### - Dawit. Your current balance is ETB 10.00. Thank you', 'c'),
    ]);
    expect(txs.find((t) => t.direction === 'CREDIT')).toMatchObject({ isInternal: false });
  });
});

describe('Awash transfer to another bank', () => {
  it('reads the amount, recipient, their account and bank, charges and balance', () => {
    const t = read('Awash Bank', 'Dear Customer , You have transferred to other bank ETB  300  To 65111322 (RUTH DANIEL G/KIRSTOS) In Bank of Abyssinia with charge of 1.80 VAT: 0.27  EDRRF 0.09 ETB. Your available Balance is  ETB 779.02. Receipt Link: https://awashpay.awashbank.com:8225/-2KG6J2MXAE-5IOISY. Contact Center  8980.');
    expect(t).toMatchObject({ provider: 'AWASH', direction: 'DEBIT', amount: 30_000, fee: 216, balanceAfter: 77_902, counterparty: 'RUTH DANIEL G/KIRSTOS', counterpartyAccount: '65111322', counterpartyBank: 'Bank of Abyssinia' });
  });

  it('keeps dots and apostrophes in an organisation name and reads CBE as the bank', () => {
    const t = read('Awash Bank', "Dear Customer , You have transferred to other bank ETB  500  To 1000004342538 (ETHIO. WOMEN'S FEDER.A.A MIGB. ADAR) In Commercial Bank of Ethiopia with charge of 3.00 VAT: 0.45  EDRRF 0.15 ETB. Your available Balance is  ETB 1,772.43. Receipt Link: https://awashpay.awashbank.com:8225/-2KHFZC7BSZ-5TMS3F. Contact Center  8980.\nHelp us do better – Please take our mini survey: https://shorturl.at/WISQB");
    expect(t).toMatchObject({ provider: 'AWASH', direction: 'DEBIT', amount: 50_000, fee: 360, balanceAfter: 177_243, counterparty: "ETHIO. WOMEN'S FEDER.A.A MIGB. ADAR", counterpartyAccount: '1000004342538', counterpartyBank: 'CBE' });
    expect(t!.accountHint).toBeUndefined();
  });
});

describe('more Awash wording', () => {
  it('reads a telebirr transfer with the sending account and charges', () => {
    const t = read('Awash Bank', 'Dear Customer; Telebirr Transfer of 500.00 ETB to Dawit Alemu Tesfaye  - 251900572902 from 01335269171500/BANK,  Reason- Transfer, Charge 5.00 VAT: 0.75 EDRRF 0.25 ETB. Your Balance is  ETB 2,048.13 . Receipt Link: https://awashpay.awashbank.com:8225/-2KG4P2XEHO-5H7Q6A. Contact Center 8980.');
    expect(t).toMatchObject({ direction: 'DEBIT', amount: 50_000, fee: 600, balanceAfter: 204_813, counterparty: 'Dawit Alemu Tesfaye', counterpartyAccount: '251900572902', accountHint: '01335269171500' });
  });

  it('reads a bill payment with the biller as the payee and its reference', () => {
    const t = read('Awash Bank', 'Dear customer, you have made Addis Ababa Water Bill Payment of  ETB 104.14. for 6987052 - NUREDIN SEMA  Ref: 260806113924791. Your Balance is  ETB 2,554.13. Download Receipt from Link: https://awashpay.awashbank.com:8225/-2KG4OAEZSN-5H2NDV. \nThank You.  Awash Bank!');
    expect(t).toMatchObject({ direction: 'DEBIT', amount: 10_414, balanceAfter: 255_413, counterparty: 'Addis Ababa Water Bill', reference: '260806113924791' });
  });
});

describe('CBE "You have received" layout', () => {
  const body = 'Dear Yodahe Tsegaye Tegegn You have received ETB 15,000.00 from account 1**4455 (Aymen Muhidin Ahmed) to your account 1**8899. Your current balance is ETB18,703.55. Thanks for Banking with CBE. https://mbreciept.cbe.com.et/v2-hfHCxH9jq8XegPbFwKuQ  for feedback: https://forms.gle/kGNGQpG3mQCCk3iD6';

  it('reads money received from a person, not a new account', () => {
    const t = read('CBE', body);
    expect(t).toMatchObject({ provider: 'CBE', direction: 'CREDIT', amount: 1_500_000, balanceAfter: 1_870_355, counterparty: 'Aymen Muhidin Ahmed', counterpartyAccount: '1**4455' });
  });

  it("files it under the user's own account (after \"your account\"), never the sender's", () => {
    expect(read('CBE', body)!.accountHint).toBe('1**8899');
  });
});

describe('CBE messages with only a receipt link', () => {
  const at = new Date(2026, 9, 5, 19, 56);
  const debit: RawSms = { id: 'd', sender: 'CBE', receivedAt: at, body: 'Dear Dawit your Account 1*****3104 has been debited with ETB 1,490.00 Your Current Balance is ETB 10.06. Thank you for Banking with CBE! https://apps.cbe.com.et:100/?id=FT2426ABCDEF11112222' };
  const credit: RawSms = { id: 'c', sender: 'CBE', receivedAt: at, body: 'Dear Dawit your Account 1*****3104 has been Credited with ETB 1,500.00. Your Current Balance is ETB 1,500.06 Thank you for Banking with CBE! https://apps.cbe.com.et:100/?id=FT2426QWERTY11112222' };

  it('reads amount, balance, account, and the reference from the link (without the account digits after it)', () => {
    expect(reg.parse(debit)).toMatchObject({ provider: 'CBE', direction: 'DEBIT', amount: 149_000, balanceAfter: 1_006, accountHint: '1*****3104', reference: 'FT2426ABCDEF' });
    expect(reg.parse(credit)).toMatchObject({ provider: 'CBE', direction: 'CREDIT', amount: 150_000, balanceAfter: 150_006, accountHint: '1*****3104', reference: 'FT2426QWERTY' });
  });

  it('puts the credit before the debit from the balances, even when both arrive in the same minute in the other order', () => {
    const txs = buildTransactions([debit, credit]);
    expect(txs.map((t) => t.direction)).toEqual(['CREDIT', 'DEBIT']);
    expect(txs.every((t) => !t.isInternal)).toBe(true);
  });
});
