/** Income types are user-editable like buckets; the defaults keep stable ids so saved choices survive renames. */
export type IncomeCategoryId = string;

export interface IncomeCategoryConfig {
  id: IncomeCategoryId;
  label: string;
  color: string;
  /** Lower-case words; a payer whose name contains one is suggested into this type. */
  keywords: string[];
}

/** Salary is special: choosing it marks the money as salary, which pay cycles and the budget base are built on. */
export const SALARY_INCOME_ID: IncomeCategoryId = 'SALARY';

/**
 * Colours, light step and dark step per slot, in fixed order (validated for colour-blind separation on both surfaces).
 * A type stores its light step; charts look up the dark one with `incomeColor`.
 */
export const INCOME_PALETTE: ReadonlyArray<{ light: string; dark: string }> = [
  { light: '#2a78d6', dark: '#3987e5' }, // blue
  { light: '#eb6834', dark: '#d95926' }, // orange
  { light: '#1baf7a', dark: '#199e70' }, // aqua
  { light: '#eda100', dark: '#c98500' }, // yellow
  { light: '#e87ba4', dark: '#d55181' }, // magenta
  { light: '#008300', dark: '#008300' }, // green
  { light: '#4a3aa7', dark: '#9085e9' }, // violet
];

const slot = (i: number) => INCOME_PALETTE[i % INCOME_PALETTE.length]!.light;

export const DEFAULT_INCOME_CATEGORIES: readonly IncomeCategoryConfig[] = [
  { id: SALARY_INCOME_ID, label: 'Salary', color: slot(0), keywords: [] },
  { id: 'GIFT', label: 'Gift', color: slot(1), keywords: ['gift', 'birthday', 'wedding', 'holiday', 'enkutatash', 'meskel', 'genna', 'timket', 'fasika', 'eid'] },
  { id: 'SIDE', label: 'Side income', color: slot(2), keywords: ['freelance', 'commission', 'consult', 'upwork', 'fiverr'] },
  { id: 'FAMILY', label: 'Family support', color: slot(3), keywords: ['remit', 'western union', 'moneygram', 'worldremit', 'wise', 'dahabshiil', 'remitly'] },
  { id: 'REFUND', label: 'Refund', color: slot(4), keywords: ['refund', 'reversal', 'reversed', 'cashback', 'cash back'] },
  { id: 'OTHER', label: 'Other', color: slot(6), keywords: ['interest'] },
];

/** Borrowed money became a debt (a money movement), not a kind of income; saved lists drop the old type. */
export const RETIRED_INCOME_IDS: readonly IncomeCategoryId[] = ['BORROWED'];

/** The first palette colours shipped, mapped to the validated slots so saved types keep their place. */
const RETIRED_COLORS = ['#34D399', '#F472B6', '#60A5FA', '#F59E0B', '#22D3EE', '#FB923C', '#A78BFA'];

/** A stored colour as a palette slot colour: retired colours move to their slot, unknown ones fall back by position. */
export function normalizeIncomeColor(color: string, index: number): string {
  const lower = color.toLowerCase();
  if (INCOME_PALETTE.some((p) => p.light === lower)) return lower;
  const retired = RETIRED_COLORS.findIndex((c) => c.toLowerCase() === lower);
  return slot(retired >= 0 ? retired : index);
}

/** The colour to draw a type with on the current surface. */
export function incomeColor(color: string, dark: boolean): string {
  return (dark && INCOME_PALETTE.find((p) => p.light === color.toLowerCase())?.dark) || color;
}

/** The next colour after this one, for the colour swatch on the settings page. */
export function nextIncomeColor(color: string): string {
  const i = INCOME_PALETTE.findIndex((p) => p.light === color.toLowerCase());
  return slot(i + 1);
}

/** Every type needs a name, ids are unique, and Salary is always there (it can be renamed, not removed). */
export function validateIncomeCategories(categories: readonly IncomeCategoryConfig[]): void {
  if (!categories.some((c) => c.id === SALARY_INCOME_ID)) throw new Error('Salary must stay in the list');
  if (new Set(categories.map((c) => c.id)).size !== categories.length) throw new Error('Income type ids must be unique');
  if (categories.some((c) => !c.label.trim())) throw new Error('Every income type needs a name');
}

/** A fresh id for a type the user adds, unique among the existing ones. */
export function newIncomeCategoryId(existing: readonly Pick<IncomeCategoryConfig, 'id'>[]): IncomeCategoryId {
  for (let n = 1; ; n++) {
    const id = `CUSTOM_${n}`;
    if (!existing.some((c) => c.id === id)) return id;
  }
}
