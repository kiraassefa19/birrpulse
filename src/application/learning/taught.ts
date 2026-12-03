import { ParsedTransaction, RawSms } from '@/domain/transaction';
import { extractRecipient } from '@/infrastructure/parsers/shared';
import { ClusterModel, SenderModel } from './learn';
import { parseWithModel } from './parse-learned';
import { MoneySlot, moneySlots } from './slots';
import { matchShape, shapeOf, tokenize } from './skeleton';

/**
 * A message the user showed the app and explained: which number is the amount, the balance and the charges, whether
 * money came in or went out, and who it was to or from. One sample teaches one message template of one bank; samples
 * of the same bank add up, so a bank with several message layouts is taught one layout at a time.
 */
export interface TaughtSample {
  id: string;
  /** The bank (provider id) it is for. */
  provider: string;
  body: string;
  direction: 'CREDIT' | 'DEBIT';
  /** Which money number (by order of appearance, counting from 0) is the amount. */
  amountSlot: number;
  /** Which money number is the balance after the payment; absent when the message states none. */
  balanceSlot?: number;
  /** Money numbers that are charges or taxes on top of the amount. */
  feeSlots: number[];
  /** The person or shop, exactly as written in the message; absent when the message names nobody. */
  name?: string;
  taughtAt: number;
}

export const MAX_TAUGHT = 80;

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Why a sample cannot be used, or null when it is fine. Said in words a person can act on. */
export function checkSample(s: Pick<TaughtSample, 'body' | 'amountSlot' | 'balanceSlot' | 'feeSlots' | 'direction' | 'name'>): string | null {
  const slots = moneySlots(s.body);
  if (slots.length === 0) return 'No amount was found in this message.';
  const used = [s.amountSlot, ...(s.balanceSlot === undefined ? [] : [s.balanceSlot]), ...s.feeSlots];
  if (used.some((i) => !Number.isInteger(i) || i < 0 || i >= slots.length)) return 'One of the numbers you picked is not in the message.';
  if (new Set(used).size !== used.length) return 'A number can only be one thing: the amount, the balance or a charge.';
  if (slots[s.amountSlot]!.value <= 0) return 'The amount must be more than zero.';
  if (s.name && locateName(s.body, s.name) === null) return 'The name you typed is not in the message. Copy it exactly as it is written.';
  return null;
}

/** The token range of a name typed by the user, found case-insensitively among the message's words. */
export function locateName(body: string, name: string): { from: number; to: number } | null {
  const wanted = norm(name).toLowerCase().split(' ').filter(Boolean);
  if (wanted.length === 0) return null;
  const tokens = tokenize(body);
  for (let i = 0; i + wanted.length <= tokens.length; i++) {
    if (wanted.every((w, k) => tokens[i + k]!.text.toLowerCase() === w)) return { from: i, to: i + wanted.length - 1 };
  }
  return null;
}

const FEE_WORDS = /(charge|charges|fee|fees|vat|tax|commission|edrrf|drrf|levy)[^\d]{0,24}$/i;
const BALANCE_WORDS = /(bal(?:ance)?|ቀሪ)[^\d]{0,36}$/i;
const DEBIT = /\b(debited|debit|withdrawn|withdrawal|paid|payment|purchase|purchased|sent|transferred|transfer|cash out|charged)\b/i;
const CREDIT = /\b(credited|credit|received|deposited|deposit|cash in|salary)\b/i;

/**
 * A first reading of a message, to save the person from filling everything in: the balance is the number after the
 * word "balance", charges follow words like "charge" or "VAT", the amount is the first number that is neither, the
 * direction comes from words such as "credited" or "debited", and the name from the usual "to NAME" / "from NAME" shapes.
 * It is only a suggestion; the person confirms or corrects it.
 */
export function guessSample(body: string): { amountSlot: number; balanceSlot?: number; feeSlots: number[]; direction?: 'CREDIT' | 'DEBIT'; name?: string } {
  const slots = moneySlots(body);
  const before = (s: MoneySlot) => body.slice(Math.max(0, s.start - 40), s.start);
  let balanceSlot: number | undefined;
  const feeSlots: number[] = [];
  slots.forEach((s, i) => {
    if (BALANCE_WORDS.test(before(s))) balanceSlot = i;
    else if (FEE_WORDS.test(before(s))) feeSlots.push(i);
  });
  const amountSlot = slots.findIndex((_, i) => i !== balanceSlot && !feeSlots.includes(i));
  const d = DEBIT.exec(body)?.index;
  const c = CREDIT.exec(body)?.index;
  const direction = d === undefined && c === undefined ? undefined : c === undefined ? 'DEBIT' : d === undefined ? 'CREDIT' : d < c ? 'DEBIT' : 'CREDIT';
  const name = direction ? extractRecipient(body, direction).name : undefined;
  return { amountSlot: Math.max(amountSlot, 0), balanceSlot, feeSlots, direction, name: name && locateName(body, name) ? name : undefined };
}

