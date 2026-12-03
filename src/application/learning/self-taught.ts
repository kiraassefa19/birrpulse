import { ParsedTransaction, RawSms } from '@/domain/transaction';
import { learnSender, SenderModel } from './learn';
import { parseWithModel } from './parse-learned';
import { moneySlots } from './slots';

interface Cached {
  key: string;
  model: SenderModel | undefined;
}

/** Learning reads every message of a sender, so remember the result until that sender's messages change. */
const cache = new Map<string, Cached>();

const MIN_UNREAD = 3;

/** The model for one sender, learned from all its messages and reused until they change. */
export function modelFor(sender: string, messages: readonly RawSms[]): SenderModel | undefined {
  const last = messages[messages.length - 1];
  const key = `${messages.length}:${messages[0]?.id}:${last?.id}:${last?.receivedAt.getTime()}`;
  const hit = cache.get(sender);
  if (hit && hit.key === key) return hit.model;
  const model = learnSender(sender, messages);
  cache.set(sender, { key, model });
  return model;
}

export const forgetLearning = (): void => cache.clear();

/**
 * Reads the messages the built-in parsers could not, using what the app learns about each sender from all of that
 * sender's messages. Only senders with several unreadable money messages are studied, and only when the learned
 * balance arithmetic backs the reading up.
 */
export function readWithLearning(
  messages: readonly RawSms[],
  unread: readonly RawSms[],
  providerFor: (sender: string) => string | undefined,
): { parsed: Map<string, ParsedTransaction>; learnedSenders: string[] } {
  const parsed = new Map<string, ParsedTransaction>();
  const learnedSenders: string[] = [];

  const unreadBySender = new Map<string, RawSms[]>();
  for (const m of unread) {
    if (moneySlots(m.body).length < 2) continue; // a transaction states an amount and a balance
    unreadBySender.set(m.sender, [...(unreadBySender.get(m.sender) ?? []), m]);
  }

  for (const [sender, list] of unreadBySender) {
    const provider = providerFor(sender);
    if (!provider || list.length < MIN_UNREAD) continue;
    const all = messages.filter((m) => m.sender === sender);
    const model = modelFor(sender, all);
    if (!model) continue;
    let read = 0;
    for (const sms of list) {
      const tx = parseWithModel(model, provider, sms);
      if (tx) {
        parsed.set(sms.id, { ...tx, source: 'learned' });
        read++;
      }
    }
    if (read > 0) learnedSenders.push(sender);
  }
  return { parsed, learnedSenders };
}
