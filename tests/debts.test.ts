import { computeInsights, monthRange } from '@/application/analytics/insights';
import { buildTransactions } from '@/application/build-transactions';
import { summarizeDebts, summarizeLent, totalOutstanding } from '@/application/debts';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { assignTransfer, EMPTY_TRANSFER_RULES } from '@/application/transfer-rules';
import { sms } from './fixtures';

const at = (d: number) => new Date(2026, 9, d, 10);
const received = (id: string, from: string, birr: number, d: number) =>
  sms(id, 'CBE', `Dear Dawit You have received ETB ${birr.toFixed(2)} from account 1**4455 (${from}) to your account 1**8899. Thanks for Banking with CBE.`, at(d));
const sent = (id: string, to: string, birr: number, d: number) =>
  sms(id, 'CBE', `Dear Dawit your Account 1*****8899 has been debited with ETB ${birr.toFixed(2)} to ${to} on ${String(d).padStart(2, '0')}-Oct-2026. Your Current Balance is ETB 100.00. Thank you for Banking with CBE!`, at(d));

const msgs = [
  received('1', 'Abel Tesfaye', 5_000, 1), // borrowed from a friend
  sent('2', 'Shoa Supermarket', 3_000, 2), // spent some of it
  sent('3', 'Abel Tesfaye', 2_000, 10), // paid part back
  received('4', 'ACME PLC', 20_000, 3), // salary
];
// "Borrowed money" chosen for Abel with "Apply to all": his money in is a loan, money to him pays it back.
const loanRules = assignTransfer(EMPTY_TRANSFER_RULES, { id: 'sms-1', counterparty: 'Abel Tesfaye' }, 'LOAN', true);
const settings = { ...cloneDefaults(), salarySenders: ['acme plc'] };
const txs = buildTransactions(msgs, undefined, loanRules, settings);
const by = (id: string) => txs.find((t) => t.id === id)!;

describe('borrowed money is a debt, not income', () => {
  it('marks the loan coming in and the repayment going out as loan moves', () => {
    expect(by('sms-1')).toMatchObject({ isInternal: true, transferKind: 'LOAN', direction: 'CREDIT' });
    expect(by('sms-3')).toMatchObject({ isInternal: true, transferKind: 'LOAN', direction: 'DEBIT' });
    expect(by('sms-1').income).toBeUndefined();
    expect(by('sms-3').bucket).toBeUndefined();
  });

  it('leaves the loan out of income and the repayment out of spending, but counts what was bought with it', () => {
    const ins = computeInsights(txs, monthRange(at(20)), undefined, at(20));
    expect(ins.current.income).toBe(2_000_000); // salary only
    expect(ins.current.expenses).toBe(300_000); // the supermarket, not the repayment
    expect(ins.incomeByType.map((e) => e.category)).toEqual(['SALARY']);
  });

  it('shows what is still owed to each lender', () => {
    const debts = summarizeDebts(txs);
    expect(debts).toEqual([{ name: 'Abel Tesfaye', principal: 500_000, repaid: 200_000, outstanding: 300_000, last: at(1) }]);
    expect(totalOutstanding(debts)).toBe(300_000);
  });

  it('counts a debt paid off in full, and never owes less than nothing', () => {
    const more = [...msgs, sent('5', 'Abel Tesfaye', 4_000, 15)];
    const [d] = summarizeDebts(buildTransactions(more, undefined, loanRules, settings));
    expect(d).toMatchObject({ principal: 500_000, repaid: 600_000, outstanding: 0 });
  });

  it('recognises money from a loan app as borrowed without being told', () => {
    const t = buildTransactions([received('9', 'MICHU LOAN DISBURSEMENT', 3_000, 5)], undefined, undefined, settings)[0]!;
    expect(t).toMatchObject({ isInternal: true, transferKind: 'LOAN' });
  });

  it('lets "Not a transfer" override that guess', () => {
    const rules = assignTransfer(EMPTY_TRANSFER_RULES, { id: 'sms-9', counterparty: 'MICHU LOAN DISBURSEMENT' }, 'NONE', false);
    const t = buildTransactions([received('9', 'MICHU LOAN DISBURSEMENT', 3_000, 5)], undefined, rules, settings)[0]!;
    expect(t.isInternal).toBe(false);
  });

  it('drops the old Borrowed income type from saved settings', () => {
    const saved = [...cloneDefaults().incomeCategories, { id: 'BORROWED', label: 'Borrowed', color: '#008300', keywords: ['loan'] }];
    expect(sanitizeSettings({ incomeCategories: saved }).incomeCategories.map((c) => c.id)).not.toContain('BORROWED');
  });
});

describe('money you lent is owed to you, not spending', () => {
  const lending = [
    sent('1', 'Selam Bekele', 3_000, 2), // lent to a friend
    received('2', 'Selam Bekele', 1_000, 12), // she paid part back
    sent('3', 'Shoa Supermarket', 500, 4),
    received('4', 'ACME PLC', 20_000, 3),
  ];
  const rules = assignTransfer(EMPTY_TRANSFER_RULES, { id: 'sms-1', counterparty: 'Selam Bekele' }, 'LENT', true);
  const lentTxs = buildTransactions(lending, undefined, rules, settings);

  it('marks the money lent and the money paid back as loan moves', () => {
    expect(lentTxs.find((t) => t.id === 'sms-1')).toMatchObject({ isInternal: true, transferKind: 'LENT', direction: 'DEBIT' });
    expect(lentTxs.find((t) => t.id === 'sms-2')).toMatchObject({ isInternal: true, transferKind: 'LENT', direction: 'CREDIT' });
  });

  it('leaves lending out of spending and being paid back out of income', () => {
    const ins = computeInsights(lentTxs, monthRange(at(20)), undefined, at(20));
    expect(ins.current.expenses).toBe(50_000);
    expect(ins.current.income).toBe(2_000_000);
  });

  it('shows what each person still owes you, separately from what you owe', () => {
    expect(summarizeLent(lentTxs)).toEqual([{ name: 'Selam Bekele', principal: 300_000, repaid: 100_000, outstanding: 200_000, last: new Date(2026, 9, 2) }]);
    expect(summarizeDebts(lentTxs)).toEqual([]);
  });

  it('never pairs money lent with an unrelated credit as a move between your own accounts', () => {
    const same = [sent('1', 'Selam Bekele', 3_000, 2), received('9', 'Dawit', 3_000, 2)];
    const t = buildTransactions(same, undefined, rules, settings);
    expect(t.find((x) => x.id === 'sms-9')!.isInternal).toBe(false);
  });
});
