import { RawSms } from '@/domain/transaction';
import { moneySlots } from './slots';
import { fixedWords, matchShape, shapeOf } from './skeleton';

/** What was learned about one message template of one sender. */
export interface ClusterModel {
  key: string;
  /** How many messages had this shape. */
  count: number;
  /** Which money number (by order of appearance) is the amount. */
  amountSlot: number;
  /** Which money number is the balance after the transaction; -1 when the message states none. */
  balanceSlot: number;
  /** Numbers between the amount and the total that are charges. */
  feeSlots: number[];
  direction: 'CREDIT' | 'DEBIT';
  /** The word that comes right before the person or shop name, if one was found. */
  nameAnchor?: string;
  /** How many balance checks agreed with this reading. */
  support: number;
}

export interface SenderModel {
  sender: string;
  fixed: string[];
  clusters: ClusterModel[];
  learnedFrom: number;
}

export const MIN_MESSAGES = 8;
const MIN_CLUSTER = 3;
const MIN_SUPPORT = 3;
const MIN_SHARE = 0.6;

const winner = (counts: Map<string, number>): [string, number] | undefined => {
  let best: [string, number] | undefined;
  for (const [key, n] of counts) {
    // Ties go to the earlier key, which prefers the first of several identical amounts.
    if (!best || n > best[1] || (n === best[1] && key < best[0])) best = [key, n];
  }
  return best;
};

/**
 * Teaches itself one sender's message formats from nothing but the messages. Every bank message reports the balance
 * after the transaction, so for two messages in a row, "new balance minus old balance" must equal the amount (money
 * in) or minus the amount (money out). Trying every pair of numbers against that rule reveals which number is the
 * amount, which is the balance and which direction the template means, in any language.
 */
export function learnSender(sender: string, messages: readonly RawSms[]): SenderModel | undefined {
  if (messages.length < MIN_MESSAGES) return undefined;
  const ordered = [...messages].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  const fixed = fixedWords(ordered.map((m) => m.body));
  const shapes = ordered.map((m) => shapeOf(m.body, fixed));
  const slots = ordered.map((m) => moneySlots(m.body).map((s) => s.value));

  // A payee who appears often looks like fixed wording and splits one template in two. Templates that differ only
  // in a name slot are the same template, so fold them into the version that has the w.
  const patterns = [...new Set(shapes.map((s) => s.key))].filter((k) => k.split(' ').includes('w'));
  for (const shape of shapes) {
    if (shape.key.split(' ').includes('w')) continue;
    const host = patterns.find((p) => matchShape(p.split(' '), shape.raw) !== null);
    if (host) shape.key = host;
  }

  const sizes = new Map<string, number>();
  for (const s of shapes) sizes.set(s.key, (sizes.get(s.key) ?? 0) + 1);

  // Votes per template: "(amount slot, balance slot, direction)".
  const votes = new Map<string, Map<string, number>>();
  const checked = new Map<string, number>();
  for (let i = 1; i < ordered.length; i++) {
    const key = shapes[i]!.key;
    if ((sizes.get(key) ?? 0) < MIN_CLUSTER) continue;
    const now = slots[i]!;
    const before = slots[i - 1]!;
    if (now.length < 2 || before.length < 1) continue;
    checked.set(key, (checked.get(key) ?? 0) + 1);

    const seen = new Set<string>();
    for (let a = 0; a < now.length; a++) {
      for (let b = 0; b < now.length; b++) {
        if (a === b || now[a]! <= 0) continue;
        for (const prev of before) {
          const delta = now[b]! - prev;
          const direction = delta === now[a] ? 'CREDIT' : delta === -now[a]! ? 'DEBIT' : undefined;
          if (!direction) continue;
          const vote = `${a}|${b}|${direction}`;
          if (seen.has(vote)) break; // one vote per message, however many earlier numbers fit
          seen.add(vote);
          const bucket = votes.get(key) ?? new Map<string, number>();
          bucket.set(vote, (bucket.get(vote) ?? 0) + 1);
          votes.set(key, bucket);
          break;
        }
      }
    }
  }

  const clusters: ClusterModel[] = [];
  for (const [key, bucket] of votes) {
    const best = winner(bucket);
    if (!best) continue;
    const [vote, support] = best;
    if (support < MIN_SUPPORT || support / (checked.get(key) ?? 1) < MIN_SHARE) continue;
    const [aText, bText, direction] = vote.split('|') as [string, string, 'CREDIT' | 'DEBIT'];
    let amountSlot = Number(aText);
    const balanceSlot = Number(bText);

    // "Amount 1000.00, charge 5.00, VAT 0.75, total 1005.75": the number that matched is the total, the first one is the amount.
    let feeSlots: number[] = [];
    const members = shapes.map((s, i) => (s.key === key ? i : -1)).filter((i) => i >= 0);
    if (direction === 'DEBIT' && amountSlot > 0) {
      const explained = members.filter((i) => {
        const v = slots[i]!;
        const rest = v.slice(1, amountSlot).reduce((s, x) => s + x, 0);
        return v[0]! + rest === v[amountSlot];
      });
      if (explained.length / members.length >= MIN_SHARE) {
        feeSlots = Array.from({ length: amountSlot - 1 }, (_, k) => k + 1);
        amountSlot = 0;
      }
    }

    // The word that usually sits right before a name, found from the rare-word runs in this template.
    const anchors = new Map<string, number>();
    const pattern = key.split(' ');
    for (const i of members) {
      if (!pattern.includes('w')) break;
      const span = matchShape(pattern, shapes[i]!.raw)?.[0];
      if (!span) continue;
      const anchor = span.from > 0 ? shapes[i]!.tokens[span.from - 1]!.text.toLowerCase() : '';
      anchors.set(anchor, (anchors.get(anchor) ?? 0) + 1);
    }
    const topAnchor = winner(anchors);
    const nameAnchor = topAnchor && topAnchor[1] / members.length >= MIN_SHARE ? topAnchor[0] : undefined;

    clusters.push({ key, count: sizes.get(key) ?? 0, amountSlot, balanceSlot, feeSlots, direction, nameAnchor, support });
  }

  return clusters.length > 0 ? { sender, fixed: [...fixed], clusters, learnedFrom: ordered.length } : undefined;
}
