import { RawSms } from '@/domain/transaction';

const day = (offset: number, h: number, m: number) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  d.setHours(h, m, 0, 0);
  return d;
};
const fmt = (d: Date) =>
  `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const time = (d: Date) => d.toTimeString().slice(0, 8);

let n = 0;
const tele = (offset: number, h: number, m: number, body: (d: string, t: string) => string): RawSms => {
  const d = day(offset, h, m);
  return { id: `demo-${++n}`, sender: '127', body: body(fmt(d), time(d)), receivedAt: d };
};
const cbe = (offset: number, h: number, m: number, body: (d: string, t: string) => string): RawSms => {
  const d = day(offset, h, m);
  return { id: `demo-${++n}`, sender: 'CBE', body: body(fmt(d), time(d)), receivedAt: d };
};

/** Realistic sample messages so the UI can be explored without SMS access. */
export function demoSms(): RawSms[] {
  n = 0;
  return [
    cbe(9, 9, 15, (d, t) => `Dear Customer, your Account 1*****1234 has been Credited with ETB 28,000.00 from ACME PLC, on ${d} at ${t} with Ref No FT26270ABCD Your Current Balance is ETB 31,200.00 Thank you for Banking with CBE`),
    cbe(8, 10, 2, () => 'Dear Customer, your Account 1*****1234 has been Debited with ETB 9,500.00 to Landlord Rent. Your Current Balance is ETB 21,700.00. Thank you for Banking with CBE'),
    cbe(7, 11, 30, () => 'Dear Customer, your Account 1*****1234 has been Debited with ETB 3,000.00. Your Current Balance is ETB 18,700.00. Thank you for Banking with CBE'),
    tele(7, 11, 31, (d, t) => `Dear Kebede, You have received ETB 3,000.00 from Commercial Bank of Ethiopia on ${d} ${t}. Your transaction number is CJ11AAA111. Your current balance is ETB 3,400.00.`),
    tele(6, 8, 40, (d, t) => `Dear Kebede, You have paid ETB 420.00 to Tomoca Coffee (2519****1111) on ${d} ${t}. Your transaction number is CJ22BBB222. Your current balance is ETB 2,980.00.`),
    tele(5, 13, 5, (d, t) => `Dear Kebede, You have paid ETB 1,150.00 to Shoa Supermarket (2519****2222) on ${d} ${t}. Your transaction number is CJ33CCC333. Your current balance is ETB 1,830.00.`),
    tele(4, 19, 20, (d, t) => `Dear Kebede, You have bought ETB 100.00 of airtime for 0911****00 on ${d} ${t}. Your transaction number is CJ44DDD444. Your current balance is ETB 1,730.00.`),
    cbe(3, 12, 10, () => 'Dear Customer, your Account 1*****1234 has been Debited with ETB 2,500.00. Your Current Balance is ETB 16,200.00. Thank you for Banking with CBE'),
    tele(3, 12, 11, (d, t) => `Dear Kebede, You have received ETB 2,500.00 from Commercial Bank of Ethiopia on ${d} ${t}. Your transaction number is CJ55EEE555. Your current balance is ETB 4,230.00.`),
    tele(2, 20, 15, (d, t) => `Dear Kebede, You have paid ETB 780.00 to Bole Pizza Restaurant (2519****3333) on ${d} ${t}. Your transaction number is CJ66FFF666. Your current balance is ETB 3,450.00.`),
    tele(1, 9, 5, (d, t) => `Dear Kebede, You have transferred ETB 600.00 to Abebe Tadesse (2519****4444) on ${d} ${t}. Your transaction number is CJ77GGG777. Your current balance is ETB 2,850.00.`),
    cbe(0, 8, 30, () => 'Dear Customer, your Account 1*****1234 has been Debited with ETB 4,000.00 to Equb Savings. Your Current Balance is ETB 12,200.00. Thank you for Banking with CBE'),
  ];
}
