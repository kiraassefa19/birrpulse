import { parseBirrInput, Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';

/** Whether a payment's net amount (what it really cost or brought in) is within the limits; either limit may be open. */
export const matchesAmount = (t: Transaction, min?: Santim, max?: Santim): boolean => {
  if (min === undefined && max === undefined) return true;
  const net = netAmount(t);
  return (min === undefined || net >= min) && (max === undefined || net <= max);
};

/** Birr for a chip: whole numbers without santim ("2,000"), otherwise with two ("2,000.50"). */
const birr = (amount: Santim): string => {
  const whole = amount % 100 === 0;
  return (amount / 100).toLocaleString('en-US', whole ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/** "2,000+ ETB", "Up to 500 ETB", "500 to 2,000 ETB". */
export function amountLabel(min?: Santim, max?: Santim): string {
  if (min !== undefined && max !== undefined) return min === max ? `${birr(min)} ETB` : `${birr(min)} to ${birr(max)} ETB`;
  if (min !== undefined) return `${birr(min)}+ ETB`;
  if (max !== undefined) return `Up to ${birr(max)} ETB`;
  return 'Amount';
}

export interface AmountLimits {
  min?: Santim;
  max?: Santim;
  error?: string;
}

/** Reads the From and To boxes. Empty or zero means no limit on that side. */
export function parseAmountLimits(from: string, to: string): AmountLimits {
  const lo = parseBirrInput(from);
  const hi = parseBirrInput(to);
  if (lo === null || hi === null) return { error: 'Enter amounts like 500 or 1,250.50' };
  const min = lo > 0 ? lo : undefined;
  const max = hi > 0 ? hi : undefined;
  if (min !== undefined && max !== undefined && max < min) return { error: '"To" must be at least "From"' };
  return { min, max };
}

/** The text a limit shows in its box when the sheet opens. */
export const limitText = (amount?: Santim): string => (amount === undefined ? '' : amount % 100 === 0 ? String(amount / 100) : (amount / 100).toFixed(2));
