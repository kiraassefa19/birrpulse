import { Transaction } from '@/domain/transaction';

export interface DetectorOptions {
  /** Max gap between the debit leg and credit leg. */
  windowMs: number;
}

const DEFAULTS: DetectorOptions = { windowMs: 10 * 60 * 1000 };

/** Two legs are different accounts if the providers differ, or both name an account and the names differ. */
const differentAccounts = (a: Transaction, b: Transaction): boolean =>
  a.provider !== b.provider || (!!a.accountHint && !!b.accountHint && a.accountHint !== b.accountHint);

/**
 * Pairs a DEBIT with a CREDIT of equal amount on a different account within a short window:
 * CBE to Telebirr top-ups, or salary account to savings account at the same bank.
 * Paired legs are flagged internal so they stay out of income/expense analytics.
 * Transactions the user has decided (`internalLocked`) are never touched. Returns new objects.
 */
export function detectInternalTransfers(
  txs: readonly Transaction[],
  options: Partial<DetectorOptions> = {},
): Transaction[] {
  const { windowMs } = { ...DEFAULTS, ...options };
  const result = txs.map((t) => ({ ...t }));
  const byTime = [...result].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  const used = new Set<string>();
  const free = (t: Transaction) => !t.isInternal && !t.internalLocked && !used.has(t.id);
  // A debit already flagged as a transfer by an account rule (sent to one of the user's own accounts by name or
  // number) still needs its arriving credit paired, or that credit would count as income.
  const canStart = (t: Transaction) => t.direction === 'DEBIT' && t.transferKind !== 'LOAN' && t.transferKind !== 'LENT' && !t.internalLocked && !used.has(t.id) && !t.pairedWith;

  // byTime is sorted, so each debit only needs to look at credits inside its time window.
  let windowStart = 0;
  for (const debit of byTime) {
    if (!canStart(debit)) continue;
    const at = debit.occurredAt.getTime();
    while (windowStart < byTime.length && byTime[windowStart]!.occurredAt.getTime() < at - windowMs) windowStart++;

    let credit: Transaction | undefined;
    for (let i = windowStart; i < byTime.length; i++) {
      const c = byTime[i]!;
      if (c.occurredAt.getTime() > at + windowMs) break;
      if (c.direction === 'CREDIT' && free(c) && differentAccounts(c, debit) && c.amount === debit.amount) {
        credit = c;
        break;
      }
    }
    if (!credit) continue;

    used.add(debit.id);
    used.add(credit.id);
    // Keep what the rule already decided (for example "moved to savings"); otherwise it is a plain own-account transfer.
    const kind = debit.isInternal && debit.transferKind ? debit.transferKind : 'OWN';
    debit.isInternal = credit.isInternal = true;
    debit.transferKind = credit.transferKind = kind;
    debit.pairedWith = credit.id;
    credit.pairedWith = debit.id;
  }
  return result;
}
