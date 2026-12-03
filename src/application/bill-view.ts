import { Santim } from '@/domain/money';
import { Bill } from './bills';
import { BillInsight } from './bill-insight';

/** "Usually about 1,100 ETB (between 900 ETB and 1,300 ETB) · last 1,500 ETB", from the money formatter given. */
export function billInsightLine(i: Pick<BillInsight, 'typical' | 'lowest' | 'highest' | 'last'>, money: (s: Santim) => string): string {
  const range = i.lowest !== i.highest ? ` (between ${money(i.lowest)} and ${money(i.highest)})` : '';
  return `Usually about ${money(i.typical)}${range} · last ${money(i.last)}`;
}

/**
 * The amount to offer as the new one: what the payments usually come to, in whole 10 birr, when it differs from the
 * saved amount by more than 10%. Undefined when the saved amount is close enough.
 */
export function billAmountUpdate(bill: Pick<Bill, 'amount'>, insight: Pick<BillInsight, 'typical'>): Santim | undefined {
  const to = Math.round(insight.typical / 1000) * 1000;
  return to > 0 && Math.abs(to - bill.amount) > bill.amount * 0.1 ? to : undefined;
}
