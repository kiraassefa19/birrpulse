import { Transaction } from '@/domain/transaction';

/**
 * What a transaction is, in the words the app uses everywhere: a list row's icon and title, the detail sheet, the CSV
 * export. Checked in order, so an equb contribution that also sits in the Savings bucket is still called an equb.
 */
export type TxRole = 'EQUB_CONTRIBUTION' | 'EQUB_PAYOUT' | 'SAVINGS' | 'LOAN' | 'LENT' | 'OWN' | 'PAYBACK' | 'SALARY' | 'INCOME' | 'EXPENSE';

type Roled = Pick<Transaction, 'direction' | 'isInternal' | 'transferKind' | 'equb' | 'equbPayout' | 'paybackFor' | 'isSalary'>;

export function txRole(tx: Roled): TxRole {
  if (tx.isInternal) return tx.transferKind === 'SAVINGS' ? 'SAVINGS' : tx.transferKind === 'LOAN' ? 'LOAN' : tx.transferKind === 'LENT' ? 'LENT' : 'OWN';
  if (tx.equb && tx.direction === 'DEBIT') return 'EQUB_CONTRIBUTION';
  if (tx.equbPayout && tx.direction === 'CREDIT') return 'EQUB_PAYOUT';
  if (tx.paybackFor) return 'PAYBACK';
  if (tx.isSalary) return 'SALARY';
  return tx.direction === 'CREDIT' ? 'INCOME' : 'EXPENSE';
}

/** Money that moves but is neither spending nor income for the budget: transfers, loans and an equb pot coming back. */
export const isNeutralRole = (role: TxRole): boolean => role === 'OWN' || role === 'SAVINGS' || role === 'LOAN' || role === 'LENT' || role === 'EQUB_PAYOUT';

/** "Borrowed from ABEL" coming in, "Paid back ABEL" going out; a lender's own wording ("Endekise loan repayment") is kept. */
export function loanTitle(tx: Pick<Transaction, 'direction' | 'counterparty'>): string {
  const name = tx.counterparty?.trim();
  if (tx.direction === 'CREDIT') return name ? `Borrowed from ${name}` : 'Borrowed money';
  if (name && /repay/i.test(name)) return name;
  return name ? `Paid back ${name}` : 'Debt repayment';
}

/** "Lent to ABEL" going out, "ABEL paid you back" coming in. */
export function lentTitle(tx: Pick<Transaction, 'direction' | 'counterparty'>): string {
  const name = tx.counterparty?.trim();
  if (tx.direction === 'DEBIT') return name ? `Lent to ${name}` : 'Money lent';
  return name ? `${name} paid you back` : 'Loan paid back to you';
}

/** The headline for a row or sheet: who the money went to or came from, or what kind of move it was. */
export function txTitle(tx: Roled & Pick<Transaction, 'counterparty' | 'kind'>): string {
  switch (txRole(tx)) {
    case 'SAVINGS': return 'Moved to savings';
    case 'LOAN': return loanTitle(tx);
    case 'LENT': return lentTitle(tx);
    case 'OWN': return tx.direction === 'DEBIT' ? 'To my own account' : 'From my own account';
    case 'EQUB_CONTRIBUTION': return 'Equb contribution';
    case 'EQUB_PAYOUT': return 'Equb payout';
    case 'PAYBACK': return tx.counterparty ? `Payback from ${tx.counterparty}` : 'Payback received';
    default:
      if (tx.kind === 'AIRTIME') return 'Airtime';
      return tx.counterparty ?? (tx.direction === 'CREDIT' ? 'Money received' : 'Payment');
  }
}

/** A short word for the kind of money, for the detail sheet's summary and the CSV "Type" column. */
export function roleLabel(tx: Roled & Pick<Transaction, 'repaid'>): string {
  const credit = tx.direction === 'CREDIT';
  switch (txRole(tx)) {
    case 'SAVINGS': return 'Moved to savings';
    case 'LOAN': return credit ? 'Borrowed' : 'Debt repayment';
    case 'LENT': return credit ? 'Loan paid back to me' : 'Lent';
    case 'OWN': return 'Own-account transfer';
    case 'EQUB_CONTRIBUTION': return 'Equb contribution';
    case 'EQUB_PAYOUT': return 'Equb payout';
    case 'PAYBACK': return 'Payback';
    case 'SALARY': return 'Salary';
    case 'INCOME': return 'Income';
    default: return (tx.repaid ?? 0) > 0 ? 'Shared expense' : 'Expense';
  }
}

/**
 * One plain sentence on what an equb payment means for the budget, or undefined for anything else. `name` is the
 * user's name for the equb, when it is still set up.
 */
export function equbExplanation(tx: Roled, name?: string): string | undefined {
  const which = name ? `“${name}”` : 'your equb';
  const role = txRole(tx);
  if (role === 'EQUB_CONTRIBUTION') return `Your contribution to ${which}. It is filed under Savings, because it comes back to you as the pot.`;
  if (role === 'EQUB_PAYOUT') return `The pot from ${which}: your own contributions coming back. It is not counted as income for your budget.`;
  return undefined;
}
