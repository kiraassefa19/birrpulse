import { ProviderConfig, senderMatches } from '@/domain/providers';
import { RawSms } from '@/domain/transaction';
import { moneySlots } from './learning/slots';
import { isNotice } from './notices';

export interface DiscoveredSender {
  sender: string;
  /** Messages that look like money movements. */
  count: number;
  /** A recent example, so the user can recognise the bank. */
  sample: string;
}

const HAS_MONEY = /(?:ETB|Birr|Br\.?|ብር)\s*\d|\d\s*(?:ETB|Birr|Br\b|ብር)/i;
const HAS_MOVEMENT = /\b(debited|debit|credited|credit|withdrawn|withdrawal|deposited|deposit|received|transferred|transfer|paid|payment|purchase)\b/i;

/**
 * A message that moves money: by its English wording, or in any language by the shape every bank message has, an
 * amount and the balance after it (two money numbers). One-time codes and promotions never state a balance.
 */
export const looksLikeTransaction = (body: string): boolean =>
  !isNotice(body) && ((HAS_MONEY.test(body) && HAS_MOVEMENT.test(body)) || moneySlots(body).length >= 2);

/**
 * Finds senders in the inbox that send money-movement messages but aren't configured yet,
 * most active first. This is how the app learns a bank's real sender name without guessing.
 */
export function discoverSenders(messages: readonly RawSms[], providers: readonly ProviderConfig[]): DiscoveredSender[] {
  const known = providers.flatMap((p) => p.senders);
  const groups = new Map<string, { count: number; sample: RawSms }>();

  for (const m of messages) {
    if (!m.sender || senderMatches(m.sender, known) || !looksLikeTransaction(m.body)) continue;
    const g = groups.get(m.sender);
    if (!g) groups.set(m.sender, { count: 1, sample: m });
    else {
      g.count++;
      if (m.receivedAt > g.sample.receivedAt) g.sample = m;
    }
  }

  return [...groups]
    .map(([sender, g]) => ({ sender, count: g.count, sample: g.sample.body.replace(/\s+/g, ' ').slice(0, 160) }))
    .sort((a, b) => b.count - a.count);
}
