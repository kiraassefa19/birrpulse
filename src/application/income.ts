import { DEFAULT_INCOME_CATEGORIES, IncomeCategoryConfig, IncomeCategoryId, SALARY_INCOME_ID } from '@/domain/income';
import { idsOf, netAmount, Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';

/** The user's income-type choices: for one transaction, or for everything from one payer. */
export interface IncomeRules {
  byTx: Record<string, IncomeCategoryId>;
  byCounterparty: Record<string, IncomeCategoryId>;
}

export const EMPTY_INCOME_RULES: IncomeRules = { byTx: {}, byCounterparty: {} };

type Classifiable = Pick<Transaction, 'id' | 'alsoIds' | 'direction' | 'isInternal' | 'counterparty' | 'isSalary' | 'amount' | 'fee' | 'repaid' | 'paybackApplied'>;

/**
 * Money that is really income: in, not between your own accounts, not entirely paying back an expense, and not an equb
 * payout (the member's own savings coming back, which has its own place in Insights).
 */
export const isIncome = (tx: Omit<Classifiable, 'id' | 'alsoIds' | 'counterparty' | 'isSalary'> & { equbPayout?: boolean }): boolean =>
  tx.direction === 'CREDIT' && !tx.isInternal && !tx.equbPayout && netAmount(tx) > 0;

/** Keyword guess from the payer's name, e.g. "Western Union" → Family support. Never guesses Salary. */
export function suggestIncome(name: string | undefined, categories: readonly IncomeCategoryConfig[] = DEFAULT_INCOME_CATEGORIES): IncomeCategoryId | undefined {
  const lower = name?.toLowerCase() ?? '';
  if (!lower) return undefined;
  return categories.find((c) => c.id !== SALARY_INCOME_ID && c.keywords.some((k) => k && lower.includes(k)))?.id;
}

/**
 * Which type this money is. A choice for this transaction beats one for the payer, which beats salary detection,
 * which beats the keyword guess. A choice pointing at a type the user has since deleted is ignored.
 */
export function resolveIncome(tx: Classifiable, rules: IncomeRules, categories: readonly IncomeCategoryConfig[] = DEFAULT_INCOME_CATEGORIES): IncomeCategoryId | undefined {
  if (!isIncome(tx)) return undefined;
  const exists = (id: IncomeCategoryId | undefined): id is IncomeCategoryId => !!id && categories.some((c) => c.id === id);
  const manualTx = idsOf(tx).map((id) => rules.byTx[id]).find(Boolean);
  if (exists(manualTx)) return manualTx;
  const key = counterpartyKey(tx.counterparty);
  const manualPayer = key ? rules.byCounterparty[key] : undefined;
  if (exists(manualPayer)) return manualPayer;
  if (tx.isSalary) return SALARY_INCOME_ID;
  return suggestIncome(tx.counterparty, categories);
}

/**
 * Sets each income transaction's type and keeps the salary flag in step with it: whatever is typed Salary is salary
 * (so pay cycles and the budget base use it), and money typed as anything else is not.
 */
export function applyIncome(txs: readonly Transaction[], rules: IncomeRules, categories: readonly IncomeCategoryConfig[]): Transaction[] {
  return txs.map((t) => {
    if (!isIncome(t)) return t.income === undefined ? t : { ...t, income: undefined };
    const income = resolveIncome(t, rules, categories);
    const isSalary = income === SALARY_INCOME_ID ? true : income !== undefined ? undefined : t.isSalary;
    return { ...t, income, isSalary };
  });
}

/**
 * Records a choice. `category = null` clears it so the automatic type applies again. With `applyToCounterparty`,
 * every payment from the same name follows the choice, now and in future.
 */
export function assignIncome(
  rules: IncomeRules,
  tx: Pick<Transaction, 'id' | 'counterparty' | 'alsoIds'>,
  category: IncomeCategoryId | null,
  applyToCounterparty: boolean,
): IncomeRules {
  const byTx = { ...rules.byTx };
  const byCounterparty = { ...rules.byCounterparty };
  const key = counterpartyKey(tx.counterparty);
  // A payment heard twice has two message ids; a choice left on the other one would keep overriding this one.
  for (const id of idsOf(tx)) delete byTx[id];
  if (applyToCounterparty && key) {
    if (category) byCounterparty[key] = category;
    else delete byCounterparty[key];
  } else if (category) {
    byTx[tx.id] = category;
  }
  return { byTx, byCounterparty };
}

/** Income in a list of transactions, per type, biggest first. Untyped income is grouped under `undefined`. */
export function incomeByCategory(txs: readonly Transaction[]): Array<{ category?: IncomeCategoryId; total: number; count: number }> {
  const totals = new Map<IncomeCategoryId | undefined, { total: number; count: number }>();
  for (const t of txs) {
    if (!isIncome(t)) continue;
    const e = totals.get(t.income) ?? { total: 0, count: 0 };
    e.total += netAmount(t);
    e.count++;
    totals.set(t.income, e);
  }
  return [...totals].map(([category, e]) => ({ category, ...e })).sort((a, b) => b.total - a.total);
}
