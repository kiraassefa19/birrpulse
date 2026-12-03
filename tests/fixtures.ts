import { RawSms } from '@/domain/transaction';

// NOTE: sample formats modelled on commonly seen messages. Replace with real,
// anonymised samples from target devices before release.
export const sms = (id: string, sender: string, body: string, receivedAt = new Date(2026, 9, 1, 12, 0, 5)): RawSms => ({
  id,
  sender,
  body,
  receivedAt,
});

export const CBE_DEBIT = sms(
  '1',
  'CBE',
  'Dear Customer, your Account 1*****1234 has been Debited with ETB 1,000.00. Your Current Balance is ETB 9,234.50. Thank you for Banking with CBE',
);

export const CBE_CREDIT = sms(
  '2',
  'CBE',
  'Dear Customer, your Account 1*****1234 has been Credited with ETB 15,000.00 from ACME PLC, on 01/10/2026 at 09:15:00 with Ref No FT26274ABCD Your Current Balance is ETB 24,234.50 Thank you for Banking with CBE',
);

export const TELEBIRR_RECEIVED = sms(
  '3',
  '127',
  'Dear Kebede, You have received ETB 1,000.00 from Commercial Bank of Ethiopia on 01/10/2026 12:00:30. Your transaction number is CJ12ABC345. Your current balance is ETB 1,250.00.',
);

export const TELEBIRR_PAID = sms(
  '4',
  '127',
  'Dear Kebede, You have paid ETB 250.00 to Sheger Cafe (2519****5678) on 01/10/2026 13:00:00. Your transaction number is CJ99XYZ111. Your current balance is ETB 1,000.00.',
);

export const OTP = sms('5', 'CBE', 'Your OTP is 482913. Do not share it.');

// Real CBE layouts (names and references replaced). Note the irregular spacing, "BY <name>" on credits and "TO <name>" on debits.
export const CBE_REAL_CREDIT = sms(
  '10',
  'CBE',
  'Dear Customer your Account ****2266 has been Credited with ETB  742.00  Ref: FT2627AB1CD2 msa ON 29 SEP 2026 15:51 BY ABEBE KEBEDE. Your Current Balance is ETB 55490.54. ',
  new Date(2026, 8, 29, 15, 52),
);

export const CBE_REAL_DEBIT = sms(
  '11',
  'CBE',
  'Dear Customer your Account ****2266 has been Debited with ETB18000.00 Service Charge of ETB0 and VAT(15%) of ETB0 a Total amount of   18000.00  Ref: FT2627C1D2E3 Transfer ON 28 SEP 2026 19:24 TO COOPay Deposit. Your Current Balance is ETB 54418.54.',
  new Date(2026, 8, 28, 19, 25),
);

export const CBE_REAL_DEBIT_WITH_FEE = sms(
  '12',
  'CBE',
  'Dear Customer your Account ****2266 has been Debited with ETB1000.00 Service Charge of ETB5.00 and VAT(15%) of ETB0.75 a Total amount of   1005.75  Ref: FT2627AAAA11 Transfer ON 30 SEP 2026 09:10 TO SELAM TESFAYE. Your Current Balance is ETB 53412.79.',
  new Date(2026, 8, 30, 9, 11),
);

// Real CBE credit from a bank-internal settlement account (large, looks like salary or a bulk settlement).
export const CBE_REAL_SETTLEMENT = sms(
  '13',
  'CBE',
  'Dear Customer your Account ****2266 has been Credited with ETB  110360.80  Ref: FT2626F4G5H6 ON 26 SEP 2026 10:05 BY SUSPENSE SETTLMENT BRIDGE ACCOUNT. Your Current Balance is ETB 110418.54.',
  new Date(2026, 8, 26, 10, 6),
);

// Real Awash Bank transfer to another bank (names and numbers replaced; wording and layout kept).
export const AWASH_OTHER_BANK = sms(
  '20',
  'AwashBank',
  'Dear Customer , You have transferred to other bank ETB  225  To 961175 (ABEL TESFAYE KEBEDE) In Bank of Abyssinia with charge of 1.35 VAT: 0.21  EDRRF 0.07 ETB. Your available Balance is  ETB 369.72. Receipt Link: https://awashpay.awashbank.com:8225/-AAAAAAAAAA-BBBBBB. Contact Center  8980.\nHelp us do better – Please take our mini survey: https://shorturl.at/XXXXX',
  new Date(2026, 9, 1, 10, 0),
);

// Real Coop EBirr (wallet) messages.
export const EBIRR_TRANSFER = sms(
  '21',
  'COOPAYEBIRR',
  '[-EBIRR-COOPay-] Transfer ID: 2781889859, You have successfully transferred ETB8,000 Charges: ETB19.20 with VAT: ETB3.84 to bank account No: 01335269171500 (SELAM TESFAYE ALEMU), your balance is ETB7,944.7',
  new Date(2026, 9, 1, 9, 0),
);

export const EBIRR_RECEIVED = sms(
  '22',
  'COOPAYEBIRR',
  '[-EBIRR-COOPay-] \n Ref:2790365944 Confirmed. ETB355 Received from Kidus Alemu Bekele (911223344),Date: 01/10/26 14:28:06, your new A/C balance is ETB8,299.7\nhttps://receipt.ebirr.com/coopay/AAAAAAAAAAAAAAAAAAAAAA',
  new Date(2026, 9, 1, 14, 29),
);
