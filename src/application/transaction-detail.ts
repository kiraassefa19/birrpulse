import { formatEtb, Santim } from '@/domain/money';
import { idsOf, netAmount, RawSms, Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';

import { fmtDateTime } from '@/application/dates';
export interface PayeeHistory {
  count: number;
  total: Santim;
  first: Date;
  last: Date;
}

/**
 * How often money has moved with the same payee in the same direction, this one included. Own-account transfers are
 * left out. Undefined when the payment has no name or is the only one, so the sheet only says something worth saying.
 */
export function payeeHistory(tx: Transaction, txs: readonly Transaction[]): PayeeHistory | undefined {
  const key = counterpartyKey(tx.counterparty);
  if (!key || tx.isInternal) return undefined;
  const same = txs.filter((t) => !t.isInternal && t.direction === tx.direction && counterpartyKey(t.counterparty) === key);
  if (same.length < 2) return undefined;
  const times = same.map((t) => t.occurredAt.getTime());
  return { count: same.length, total: same.reduce((s, t) => s + netAmount(t), 0), first: new Date(Math.min(...times)), last: new Date(Math.max(...times)) };
}

/** The original messages a transaction was read from: its own, plus any duplicates merged into it, oldest first. */
export function sourceMessages(tx: Transaction, messages: readonly RawSms[]): RawSms[] {
  const wanted = new Set(idsOf(tx).map((id) => id.replace(/^sms-/, '')));
  return messages.filter((m) => wanted.has(m.id)).sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
}

export interface CostLine {
  label: string;
  amount: Santim;
  /** The last line, the total. */
  total?: boolean;
}

/** What a payment cost: the amount, any bank charges, and what was paid back, so the total is never a mystery. */
export function costBreakdown(tx: Transaction): CostLine[] {
  if (tx.direction !== 'DEBIT') return [];
  const fee = tx.fee ?? 0;
  const repaid = tx.repaid ?? 0;
  if (fee === 0 && repaid === 0) return [];
  const lines: CostLine[] = [{ label: 'Amount', amount: tx.amount }];
  if (fee > 0) lines.push({ label: 'Bank charges and tax', amount: fee });
  if (repaid > 0) lines.push({ label: 'Paid back by others', amount: -repaid });
  lines.push({ label: repaid > 0 ? 'Your share' : 'Total cost', amount: netAmount(tx), total: true });
  return lines;
}

/** A plain-text summary to send to someone, such as the payee asking for proof of payment. */
export function shareText(tx: Transaction, where: string): string {
  const verb = tx.direction === 'DEBIT' ? 'Paid' : 'Received';
  const side = tx.counterparty ? ` ${tx.direction === 'DEBIT' ? 'to' : 'from'} ${tx.counterparty}` : '';
  const when = fmtDateTime(tx.occurredAt);
  return [`${verb} ${formatEtb(tx.amount)}${side}`, when, where, tx.reference ? `Reference: ${tx.reference}` : undefined].filter(Boolean).join('\n');
}
