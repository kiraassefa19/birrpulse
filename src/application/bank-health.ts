import { ProviderConfig, senderMatches } from '@/domain/providers';
import { RawSms, Transaction } from '@/domain/transaction';
import { looksLikeTransaction } from './discover-senders';
import { isNotice } from './notices';

export interface BankHealth {
  providerId: string;
  label: string;
  /** Messages from this bank that look like money moving. */
  moneyMessages: number;
  /** How many of those were read as transactions. */
  understood: number;
  /** Messages skipped on purpose: codes, security warnings, loan notices and promotions. They do not count against the bank. */
  notices: number;
  /** understood / moneyMessages, 1 when there is nothing to read. */
  rate: number;
  /** Of the understood ones, how many the app taught itself rather than a built-in parser. */
  learned: number;
}

/**
 * How well each bank is understood: of its messages that are payment alerts, how many were read. `readIds` are the
 * messages that became transactions (including ones merged into another as duplicates). A message counts as a payment
 * alert when it was read, or looks like money moving and is not a known non-payment (code, warning, promotion).
 * A low rate means the bank uses wording the app has not met, which is the cue to share samples.
 */
export function bankHealth(
  messages: readonly RawSms[],
  readIds: ReadonlySet<string>,
  txs: readonly Transaction[],
  providers: readonly ProviderConfig[],
): BankHealth[] {
  return providers
    .filter((p) => p.enabled)
    .map((p) => {
      const mine = messages.filter((m) => senderMatches(m.sender, p.senders));
      const read = mine.filter((m) => readIds.has(m.id));
      const unread = mine.filter((m) => !readIds.has(m.id));
      const notices = unread.filter((m) => isNotice(m.body)).length;
      const missed = unread.filter((m) => looksLikeTransaction(m.body)).length;
      const money = read.length + missed;
      return {
        providerId: p.id,
        label: p.label,
        moneyMessages: money,
        understood: read.length,
        notices,
        rate: money === 0 ? 1 : read.length / money,
        learned: txs.filter((t) => t.provider === p.id && t.source === 'learned').length,
      };
    })
    .filter((h) => h.moneyMessages > 0 || h.notices > 0);
}

export interface HealthSummary {
  moneyMessages: number;
  understood: number;
  /** Share of payment messages read, 1 when there is nothing to read. */
  rate: number;
  notices: number;
  /** Banks reading below 80%, worst first. */
  attention: BankHealth[];
}

/** One figure for how well all the active banks are read, and which ones need a look. */
export function summarizeHealth(banks: readonly BankHealth[]): HealthSummary {
  const moneyMessages = banks.reduce((s, b) => s + b.moneyMessages, 0);
  const understood = banks.reduce((s, b) => s + b.understood, 0);
  return {
    moneyMessages,
    understood,
    rate: moneyMessages === 0 ? 1 : understood / moneyMessages,
    notices: banks.reduce((s, b) => s + b.notices, 0),
    attention: banks.filter((b) => b.moneyMessages > 0 && b.rate < 0.8).sort((a, b) => a.rate - b.rate),
  };
}
