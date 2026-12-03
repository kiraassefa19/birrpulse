import { Santim } from './money';
import { BucketId } from './budget';

/** Provider id from the user's settings, e.g. 'CBE', 'TELEBIRR' or 'CUSTOM_AWASH'. */
export type Provider = string;
export type Direction = 'DEBIT' | 'CREDIT';
export type TransactionKind = 'TRANSFER' | 'PAYMENT' | 'AIRTIME' | 'FEE' | 'UNKNOWN';

/** An SMS as delivered by the platform, before any interpretation. */
export interface RawSms {
  id: string;
  sender: string;
  body: string;
  receivedAt: Date;
}

/** Output of a parser: facts extracted from the SMS only. */
export interface ParsedTransaction {
  provider: Provider;
  direction: Direction;
  kind: TransactionKind;
  amount: Santim;
  /** Service charge and VAT the bank added on top of `amount`. Counts as part of what the payment cost. */
  fee?: Santim;
  balanceAfter?: Santim;
  counterparty?: string;
  reference?: string;
  accountHint?: string;
  /** Account number (possibly masked) the money was sent to, when the message shows one. */
  counterpartyAccount?: string;
  /** Bank of the other side, when the message names it (e.g. a transfer to another bank). */
  counterpartyBank?: string;
  occurredAt: Date;
  sourceSmsId: string;
  /** Paying back borrowed money (such as a telebirr Endekise loan). The spending was counted when the loan was used, so this is not spending. */
  loanRepayment?: boolean;
  /** 'learned' when the app taught itself this bank's wording from the messages instead of using a built-in parser. */
  source?: 'learned' | 'taught';
}

/** A persisted, enriched transaction. */
export interface Transaction extends ParsedTransaction {
  id: string;
  /** True when money moved between the user's own accounts (not income/expense). */
  isInternal: boolean;
  /** OWN = between my accounts; SAVINGS = into savings; LOAN = borrowed / paying it back; LENT = lent out / paid back to me. Only set when isInternal. */
  transferKind?: 'OWN' | 'SAVINGS' | 'LOAN' | 'LENT';
  /** How many messages were combined into this one transaction (the bank sent the same payment more than once). */
  duplicateCount?: number;
  /** Ids of the other messages combined into this one, so choices made on any of them still apply. */
  alsoIds?: string[];
  /** The user chose "no bucket" for this payment: it stays out of every bucket and is not nagged about as unsorted. */
  noBucket?: boolean;
  /** What the balance chain changed: the direction was flipped, or a missing fee was worked out. */
  checked?: 'direction' | 'fee' | 'amount';
  /** Recognised as the user's own money moving between their accounts without being told. */
  inferredOwn?: boolean;
  /** True when the user decided this transaction's transfer status, so auto-detection must not change it. */
  internalLocked?: boolean;
  /** Id of the paired leg when isInternal. */
  pairedWith?: string;
  bucket?: BucketId;
  /** CREDIT only: what kind of income this is (Salary, Gift, Side income, ...). */
  income?: string;
  /** Id of the user's named account this belongs to, when it matches one. */
  accountId?: string;
  /** CREDIT only: counts as salary (from a salary sender or into a salary account). */
  isSalary?: boolean;
  /** CREDIT only: id of the expense this money pays back (e.g. a friend's share of lunch). */
  paybackFor?: string;
  /** CREDIT only: how much of this payment was applied to that expense; any excess is ordinary income. */
  paybackApplied?: Santim;
  /** DEBIT only: total paid back by others so far. */
  repaid?: Santim;
  /** The payment shared between buckets, when the user split it; `bucket` is then the biggest part (see splits.ts). */
  splits?: Array<{ bucket: string; amount: Santim }>;
  /** What the user wrote about this payment, and the tags they gave it. */
  note?: string;
  tags?: string[];
  /** File name of a receipt photo kept on the phone (see infrastructure/storage/receipts.ts). */
  photo?: string;
  /** The name the message came from ("DashenBank", "DB SuperApp"), so a bank and its app reporting one payment can be told apart from one bank repeating itself. */
  via?: string;
  /** Id of the equb this payment is a contribution to, or (with `equbPayout`) the payout of. */
  equb?: string;
  /** CREDIT only: the equb pot this member took. Their own savings coming back, so never part of the budget base. */
  equbPayout?: boolean;
}

/** What a transaction really cost or earned you: expenses (with bank fees) minus paybacks received, income minus paybacks that repaid an expense. */
export function netAmount(tx: Pick<Transaction, 'direction' | 'amount' | 'fee' | 'repaid' | 'paybackApplied'>): Santim {
  return tx.direction === 'DEBIT' ? tx.amount + (tx.fee ?? 0) - (tx.repaid ?? 0) : tx.amount - (tx.paybackApplied ?? 0);
}

/** Every id this transaction answers to: its own and those of any duplicate messages merged into it. */
/** Money out with no bucket yet and no decision to leave it without one. */
export const isUnsorted = (t: Pick<Transaction, 'direction' | 'isInternal' | 'bucket' | 'noBucket'>): boolean => t.direction === 'DEBIT' && !t.isInternal && !t.bucket && !t.noBucket;

export const idsOf = (tx: Pick<Transaction, 'id' | 'alsoIds'>): string[] => [tx.id, ...(tx.alsoIds ?? [])];
