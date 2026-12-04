import { formatEtb } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { bucketParts } from '../splits';
import { txRole } from '../transaction-labels';
import { Explanation, Point } from './types';

export interface ExplainContext {
  /** The label of a bucket, or undefined when it no longer exists. */
  bucketLabel: (id: string) => string | undefined;
  /** The user chose this payment's bucket (or its payee's) by hand. */
  isManualBucket: (tx: Transaction) => boolean;
}

const word = (s: string) => s.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** Why this payment is shown the way it is, in everyday words: how the message was read and how it is counted. */
export function explainTransaction(tx: Transaction, ctx: ExplainContext): Explanation {
  const points: Point[] = [];
  const out = tx.direction === 'DEBIT';
  const from = tx.via?.trim() || word(tx.provider);

  points.push({ tone: 'info', text: `Read as ${out ? 'money out' : 'money in'} of ${formatEtb(tx.amount)}, from ${from}.` });
  if ((tx.duplicateCount ?? 1) > 1) points.push({ tone: 'good', text: `The same payment was reported ${tx.duplicateCount} times (a bank text and its app), so it is counted once.` });
  if (tx.fee) points.push({ tone: 'info', text: `Charges of ${formatEtb(tx.fee)} are added, so it cost you ${formatEtb(netAmount(tx))}.` });
  if (tx.balanceAfter !== undefined) points.push({ tone: 'info', text: `Your balance afterwards was ${formatEtb(tx.balanceAfter)}.` });
  if (tx.accountHint) points.push({ tone: 'info', text: `Account ${tx.accountHint}${tx.reference ? `, reference ${tx.reference}` : ''}.` });
  else if (tx.reference) points.push({ tone: 'info', text: `Reference ${tx.reference}.` });

  switch (txRole(tx)) {
    case 'EQUB_CONTRIBUTION':
      points.push({ tone: 'good', text: 'An equb contribution is saving, not spending, so it does not use up your daily money.' });
      break;
    case 'EQUB_PAYOUT':
      points.push({ tone: 'good', text: 'Your equb pot coming back is your own saving returning, not new income.' });
      break;
    case 'SAVINGS':
      points.push({ tone: 'good', text: 'Moved to your own savings, so it is not counted as spending.' });
      break;
    case 'OWN':
      points.push({ tone: 'info', text: 'A move between your own accounts. It is not spending or income.' });
      break;
    case 'LOAN':
      points.push({ tone: 'info', text: out ? 'Paying back a debt, so it lowers what you owe and is not spending.' : 'Borrowed money, kept as a debt you owe, not income.' });
      break;
    case 'LENT':
      points.push({ tone: 'info', text: out ? 'Money you lent. They owe you, so it is not spending.' : 'Money you lent coming back, so it is not income.' });
      break;
    case 'SALARY':
      points.push({ tone: 'good', text: 'Counted as your salary. It starts a new plan period.' });
      break;
    case 'PAYBACK':
      points.push({ tone: 'good', text: 'Someone paying you back. It reduces what you spent on the original payment.' });
      break;
    default:
      break;
  }
  if (out && (tx.repaid ?? 0) > 0) points.push({ tone: 'good', text: `${formatEtb(tx.repaid!)} was paid back, so your share is ${formatEtb(netAmount(tx))}.` });

  if (out && !tx.isInternal) {
    const parts = bucketParts(tx);
    const label = (id?: string) => (id ? ctx.bucketLabel(id) ?? word(id) : undefined);
    if (parts.length >= 2) {
      points.push({ tone: 'info', text: `Split between ${parts.map((p) => `${label(p.bucket) ?? 'no bucket'} ${formatEtb(p.amount)}`).join(' and ')}.` });
    } else if (tx.noBucket) {
      points.push({ tone: 'info', text: 'You chose to keep this out of every bucket.' });
    } else if (tx.bucket) {
      const name = label(tx.bucket)!;
      points.push(ctx.isManualBucket(tx)
        ? { tone: 'info', text: `You put it in ${name}.` }
        : { tone: 'info', text: `Filed in ${name} automatically, from who it went to or how much it was. Change it any time.` });
    } else if (txRole(tx) === 'EXPENSE') {
      points.push({ tone: 'warn', text: 'Not in a bucket yet. Pick one so your budget numbers stay accurate.' });
    }
  }

  const title = out ? (tx.counterparty ? `Paid ${tx.counterparty}` : 'Money out') : tx.counterparty ? `Received from ${tx.counterparty}` : 'Money in';
  return { title, points };
}
