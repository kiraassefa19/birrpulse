import { buildTransactions } from '@/application/build-transactions';
import { assignIncome, EMPTY_INCOME_RULES, incomeByCategory, resolveIncome, suggestIncome } from '@/application/income';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { EMPTY_RULES } from '@/application/categorization';
import { DEFAULT_INCOME_CATEGORIES, INCOME_PALETTE, incomeColor, newIncomeCategoryId, nextIncomeColor, normalizeIncomeColor, SALARY_INCOME_ID, validateIncomeCategories } from '@/domain/income';
import { computeInsights, monthRange } from '@/application/analytics/insights';
import { Transaction } from '@/domain/transaction';
import { sms } from './fixtures';

const received = (id: string, from: string, birr: number, at = new Date(2026, 9, 3, 10)) =>
  sms(id, 'CBE', `Dear Dawit You have received ETB ${birr.toFixed(2)} from account 1**4455 (${from}) to your account 1**8899. Thanks for Banking with CBE.`, at);

const credit = (over: Partial<Transaction> = {}): Transaction => ({
  id: 't1', provider: 'CBE', direction: 'CREDIT', kind: 'TRANSFER', amount: 50_000, occurredAt: new Date(2026, 9, 1), sourceSmsId: '1', isInternal: false, counterparty: 'Selam Tesfaye', ...over,
});

describe('default income types', () => {
  it('has Salary, Gift, Side income, Family support, Refund and Other (borrowed money is a debt, not income)', () => {
    expect(DEFAULT_INCOME_CATEGORIES.map((c) => c.label)).toEqual(['Salary', 'Gift', 'Side income', 'Family support', 'Refund', 'Other']);
  });

  it('never lets Salary be removed, but allows renaming it', () => {
    const renamed = DEFAULT_INCOME_CATEGORIES.map((c) => (c.id === SALARY_INCOME_ID ? { ...c, label: 'Pay' } : c));
    expect(() => validateIncomeCategories(renamed)).not.toThrow();
    expect(() => validateIncomeCategories(DEFAULT_INCOME_CATEGORIES.filter((c) => c.id !== SALARY_INCOME_ID))).toThrow('Salary');
    expect(() => validateIncomeCategories([...DEFAULT_INCOME_CATEGORIES, { id: 'X', label: '  ', color: '#fff', keywords: [] }])).toThrow('name');
  });

  it('gives a new type an id no other type has', () => {
    expect(newIncomeCategoryId([{ id: 'CUSTOM_1' }, { id: 'GIFT' }])).toBe('CUSTOM_2');
  });
});

describe('saved settings', () => {
  it('keeps renamed and added types, and falls back to the defaults when the saved list is broken', () => {
    const mine = [...cloneDefaults().incomeCategories.map((c) => (c.id === 'GIFT' ? { ...c, label: 'Gifts & holidays' } : c)), { id: 'CUSTOM_1', label: 'Rent from tenant', color: '#A3E635', keywords: ['Tenant '] }];
    const back = sanitizeSettings({ incomeCategories: mine }).incomeCategories;
    expect(back.find((c) => c.id === 'GIFT')!.label).toBe('Gifts & holidays');
    expect(back.find((c) => c.id === 'CUSTOM_1')!.keywords).toEqual(['tenant']);
    expect(sanitizeSettings({ incomeCategories: [{ id: 'GIFT', label: 'Gift' }] }).incomeCategories).toEqual(cloneDefaults().incomeCategories);
    expect(sanitizeSettings({}).incomeCategories).toEqual(cloneDefaults().incomeCategories);
  });
});

describe('choosing a type', () => {
  it('suggests from the payer\'s name, never Salary', () => {
    expect(suggestIncome('WESTERN UNION MONEY TRANSFER')).toBe('FAMILY');
    expect(suggestIncome('CBE Refund reversal')).toBe('REFUND');
    expect(suggestIncome('Selam Tesfaye')).toBeUndefined();
  });

  it('a choice for one payment beats one for the payer, which beats salary, which beats keywords', () => {
    const tx = credit({ counterparty: 'Gift Shop Owner', isSalary: true });
    expect(resolveIncome(tx, EMPTY_INCOME_RULES)).toBe(SALARY_INCOME_ID);
    const payer = assignIncome(EMPTY_INCOME_RULES, tx, 'SIDE', true);
    expect(resolveIncome(tx, payer)).toBe('SIDE');
    const one = assignIncome(payer, tx, 'GIFT', false);
    expect(resolveIncome(tx, one)).toBe('GIFT');
    expect(resolveIncome({ ...tx, isSalary: false }, EMPTY_INCOME_RULES)).toBe('GIFT'); // keyword "gift" in the name
  });

  it('ignores a choice pointing at a type that was deleted', () => {
    const rules = assignIncome(EMPTY_INCOME_RULES, credit(), 'CUSTOM_9', true);
    expect(resolveIncome(credit(), rules)).toBeUndefined();
  });

  it('clears a choice with null, so the automatic type applies again', () => {
    const rules = assignIncome(assignIncome(EMPTY_INCOME_RULES, credit(), 'GIFT', true), credit(), null, true);
    expect(rules).toEqual(EMPTY_INCOME_RULES);
  });

  it('gives no type to spending, own-account moves, or money that only pays back an expense', () => {
    expect(resolveIncome(credit({ direction: 'DEBIT' }), EMPTY_INCOME_RULES)).toBeUndefined();
    expect(resolveIncome(credit({ isInternal: true, counterparty: 'Western Union' }), EMPTY_INCOME_RULES)).toBeUndefined();
    expect(resolveIncome(credit({ counterparty: 'Western Union', paybackApplied: 50_000 }), EMPTY_INCOME_RULES)).toBeUndefined();
    expect(resolveIncome(credit({ counterparty: 'Western Union', paybackApplied: 20_000 }), EMPTY_INCOME_RULES)).toBe('FAMILY');
  });
});

