import { AccountConfig } from '@/domain/accounts';
import { netAmount, Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';

export interface SalaryRules {
  /** Payer names (lower-case) whose payments are salary. */
  salarySenders: readonly string[];
  accounts: readonly AccountConfig[];
}

/** True when this payer is one of the user's salary sources. */
export const isSalarySender = (name: string | undefined, senders: readonly string[]): boolean => {
  const key = counterpartyKey(name);
  return !!key && senders.includes(key);
};

/**
 * Marks credits that are salary. Money from a salary payer is always salary. Money arriving from outside into a salary
 * account counts only when no payer has been named yet; once there is one, other transfers in (gifts, paybacks, a friend
 * sending money) are ordinary income, not salary. Transfers between your own accounts and amounts that repay an expense
 * are never salary.
 */
export function applySalary(txs: readonly Transaction[], rules: SalaryRules): Transaction[] {
  const salaryAccounts = new Set(rules.accounts.filter((a) => a.isSalary).map((a) => a.id));
  if (salaryAccounts.size === 0 && rules.salarySenders.length === 0) return txs.slice();
  const hasPayers = rules.salarySenders.length > 0;

  return txs.map((t) => {
    if (t.direction !== 'CREDIT' || t.isInternal || netAmount(t) <= 0) return t;
    const salary = isSalarySender(t.counterparty, rules.salarySenders) || (!hasPayers && !!t.accountId && salaryAccounts.has(t.accountId));
    return salary ? { ...t, isSalary: true } : t;
  });
}

/** Adds the payer to the salary list, or removes it when already there. */
export function toggleSalarySender(senders: readonly string[], name: string): string[] {
  const key = counterpartyKey(name);
  if (!key) return [...senders];
  return senders.includes(key) ? senders.filter((s) => s !== key) : [...senders, key];
}
