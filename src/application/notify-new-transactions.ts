import { formatEtb, Santim } from '@/domain/money';
import { isUnsorted, netAmount, Transaction } from '@/domain/transaction';
import { NotificationLedgerStore, Notifier } from './ports';

const MAX_REMEMBERED = 1000;
/** Beyond this many at once (e.g. phone was off), send one summary instead of a burst. */
const MAX_INDIVIDUAL = 3;
/** Older transactions that turn up (a longer sync window, restored history) are recorded but never announced. */
const MAX_ANNOUNCE_AGE_MS = 2 * 24 * 60 * 60 * 1000;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function describeForNotification(tx: Transaction, bucketLabel?: string, equbName?: string): { title: string; body: string } {
  // An equb is its own kind of money: the pot coming back is not income, and a contribution is not spending.
  if (tx.equbPayout) return { title: `Equb payout received: ${formatEtb(tx.amount)}`, body: `${equbName ?? tx.counterparty ?? 'Your equb'} paid you your turn. It is your own savings coming back, not income.` };
  if (tx.direction === 'DEBIT' && tx.equb) return { title: `Equb contribution: ${formatEtb(tx.amount)}`, body: `${capitalize(tx.counterparty ? `to ${tx.counterparty}` : 'payment')}${equbName ? ` · ${equbName}` : ''}. Counted as savings.` };
  const preposition = tx.direction === 'CREDIT' ? 'from' : 'to';
  const who = tx.counterparty ? `${preposition} ${tx.counterparty}` : tx.direction === 'CREDIT' ? 'money received' : 'payment';
  if (tx.direction === 'CREDIT') return { title: `Received ${formatEtb(tx.amount)}`, body: `${capitalize(who)}. Tap to review, or link it as a payback.` };
  return {
    title: `Spent ${formatEtb(tx.amount)}`,
    body: bucketLabel ? `${capitalize(who)} · filed under ${bucketLabel}. Tap to change.` : `${capitalize(who)}. Tap to choose a bucket.`,
  };
}

/**
 * Notifies about transactions not seen before. The first run only records the existing
 * history (so installing the app never produces a flood). Internal transfers stay silent.
 * Returns the transactions that were announced.
 */
export async function notifyNewTransactions(
  txs: readonly Transaction[],
  ledger: NotificationLedgerStore,
  notifier: Notifier,
  bucketLabel: (id?: string) => string | undefined = () => undefined,
  now: Date = new Date(),
  equbName: (id?: string) => string | undefined = () => undefined,
  options: { largeAbove?: Santim; largeNotifier?: Notifier } = {},
): Promise<Transaction[]> {
  const state = await ledger.load();
  const known = new Set(state.ids);
  const fresh = txs.filter((t) => !known.has(t.id));

  const announce = state.initialized
    ? fresh.filter((t) => !t.isInternal && now.getTime() - t.occurredAt.getTime() <= MAX_ANNOUNCE_AGE_MS).sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())
    : [];

  // A payment over the user's limit is always worth a line of its own, even when ordinary payment alerts are off.
  const limit = options.largeAbove ?? 0;
  const large = limit > 0 ? announce.filter((t) => t.direction === 'DEBIT' && netAmount(t) >= limit) : [];
  for (const t of large) {
    await (options.largeNotifier ?? notifier).notify({ title: `Large payment: ${formatEtb(netAmount(t))}`, body: describeForNotification(t, bucketLabel(t.bucket), equbName(t.equb)).body, txId: t.id });
  }
  const rest = large.length > 0 ? announce.filter((t) => !large.includes(t)) : announce;

  if (rest.length > MAX_INDIVIDUAL) {
    const unsorted = rest.filter(isUnsorted).length;
    await notifier.notify({
      title: `${rest.length} new transactions`,
      body: unsorted > 0 ? `${unsorted} need a bucket. Tap to review.` : 'Tap to review them.',
    });
  } else {
    for (const t of rest) {
      await notifier.notify({ ...describeForNotification(t, bucketLabel(t.bucket), equbName(t.equb)), txId: t.id });
    }
  }

  if (fresh.length > 0 || !state.initialized) {
    await ledger.save({ initialized: true, ids: [...state.ids, ...fresh.map((t) => t.id)].slice(-MAX_REMEMBERED) });
  }
  return announce;
}