/**
 * The model a bank's taught samples add up to, in the same shape the app's self-learning uses, so reading a message
 * is one code path. The words around the name of each sample are fixed wording; the name itself is a slot, so the
 * same layout with a different person or shop is recognised.
 */
export function modelFromSamples(provider: string, samples: readonly TaughtSample[]): SenderModel | undefined {
  const mine = samples.filter((s) => s.provider === provider);
  if (mine.length === 0) return undefined;

  const spans = mine.map((s) => (s.name ? locateName(s.body, s.name) : null));
  // Everything written in a sample is fixed wording, except the words of the name the person pointed out.
  const fixed = new Set<string>();
  mine.forEach((s, i) => {
    tokenize(s.body).forEach((t, k) => {
      const inName = spans[i] && k >= spans[i]!.from && k <= spans[i]!.to;
      if (t.kind === 'word' && !inName) fixed.add(t.text.toLowerCase());
    });
  });
  // A name word that is also ordinary wording elsewhere would stop being a slot; take such words out of the fixed set only for the name spans.
  mine.forEach((s, i) => {
    if (!spans[i]) return;
    const tokens = tokenize(s.body);
    for (let k = spans[i]!.from; k <= spans[i]!.to; k++) {
      const w = tokens[k]!.text.toLowerCase();
      const elsewhere = tokens.some((t, j) => (j < spans[i]!.from || j > spans[i]!.to) && t.text.toLowerCase() === w);
      if (!elsewhere) fixed.delete(w);
    }
  });

  const clusters: ClusterModel[] = [];
  mine.forEach((s, i) => {
    const shape = shapeOf(s.body, fixed);
    if (clusters.some((c) => c.key === shape.key)) return;
    const tokens = shape.tokens;
    // The word right before the name tells a name from other unfamiliar words; a number or a mark before it varies, so it cannot.
    const before = spans[i] && spans[i]!.from > 0 ? tokens[spans[i]!.from - 1]! : undefined;
    const nameAnchor = before?.kind === 'word' ? before.text.toLowerCase() : undefined;
    clusters.push({
      key: shape.key,
      count: mine.filter((m) => shapeOf(m.body, fixed).key === shape.key).length,
      amountSlot: s.amountSlot,
      balanceSlot: s.balanceSlot ?? -1,
      feeSlots: [...s.feeSlots],
      direction: s.direction,
      nameAnchor,
      support: 100,
    });
  });
  return { sender: provider, fixed: [...fixed], clusters, learnedFrom: mine.length };
}

/** How the app would read a message with what it has been taught, for showing the person before they save. */
export function previewSample(sample: TaughtSample, others: readonly TaughtSample[] = []): ParsedTransaction | null {
  const model = modelFromSamples(sample.provider, [...others.filter((o) => o.id !== sample.id), sample]);
  return model ? parseWithModel(model, sample.provider, { id: 'preview', sender: sample.provider, body: sample.body, receivedAt: new Date() }) : null;
}

/**
 * Reads the messages the built-in parsers could not, with what the person taught. Only messages from a bank that has
 * taught samples are tried, and only the message layouts they showed (or the same layout with another name).
 */
export function readWithTaught(
  unread: readonly RawSms[],
  samples: readonly TaughtSample[],
  providerFor: (sender: string) => string | undefined,
): { parsed: Map<string, ParsedTransaction>; providers: string[] } {
  const parsed = new Map<string, ParsedTransaction>();
  const providers = new Set<string>();
  if (samples.length === 0) return { parsed, providers: [] };
  const models = new Map<string, SenderModel | undefined>();
  for (const sms of unread) {
    const provider = providerFor(sms.sender);
    if (!provider) continue;
    if (!models.has(provider)) models.set(provider, modelFromSamples(provider, samples));
    const model = models.get(provider);
    if (!model) continue;
    const tx = parseWithModel(model, provider, sms);
    if (tx) {
      parsed.set(sms.id, { ...tx, source: 'taught' });
      providers.add(provider);
    }
  }
  return { parsed, providers: [...providers] };
}

/** Whether two samples teach the same template, so the second adds nothing new. */
export function sameTemplate(a: TaughtSample, b: TaughtSample): boolean {
  if (a.provider !== b.provider) return false;
  const model = modelFromSamples(a.provider, [a]);
  const shape = model ? shapeOf(b.body, new Set(model.fixed)) : undefined;
  return !!model && !!shape && (model.clusters[0]!.key === shape.key || matchShape(model.clusters[0]!.key.split(' '), shape.raw) !== null);
}