describe('in the whole pipeline', () => {
  const settings = { ...cloneDefaults(), salarySenders: ['acme plc'] };

  it('types salary from a salary payer, and a gift chosen for a person applies to all their money', () => {
    const msgs = [received('1', 'ACME PLC', 30_000), received('2', 'Aymen Muhidin Ahmed', 1_500), received('3', 'Aymen Muhidin Ahmed', 500, new Date(2026, 9, 4))];
    const rules = { ...EMPTY_RULES, income: assignIncome(EMPTY_INCOME_RULES, { id: 'sms-2', counterparty: 'Aymen Muhidin Ahmed' }, 'GIFT', true) };
    const txs = buildTransactions(msgs, rules, undefined, settings);
    const by = (id: string) => txs.find((t) => t.id === id)!;
    expect(by('sms-1')).toMatchObject({ income: SALARY_INCOME_ID, isSalary: true });
    expect(by('sms-2')).toMatchObject({ income: 'GIFT' });
    expect(by('sms-3')).toMatchObject({ income: 'GIFT' });
    expect(by('sms-2').isSalary).toBeFalsy();
  });

  it('typing one salary payment as a gift takes it out of salary, and typing a payment Salary makes it salary', () => {
    const msgs = [received('1', 'ACME PLC', 30_000), received('2', 'Aymen Muhidin Ahmed', 1_500)];
    let income = assignIncome(EMPTY_INCOME_RULES, { id: 'sms-1', counterparty: 'ACME PLC' }, 'GIFT', false);
    income = assignIncome(income, { id: 'sms-2', counterparty: 'Aymen Muhidin Ahmed' }, SALARY_INCOME_ID, false);
    const txs = buildTransactions(msgs, { ...EMPTY_RULES, income }, undefined, settings);
    expect(txs.find((t) => t.id === 'sms-1')).toMatchObject({ income: 'GIFT', isSalary: undefined });
    expect(txs.find((t) => t.id === 'sms-2')).toMatchObject({ income: SALARY_INCOME_ID, isSalary: true });
  });

  it('adds up income per type, biggest first, with untyped money grouped on its own', () => {
    const msgs = [received('1', 'ACME PLC', 30_000), received('2', 'Western Union', 2_000), received('3', 'Western Union', 1_000), received('4', 'Selam', 700)];
    const totals = incomeByCategory(buildTransactions(msgs, undefined, undefined, settings));
    expect(totals).toEqual([
      { category: SALARY_INCOME_ID, total: 3_000_000, count: 1 },
      { category: 'FAMILY', total: 300_000, count: 2 },
      { category: undefined, total: 70_000, count: 1 },
    ]);
  });
});

describe('income by type in Insights', () => {
  const settings = { ...cloneDefaults(), salarySenders: ['acme plc'] };
  const sept = (d: number) => new Date(2026, 8, d, 10);
  const oct = (d: number) => new Date(2026, 9, d, 10);

  it('splits the month by type and compares each type with the month before', () => {
    const msgs = [
      received('1', 'ACME PLC', 30_000, sept(28)), received('2', 'Western Union', 1_000, sept(10)),
      received('3', 'ACME PLC', 33_000, oct(1)), received('4', 'Western Union', 2_000, oct(2)), received('5', 'Birthday gift Abel', 500, oct(3)),
    ];
    const txs = buildTransactions(msgs, undefined, undefined, settings);
    const ins = computeInsights(txs, monthRange(oct(20)), undefined, oct(20));
    expect(ins.incomeByType).toEqual([
      { category: SALARY_INCOME_ID, total: 3_300_000, count: 1, previous: 3_000_000, change: 0.1 },
      { category: 'FAMILY', total: 200_000, count: 1, previous: 100_000, change: 1 },
      { category: 'GIFT', total: 50_000, count: 1, previous: 0, change: null },
    ]);
    expect(ins.incomeByType.reduce((s, e) => s + e.total, 0)).toBe(ins.current.income);
  });
});

describe('type colours', () => {
  it('draws each type with its own step on the dark surface, and leaves custom colours alone', () => {
    expect(incomeColor('#2a78d6', false)).toBe('#2a78d6');
    expect(incomeColor('#2a78d6', true)).toBe('#3987e5');
    expect(incomeColor('#123456', true)).toBe('#123456');
  });

  it('moves colours saved with the first palette to their validated slot', () => {
    expect(normalizeIncomeColor('#34D399', 0)).toBe(INCOME_PALETTE[0]!.light);
    expect(normalizeIncomeColor('#A78BFA', 0)).toBe(INCOME_PALETTE[6]!.light);
    expect(normalizeIncomeColor('not a colour', 2)).toBe(INCOME_PALETTE[2]!.light);
    expect(nextIncomeColor(INCOME_PALETTE[6]!.light)).toBe(INCOME_PALETTE[0]!.light);
  });

  it('every default type has its own palette colour, and keeps it when another type is removed', () => {
    const colors = DEFAULT_INCOME_CATEGORIES.map((c) => c.color);
    expect(new Set(colors).size).toBe(colors.length);
    expect(colors.every((c) => INCOME_PALETTE.some((p) => p.light === c))).toBe(true);
    expect(DEFAULT_INCOME_CATEGORIES.find((c) => c.id === 'OTHER')!.color).toBe(INCOME_PALETTE[6]!.light);
  });
});
