import { idsOf, Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';

/**
 * OWN: between my accounts. SAVINGS: moved into savings. LOAN: borrowed money coming in, or paying a debt back.
 * LENT: money lent out, or someone paying it back to me. NONE: not a transfer (overrides auto-detection).
 */
export type TransferChoice = 'OWN' | 'SAVINGS' | 'LOAN' | 'LENT' | 'NONE';

export interface TransferRules {
  byTx: Record<string, TransferChoice>;
  byCounterparty: Record<string, TransferChoice>;
}

export const EMPTY_TRANSFER_RULES: TransferRules = { byTx: {}, byCounterparty: {} };

/** A choice for this exact transaction beats one for its counterparty. */
export function resolveTransfer(tx: Pick<Transaction, 'id' | 'counterparty' | 'alsoIds'>, rules: TransferRules): TransferChoice | undefined {
  const key = counterpartyKey(tx.counterparty);
  return idsOf(tx).map((id) => rules.byTx[id]).find(Boolean) ?? (key ? rules.byCounterparty[key] : undefined);
}

/** `choice = null` clears the manual choice so automatic detection applies again. */
export function assignTransfer(
  rules: TransferRules,
  tx: Pick<Transaction, 'id' | 'counterparty' | 'alsoIds'>,
  choice: TransferChoice | null,
  applyToCounterparty: boolean,
): TransferRules {
  const byTx = { ...rules.byTx };
  const byCounterparty = { ...rules.byCounterparty };
  const key = counterpartyKey(tx.counterparty);
  // A payment heard twice has two message ids; a choice left on the other one would keep overriding this one.
  for (const id of idsOf(tx)) delete byTx[id];

  if (applyToCounterparty && key) {
    if (choice) byCounterparty[key] = choice;
    else delete byCounterparty[key];
  } else if (choice) {
    byTx[tx.id] = choice;
  }
  return { byTx, byCounterparty };
}

/** Marks transactions the user has decided about, before auto-detection runs on the rest. */
export function applyTransferRules(txs: readonly Transaction[], rules: TransferRules): Transaction[] {
  return txs.map((t) => {
    const choice = resolveTransfer(t, rules);
    if (!choice) return t;
    if (choice === 'NONE') return { ...t, isInternal: false, transferKind: undefined, pairedWith: undefined, internalLocked: true };
    return { ...t, isInternal: true, transferKind: choice, internalLocked: true };
  });
}
