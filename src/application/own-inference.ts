import { AccountConfig, parseVisibleNumber, matchesAccountNumber } from '@/domain/accounts';
import { ProviderConfig, senderMatches } from '@/domain/providers';
import { Transaction } from '@/domain/transaction';
import { isOwnName } from './own-name';

const normalize = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const nameKey = (name: string): string => name.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
const tokenCount = (name: string): number => name.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).length;

/**
 * Whether two partly hidden or complete account numbers can be the same account: wherever both show digits, they agree.
 * Needs at least four visible digits on each side, so a short tail like "****22" never links two accounts.
 */
export function numbersCompatible(a: string | undefined, b: string | undefined): boolean {
  const x = parseVisibleNumber(a);
  const y = parseVisibleNumber(b);
  if (!x || !y) return false;
  const visible = (v: typeof x) => (v.masked ? v.prefix.length + v.suffix.length : v.prefix.length);
  if (visible(x) < 4 || visible(y) < 4) return false;
  if (!x.masked) return matchesAccountNumber(b, x.prefix);
  if (!y.masked) return matchesAccountNumber(a, y.prefix);
  const prefixOk = x.prefix.startsWith(y.prefix) || y.prefix.startsWith(x.prefix);
  const suffixOk = x.suffix.endsWith(y.suffix) || y.suffix.endsWith(x.suffix);
  return prefixOk && suffixOk;
}

/** Does the bank named in a message ("Bank of Abyssinia") match one of the user's providers? Unknown banks don't rule anything out. */
const sameBank = (named: string | undefined, provider: ProviderConfig | undefined): boolean => {
  if (!named) return true;
  if (!provider) return false;
  return senderMatches(named, provider.senders) || normalize(named).includes(normalize(provider.label)) || normalize(provider.label).includes(normalize(named));
};

export interface OwnContext {
  providers: readonly ProviderConfig[];
  accounts: readonly AccountConfig[];
  fullName?: string;
}

/**
 * Works out, from the messages themselves, which accounts and which names are the user's, and marks money moving
 * between them as the user's own. Nothing needs to be entered: every message shows the account it came from, so a
 * transfer addressed to an account number the app has already seen in the user's own messages is a move between
 * their own accounts, and the name printed on both legs of such a move is the user's name.
 */
export function inferOwnTransfers(txs: readonly Transaction[], ctx: OwnContext): Transaction[] {
  const providerOf = (id: string) => ctx.providers.find((p) => p.id === id);

  // 1. Account numbers seen on the user's own messages (as printed), plus any full numbers they entered.
  const own: Array<{ provider: string; shown: string }> = [];
  const seenShown = new Set<string>();
  for (const t of txs) {
    if (!t.accountHint || !parseVisibleNumber(t.accountHint)) continue;
    const key = `${t.provider}|${t.accountHint}`;
    if (!seenShown.has(key)) {
      seenShown.add(key);
      own.push({ provider: t.provider, shown: t.accountHint });
    }
  }
  for (const a of ctx.accounts) if (a.number) own.push({ provider: a.provider, shown: a.number });

  const pointsAtOwnAccount = (t: Transaction): boolean =>
    !!t.counterpartyAccount &&
    own.some((o) => {
      // Not the very account this message is about.
      if (o.provider === t.provider && numbersCompatible(o.shown, t.accountHint)) return false;
      return numbersCompatible(o.shown, t.counterpartyAccount) && sameBank(t.counterpartyBank, providerOf(o.provider));
    });

  // 2. Names that belong to the user: confirmed by an account, by both legs of a pair, or given by the user.
  const names = new Map<string, string>();
  const addName = (name: string | undefined) => {
    if (name && tokenCount(name) >= 2) names.set(nameKey(name), name);
  };
  addName(ctx.fullName);
  for (const t of txs) if (t.counterparty && pointsAtOwnAccount(t)) addName(t.counterparty);

  const byId = new Map(txs.map((t) => [t.id, t]));
  const singleLegVotes = new Map<string, { name: string; pairs: number }>();
  for (const t of txs) {
    if (!t.isInternal || !t.pairedWith || t.direction !== 'DEBIT') continue;
    const other = byId.get(t.pairedWith);
    if (!other) continue;
    const a = t.counterparty;
    const b = other.counterparty;
    if (a && b && nameKey(a) === nameKey(b)) addName(a); // both legs name the same person: that is the user
    else {
      const only = a ?? b;
      if (only && tokenCount(only) >= 2) {
        const vote = singleLegVotes.get(nameKey(only)) ?? { name: only, pairs: 0 };
        vote.pairs++;
        singleLegVotes.set(nameKey(only), vote);
      }
    }
  }
  for (const v of singleLegVotes.values()) if (v.pairs >= 2) addName(v.name);

  const isMine = (name: string | undefined): boolean => !!name && [...names.values()].some((n) => nameKey(n) === nameKey(name) || isOwnName(name, n));
  const savingsAccount = (shown: string | undefined) => ctx.accounts.find((a) => a.type === 'SAVINGS' && a.number && matchesAccountNumber(shown, a.number));

  return txs.map((t) => {
    if (t.isInternal || t.internalLocked) return t;
    if (pointsAtOwnAccount(t)) return { ...t, isInternal: true, transferKind: savingsAccount(t.counterpartyAccount) ? ('SAVINGS' as const) : ('OWN' as const), inferredOwn: true };
    if (isMine(t.counterparty)) return { ...t, isInternal: true, transferKind: 'OWN' as const, inferredOwn: true };
    return t;
  });
}
