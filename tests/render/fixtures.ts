import { summarizeAccounts } from '@/application/accounts';
import { buildWithDiagnostics } from '@/application/build-transactions';
import { EMPTY_RULES } from '@/application/categorization';
import { debtKey, setDebtNote } from '@/application/debt-notes';
import { EMPTY_PAYBACK_RULES } from '@/application/paybacks';
import { AppSettings, cloneDefaults, sanitizeSettings } from '@/application/settings';
import { EMPTY_TRANSFER_RULES } from '@/application/transfer-rules';
import { formatDay } from '@/application/equb';
import { demoSms } from '@/presentation/demo-data';
import { Transaction } from '@/domain/transaction';

/** A moment `back` days ago at `hour`, so the data always falls in the current month and the weeks around it. */
export const day = (back: number, hour = 12): Date => {
  const d = new Date();
  d.setDate(d.getDate() - back);
  d.setHours(hour, 0, 0, 0);
  return d;
};

let n = 0;
export const tx = (o: Partial<Transaction>): Transaction => ({ id: `fx${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 10_000, occurredAt: day(1), sourceSmsId: `fx${n}`, isInternal: false, accountHint: '****1234', ...o });

const monthStart = (back = 0) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() - back, 1, 9);
};

/** Settings with something in every feature, so every section of every screen has something to draw. */
export function sampleSettings(over: Partial<AppSettings> = {}): AppSettings {
  const base = cloneDefaults();
  return sanitizeSettings({
    ...base,
    fullName: 'Kebede Alemu',
    salarySenders: ['acme plc'],
    bills: [
      { id: 'rent', name: 'Rent', amount: 900_000, dayFrom: 1, dayTo: 5, payee: 'LANDLORD', bucket: 'HOUSING' },
      { id: 'water', name: 'Water', amount: 80_000, dayFrom: 20, dayTo: 22, payee: 'AAWSA', approx: true },
    ],
    equbs: [{ id: 'eq1', name: 'Office equb', amount: 500_000, frequency: 'MONTHLY', members: 12, start: formatDay(monthStart(3)), payee: 'Selam Equb', myRound: 6 }, { id: 'eq2', name: 'Market equb', amount: 10_000, frequency: 'DAILY', members: 100, start: formatDay(day(20)), cash: true }],
    goals: [
      { id: 'fees', name: 'School fees', kind: 'YEARLY', target: 1_200_000, due: formatDay(day(-240)), saved: 200_000, since: formatDay(day(30)) },
      { id: 'phone', name: 'New phone', kind: 'GOAL', target: 3_600_000, due: formatDay(day(-90)), saved: 600_000, since: formatDay(day(30)) },
    ],
    goalDeposits: [{ id: 'd1', goalId: 'fees', at: formatDay(day(5)), amount: 100_000 }],
    monthlyPayees: ['payee:landlord', 'payee:tutor sara'],
    debtNotes: setDebtNote({}, debtKey('OWE', 'Kebede Lender'), { due: day(-1), note: 'after payday' }),
    savedViews: [{ id: 'v1', name: 'Big spending', filter: 'SPENT', range: 'THIS_MONTH', query: '', min: 200_000 }],
    amountRules: [{ id: 'r1', min: 500_000, bucket: 'FAMILY' }],
    largePayment: 500_000,
    quietHours: { from: 22, to: 7 },
    digest: 'DAILY',
    ...over,
  });
}

/** Payments covering what the app has to draw: income, fixed costs, an equb, loans, a split, notes, tags, a receipt, an unsorted one. */
export function sampleTransactions(): Transaction[] {
  const salary = (back: number) => tx({ direction: 'CREDIT', amount: 3_000_000, isSalary: true, counterparty: 'ACME PLC', occurredAt: monthStart(back), balanceAfter: 4_000_000 });
  return [
    salary(0), salary(1), salary(2),
    tx({ amount: 900_000, counterparty: 'LANDLORD', bucket: 'HOUSING', occurredAt: monthStart(1), balanceAfter: 3_000_000 }),
    tx({ amount: 900_000, counterparty: 'LANDLORD', bucket: 'HOUSING', occurredAt: monthStart(2), balanceAfter: 2_900_000 }),
    tx({ amount: 300_000, counterparty: 'Tutor Sara', occurredAt: monthStart(1) }),
    tx({ amount: 25_000, counterparty: 'Tomoca Coffee', bucket: 'FOOD', occurredAt: day(0, 8), note: 'with Abel', tags: ['work'], balanceAfter: 2_500_000 }),
    tx({ amount: 15_000, counterparty: 'Tomoca Coffee', bucket: 'FOOD', occurredAt: day(2), tags: ['work', 'coffee'] }),
    tx({ amount: 1_000_000, fee: 5_000, counterparty: 'Shoa Supermarket', bucket: 'GROCERIES', occurredAt: day(1), splits: [{ bucket: 'GROCERIES', amount: 600_000 }, { bucket: 'SHOPPING', amount: 405_000 }], photo: 'missing-receipt.jpg' }),
    tx({ amount: 500_000, counterparty: 'SELAM EQUB', bucket: 'SAVINGS', equb: 'eq1', occurredAt: monthStart(1) }),
    tx({ amount: 500_000, counterparty: 'SELAM EQUB', bucket: 'SAVINGS', equb: 'eq1', occurredAt: monthStart(2) }),
    tx({ direction: 'CREDIT', amount: 6_000_000, counterparty: 'Selam Equb', equbPayout: true, equb: 'eq1', occurredAt: day(10) }),
    tx({ direction: 'CREDIT', amount: 1_000_000, isInternal: true, transferKind: 'LOAN', counterparty: 'Kebede Lender', occurredAt: day(15) }),
    tx({ direction: 'DEBIT', amount: 300_000, isInternal: true, transferKind: 'LOAN', counterparty: 'Kebede Lender', occurredAt: day(7) }),
    tx({ direction: 'DEBIT', amount: 200_000, isInternal: true, transferKind: 'SAVINGS', counterparty: 'My savings', occurredAt: day(6) }),
    tx({ amount: 80_000, counterparty: 'AAWSA', occurredAt: monthStart(1) }),
    tx({ amount: 95_000, counterparty: 'AAWSA', occurredAt: monthStart(2) }),
    tx({ amount: 700_000, counterparty: 'Abebe Tadesse', occurredAt: day(3) }), // unsorted, large
    tx({ amount: 30_000, kind: 'AIRTIME', counterparty: undefined, bucket: 'UTILITIES', occurredAt: day(4) }),
    tx({ amount: 150_000, counterparty: 'Feres Ride', bucket: 'TRANSPORT', occurredAt: day(5), accountHint: '****9999', balanceAfter: 800_000 }),
  ];
}

/** Everything the screens are given by the app, built from the same pipeline the app uses. */
export function sampleWorld(settings: AppSettings = sampleSettings()) {
  const transactions = sampleTransactions();
  const accounts = summarizeAccounts(transactions, settings.accounts);
  const diagnostics = buildWithDiagnostics(demoSms(), EMPTY_RULES, EMPTY_TRANSFER_RULES, settings, EMPTY_PAYBACK_RULES).diagnostics;
  return { settings, transactions, accounts, diagnostics, messages: demoSms() };
}
