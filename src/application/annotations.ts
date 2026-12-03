import { BucketId } from '@/domain/budget';
import { idsOf, Transaction } from '@/domain/transaction';
import { assignBucket, BucketRules } from './categorization';

/**
 * A note and tags the user wrote on a payment ("for mum", "wedding", #work). Kept with the other sorting choices, by the
 * payment's id, so they survive a re-read of the messages and follow a payment that was merged with a duplicate.
 */
export interface Annotation {
  note?: string;
  tags?: string[];
  /** A receipt photo, by file name. */
  photo?: string;
}

export const MAX_NOTE = 200;
export const MAX_TAG = 24;
export const MAX_TAGS = 8;

/** "#Wedding " becomes "wedding": one word or short phrase, no hash, no commas, lower case so "Work" and "work" are one tag. */
export function normalizeTag(raw: string): string {
  return raw.replace(/^[#\s]+/, '').replace(/[,;]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, MAX_TAG).trim();
}

/** Splits what was typed ("wedding, mum #gift") into clean, distinct tags, at most MAX_TAGS. */
export function parseTags(text: string): string[] {
  return [...new Set(text.split(/[,;\n]|\s#/).map(normalizeTag).filter(Boolean))].slice(0, MAX_TAGS);
}

/** The file name a receipt photo is saved under: the payment's id with unsafe characters removed, and the time. */
export const receiptFileName = (txId: string, at: number, ext: 'jpg' | 'png'): string => `${txId.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 60)}-${at}.${ext}`;

/** A file name that could only be a receipt kept by this app: no folders, no odd characters. */
const goodPhoto = (p: unknown): p is string => typeof p === 'string' && /^[A-Za-z0-9._-]{1,120}$/.test(p) && !p.includes('..');

const clean = (a: Annotation | undefined): Annotation | undefined => {
  const note = a?.note?.trim().slice(0, MAX_NOTE);
  const tags = [...new Set((a?.tags ?? []).map(normalizeTag).filter(Boolean))].slice(0, MAX_TAGS);
  const photo = goodPhoto(a?.photo) ? a!.photo : undefined;
  return note || tags.length > 0 || photo ? { ...(note ? { note } : {}), ...(tags.length > 0 ? { tags } : {}), ...(photo ? { photo } : {}) } : undefined;
};

/** The annotation a payment has, looked up under any id it answers to. */
export const annotationOf = (rules: Pick<BucketRules, 'notes'>, tx: Pick<Transaction, 'id' | 'alsoIds'>): Annotation | undefined => {
  for (const id of idsOf(tx)) if (rules.notes?.[id]) return rules.notes[id];
  return undefined;
};

/** Changes a payment's note and/or tags. `null` clears the note; an empty list clears the tags. Nothing left means nothing stored. */
export function annotate(rules: BucketRules, tx: Pick<Transaction, 'id' | 'alsoIds'>, change: { note?: string | null; tags?: readonly string[]; photo?: string | null }): BucketRules {
  const current = annotationOf(rules, tx);
  const next = clean({
    note: change.note === undefined ? current?.note : change.note ?? undefined,
    tags: change.tags === undefined ? current?.tags : [...change.tags],
    photo: change.photo === undefined ? current?.photo : change.photo ?? undefined,
  });
  const notes = { ...(rules.notes ?? {}) };
  for (const id of idsOf(tx)) delete notes[id];
  if (next) notes[tx.id] = next;
  return { ...rules, notes };
}

export const addTag = (rules: BucketRules, tx: Pick<Transaction, 'id' | 'alsoIds'>, tag: string): BucketRules => annotate(rules, tx, { tags: [...(annotationOf(rules, tx)?.tags ?? []), tag] });
export const removeTag = (rules: BucketRules, tx: Pick<Transaction, 'id' | 'alsoIds'>, tag: string): BucketRules => annotate(rules, tx, { tags: (annotationOf(rules, tx)?.tags ?? []).filter((t) => t !== normalizeTag(tag)) });

/** Puts every saved note and tag onto its payment. */
export function applyAnnotations<T extends Transaction>(txs: readonly T[], rules: Pick<BucketRules, 'notes'>): T[] {
  if (!rules.notes || Object.keys(rules.notes).length === 0) return [...txs];
  return txs.map((t) => {
    const a = annotationOf(rules, t);
    return a ? { ...t, note: a.note, tags: a.tags, photo: a.photo } : t;
  });
}

/** The tags used most, as quick picks when tagging, most used first. */
export function recentTags(txs: readonly Pick<Transaction, 'tags'>[], limit = 8): string[] {
  const count = new Map<string, number>();
  for (const t of txs) for (const tag of t.tags ?? []) count.set(tag, (count.get(tag) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([tag]) => tag);
}

/** Does a search match this payment's note or one of its tags? "#wedding" and "wedding" both find the tag. */
export function matchesAnnotation(tx: Pick<Transaction, 'note' | 'tags'>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  const bare = normalizeTag(q);
  return !!tx.note?.toLowerCase().includes(q) || (!!bare && (tx.tags ?? []).some((t) => t.includes(bare)));
}

/** Puts several payments in one bucket in a single step, each on its own (not for every payment to the same name). */
export function assignMany(rules: BucketRules, txs: readonly Pick<Transaction, 'id' | 'counterparty' | 'alsoIds'>[], bucket: BucketId | null): BucketRules {
  return txs.reduce((r, tx) => assignBucket(r, tx, bucket, false), rules);
}

/** Keeps only well-formed annotations, so a damaged file can never break reading the rules. */
export function sanitizeAnnotations(raw: unknown): Record<string, Annotation> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, Annotation> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>).slice(-5000)) {
    const v = value as Partial<Annotation> | null;
    const a = clean({ note: typeof v?.note === 'string' ? v.note : undefined, tags: Array.isArray(v?.tags) ? v!.tags!.filter((t): t is string => typeof t === 'string') : undefined, photo: v?.photo });
    if (a && id.length > 0 && id.length <= 80) out[id] = a;
  }
  return out;
}
