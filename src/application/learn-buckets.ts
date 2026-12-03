import { BucketConfig, BucketId } from '@/domain/budget';
import { idsOf, Transaction } from '@/domain/transaction';
import { BucketRules, counterpartyKey, keywordScore, NO_BUCKET } from './categorization';
import type { Suggestion } from './suggestions';

/** Words that say nothing about what was bought, so they never become keywords. */
const STOP_WORDS = new Set(['bank', 'plc', 'share', 'company', 'trading', 'general', 'import', 'export', 'ethiopia', 'ethiopian', 'addis', 'ababa', 'branch', 'and', 'the', 'for', 'sc', 'llc', 'ltd', 'enterprise', 'service', 'services']);

const words = (key: string): string[] => key.split(/[^\p{L}\p{N}+]+/u).filter((w) => w.length >= 4 && /\p{L}/u.test(w) && !STOP_WORDS.has(w));

const exists = (id: BucketId, buckets: readonly BucketConfig[]) => buckets.some((b) => b.id === id);

/**
 * "Always put Abel Cafe in Eating out?": a payee the user has sorted by hand, one payment at a time, at least twice and
 * always into the same bucket, without making it a rule for every payment to them yet.
 */
export function suggestPayeeRules(txs: readonly Transaction[], rules: BucketRules, buckets: readonly BucketConfig[], dismissed: readonly string[]): Suggestion[] {
  const groups = new Map<string, { name: string; choices: Set<BucketId>; count: number }>();
  for (const t of txs) {
    const key = counterpartyKey(t.counterparty);
    if (!key || t.direction !== 'DEBIT' || t.isInternal || rules.byCounterparty[key]) continue;
    const choice = idsOf(t).map((id) => rules.byTx[id]).find(Boolean);
    if (!choice || !exists(choice, buckets)) continue;
    const g = groups.get(key) ?? { name: t.counterparty!.trim(), choices: new Set<BucketId>(), count: 0 };
    g.choices.add(choice);
    g.count += 1;
    groups.set(key, g);
  }
  const out: Extract<Suggestion, { kind: 'learnPayee' }>[] = [];
  for (const [key, g] of groups) {
    const bucketId = [...g.choices][0]!;
    const id = `learn:payee:${key}:${bucketId}`;
    if (g.count < 2 || g.choices.size !== 1 || dismissed.includes(id)) continue;
    out.push({ kind: 'learnPayee', id, payee: g.name, payeeKey: key, bucketId, bucketLabel: buckets.find((b) => b.id === bucketId)!.label, count: g.count });
  }
  return out.sort((a, b) => b.count - a.count);
}

/**
 * "Add 'shoa' as a Groceries keyword?": a word shared by two or more different payees the user filed into the same
 * bucket, used by no payee they filed elsewhere, and not already caught by a keyword. With it, new branches of the same
 * shop are sorted on their own. Words of the user's own name are left out.
 */
export function suggestKeywords(txs: readonly Transaction[], rules: BucketRules, buckets: readonly BucketConfig[], dismissed: readonly string[], ownName = ''): Suggestion[] {
  // Every payee the user placed by hand, and where.
  const placed = new Map<string, BucketId>(Object.entries(rules.byCounterparty).filter(([, b]) => b !== NO_BUCKET));
  for (const t of txs) {
    const key = counterpartyKey(t.counterparty);
    const choice = idsOf(t).map((id) => rules.byTx[id]).find(Boolean);
    if (key && choice && choice !== NO_BUCKET && !placed.has(key)) placed.set(key, choice);
  }
  const own = new Set(words(ownName.toLowerCase()));
  const byWord = new Map<string, { buckets: Set<BucketId>; payees: Set<string> }>();
  for (const [key, bucketId] of placed) {
    if (!exists(bucketId, buckets)) continue;
    for (const w of new Set(words(key))) {
      const entry = byWord.get(w) ?? { buckets: new Set<BucketId>(), payees: new Set<string>() };
      entry.buckets.add(bucketId);
      entry.payees.add(key);
      byWord.set(w, entry);
    }
  }
  const known = (w: string) => buckets.some((b) => b.keywords.some((k) => keywordScore(w, k) > 0));
  const out: Suggestion[] = [];
  for (const [word, e] of byWord) {
    const bucketId = [...e.buckets][0]!;
    const id = `learn:keyword:${word}`;
    if (e.buckets.size !== 1 || e.payees.size < 2 || own.has(word) || known(word) || dismissed.includes(id)) continue;
    out.push({ kind: 'learnKeyword', id, keyword: word, bucketId, bucketLabel: buckets.find((b) => b.id === bucketId)!.label, payees: [...e.payees] });
  }
  return out;
}

/** Adds a keyword to one bucket, leaving the rest alone. */
export const addKeyword = (buckets: readonly BucketConfig[], bucketId: BucketId, keyword: string): BucketConfig[] =>
  buckets.map((b) => (b.id === bucketId && !b.keywords.includes(keyword) ? { ...b, keywords: [...b.keywords, keyword] } : b));
