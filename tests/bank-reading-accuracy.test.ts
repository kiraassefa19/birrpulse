import { bankHealth } from '@/application/bank-health';
import { buildWithDiagnostics } from '@/application/build-transactions';
import { cloneDefaults } from '@/application/settings';
import { isNotice, isNonPayment, mostlyEthiopic } from '@/application/notices';
import { looksLikeTransaction } from '@/application/discover-senders';
import { RawSms } from '@/domain/transaction';

const m = (id: string, sender: string, body: string): RawSms => ({ id, sender, body, receivedAt: new Date(2026, 8, 30, 12) });

const REAL = m('credit', 'Awash Bank', 'Dear Customer, ETB 2,000 has been credited to your account from ROSE TADESSE on : 2026-09-24 11:34:24 with Txn ID: 1 . Your available balance is now ETB 2,013.96. Alert: Awash Bank will never ask for your PIN, password, or OTP.');
const AMHARIC_PROMO = m('promo', 'Dashen Bank', "ውድ ደንበኛችን፣ እ.ኢ.አ ከነሐሴ 01 ቀን 2026 ዓ.ም ጀምሮ ብር 1,000.00 (አንድ ሺህ) እና ከዚያ በታች ኖሯቸው ብር 100.00 (አንድ መቶ) ወለድ የማይታሰብባቸው ብር 5.00 መሆኑን። ዳሸን ባንክ");
const WITHDRAW = m('code', 'DB SuperApp', 'Dear Dawit Your card-less cash withdrawal of ETB 1000 is ready. Use withdrawal code 123456 at any Dashen ATM.');
const TELEBIRR_NOTICES = [
  m('t1', '127', 'Dear Customer, 123456 is your telebirr verification code. Thank you for using telebirr. Ethio telecom.'),
  m('t2', '127', 'Dear Dawit, You have successfully activated telebirr endekise service. Thank you for using telebirr Ethio telecom'),
  m('t3', '127', 'Dear Customer You have received ETB 5.00 airtime from 0911 on 30/09/2026 10:35:09. Your transaction number is DIU3CDEFGH.'),
  m('t4', '127', 'Dear Dawit Your transaction is successfully completed using Endekise. You have used ETB 4.33 credit amount on this transaction. The service fee is ETB 0.11.'),
];
const COOP_CODE = m('c1', 'COOPayEBIRR', '<#> [--EBIRR-COOPay--] Access code is 12345 , please do not share anyone UxAOiufZKTe');
const WRONG_PIN = m('pin', 'Awash Bank', 'Dear customer, An attempt has been made to access your AwashBirr Pro account using the wrong PIN. Input the correct AwashBirr Pro Pin.');

describe('telling payments from notices', () => {
  it('knows codes, warnings, loan notices and promotions are not payments', () => {
    for (const x of [WITHDRAW, COOP_CODE, WRONG_PIN, ...TELEBIRR_NOTICES]) expect([x.id, isNonPayment(x.body)]).toEqual([x.id, true]);
    expect(mostlyEthiopic(AMHARIC_PROMO.body)).toBe(true);
    expect(isNotice(AMHARIC_PROMO.body)).toBe(true);
  });

  it('never mistakes a real alert for a notice just because it warns about PINs and OTPs', () => {
    expect(isNotice(REAL.body)).toBe(false);
    expect(looksLikeTransaction(REAL.body)).toBe(true);
  });
});

describe('bank reading accuracy', () => {
  const messages = [REAL, AMHARIC_PROMO, WITHDRAW, COOP_CODE, WRONG_PIN, ...TELEBIRR_NOTICES,
    m('dpay', 'DashenBank', "Dear Customer, your account '5123**456' is debited with ETB 1,004.31.Including Service charge of ETB 3.60 ,VAT(15%) of ETB .54 and DRRF fee of ETB .18 on 29/09/2026 at 04:54:10 PM. Your current balance is ETB 46.76."),
    m('unknown', 'Awash Bank', 'Dear Customer, Your gizmo of ETB 9.00 was settled. Balance ETB 100.00. Thanks'),
  ];
  const { diagnostics, transactions } = buildWithDiagnostics(messages);
  const health = (id: string) => diagnostics.banks.find((b) => b.providerId === id);

  it('does not count codes, warnings and promotions against a bank', () => {
    expect(health('DASHEN')).toMatchObject({ moneyMessages: 1, understood: 1, rate: 1, notices: 2 });
    expect(health('TELEBIRR')).toMatchObject({ moneyMessages: 0, notices: 4 });
    expect(health('CBO')).toMatchObject({ notices: 1 });
  });

  it('still reports a genuine payment message it could not read', () => {
    // The Awash credit is read; the "gizmo" wording is a payment alert the app does not understand.
    expect(health('AWASH')).toMatchObject({ understood: 1, moneyMessages: 2, notices: 1 });
    expect(health('AWASH')!.rate).toBe(0.5);
    expect(transactions.map((t) => t.sourceSmsId).sort()).toEqual(['credit', 'dpay']);
  });

  it('counts duplicate messages merged into one transaction as read', () => {
    const twin = { ...REAL, id: 'credit2' };
    const d = buildWithDiagnostics([REAL, twin]);
    expect(d.transactions).toHaveLength(1);
    expect(d.diagnostics.banks.find((b) => b.providerId === 'AWASH')).toMatchObject({ understood: 2, moneyMessages: 2, rate: 1 });
  });

  it('uses the supplied read ids, not a guess from the transaction count', () => {
    expect(bankHealth([REAL], new Set(), [], cloneDefaults().providers).find((b) => b.providerId === 'AWASH')).toMatchObject({ understood: 0, moneyMessages: 1, rate: 0 });
  });
});
