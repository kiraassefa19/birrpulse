import { AccountConfig, accountDigits, digitsMatch, matchesAccountNumber, newAccountId, sameAccountHint } from '@/domain/accounts';
import { Santim } from '@/domain/money';
import { isWalletProvider } from '@/domain/providers';
import { Transaction } from '@/domain/transaction';
import { counterpartyKey } from './categorization';
import { isOwnName } from './own-name';

/**
 * The user's account a transaction belongs to. An account with a full number matches any form the bank prints
 * (complete, "****2266", "5387********011") by its first and last visible digits. An account with only its last digits
 * matches those. A wallet account (no digits) takes that bank's messages that show no account number.
 */
export function resolveAccount(tx: Pick<Transaction, 'provider' | 'accountHint'>, accounts: readonly AccountConfig[]): AccountConfig | undefined {
  const sameBank = accounts.filter((a) => a.provider === tx.provider);
  const byNumber = sameBank.find((a) => a.number && matchesAccountNumber(tx.accountHint, a.number));
  if (byNumber) return byNumber;
  // A merged account also answers to every other way its number was printed.
  const byHint = sameBank.find((a) => a.hints?.some((h) => sameAccountHint(tx.accountHint, h)));
  if (byHint) return byHint;
  const digits = accountDigits(tx.accountHint);
  if (digits) return sameBank.find((a) => !a.number && digitsMatch(a.digits, digits));
  return sameBank.find((a) => !a.number && a.digits === '') ?? sameBank.find((a) => a.absorbsNumberless);
}

const pointsTo = (tx: Transaction, target: AccountConfig): boolean => {
  if (target.number && matchesAccountNumber(tx.counterpartyAccount, target.number)) return true;
  const toDigits = accountDigits(tx.counterpartyAccount);
  if (!target.number && toDigits && digitsMatch(toDigits, target.digits)) return true;
  const name = counterpartyKey(tx.counterparty);
  return !!name && [target.name, ...target.aliases].some((n) => counterpartyKey(n) === name);
};

/**
 * Tags each transaction with the user's account, and recognises money moving between the user's own accounts:
 * outgoing money addressed to one of their accounts (by number or alias name), and any payment to or from the
 * user's own full name, even at another bank. Into a savings account counts as savings.
 * Decisions the user made by hand are never overridden.
 */
export function applyAccounts(txs: readonly Transaction[], accounts: readonly AccountConfig[], ownName?: string): Transaction[] {
  const knowsName = !!ownName && ownName.trim().split(/\s+/).length >= 2;
  if (accounts.length === 0 && !knowsName) return txs.slice();

  return txs.map((t) => {
    const own = resolveAccount(t, accounts);
    const tagged = own ? { ...t, accountId: own.id } : t;
    if (tagged.internalLocked || tagged.isInternal) return tagged;

    if (tagged.direction === 'DEBIT') {
      const target = accounts.find((a) => a.id !== own?.id && pointsTo(tagged, a));
      if (target) return { ...tagged, isInternal: true, transferKind: target.type === 'SAVINGS' ? 'SAVINGS' : 'OWN' };
    }
    return knowsName && isOwnName(tagged.counterparty, ownName) ? { ...tagged, isInternal: true, transferKind: 'OWN' as const } : tagged;
  });
}

/** When an automatically paired transfer lands in a savings account, both legs become "moved to savings". */
export function upgradePairsToSavings(txs: readonly Transaction[], accounts: readonly AccountConfig[]): Transaction[] {
  const savings = new Set(accounts.filter((a) => a.type === 'SAVINGS').map((a) => a.id));
  if (savings.size === 0) return txs.slice();
  const upgrade = new Set<string>();
  for (const t of txs) {
    if (t.isInternal && t.transferKind === 'OWN' && t.direction === 'CREDIT' && t.pairedWith && t.accountId && savings.has(t.accountId)) {
      upgrade.add(t.id);
      upgrade.add(t.pairedWith);
    }
  }
  return txs.map((t) => (upgrade.has(t.id) ? { ...t, transferKind: 'SAVINGS' as const } : t));
}

/** Same key `summarizeAccounts` uses, so a transaction can be matched to its account entry. */
export const accountKeyOf = (t: Pick<Transaction, 'accountId' | 'provider' | 'accountHint'>): string =>
  t.accountId ?? `${t.provider}|${accountDigits(t.accountHint)}`;

/**
 * Gives every transaction the user has not named an account an automatic one, grouping the different ways a bank prints the
 * same number ("****7011", "5387********011") into a single account. The id is stable: it is built from the longest visible
 * tail among the group, so the same account always gets the same id.
 */
export function assignAutoAccounts(txs: readonly Transaction[]): Transaction[] {
  const groups: Array<{ provider: string; hints: Array<string | undefined> }> = [];
  const groupOf = new Map<Transaction, (typeof groups)[number]>();
  for (const t of txs) {
    if (t.accountId) continue;
    let group = groups.find((g) => g.provider === t.provider && g.hints.some((h) => sameAccountHint(h, t.accountHint)));
    if (!group) {
      group = { provider: t.provider, hints: [] };
      groups.push(group);
    }
    if (!group.hints.some((h) => h === t.accountHint)) group.hints.push(t.accountHint);
    groupOf.set(t, group);
  }

  // A later message can bridge two groups that looked different at first ("011" then "7011" then "****7011"): fold them.
  for (let i = 0; i < groups.length; i++) {
    for (let j = groups.length - 1; j > i; j--) {
      const a = groups[i]!;
      const b = groups[j]!;
      if (a.provider === b.provider && a.hints.some((x) => b.hints.some((y) => sameAccountHint(x, y)))) {
        a.hints.push(...b.hints.filter((h) => !a.hints.includes(h)));
        for (const [t, g] of groupOf) if (g === b) groupOf.set(t, a);
        groups.splice(j, 1);
      }
    }
  }

  const idOf = (g: { provider: string; hints: Array<string | undefined> }): string => {
    const tag = g.hints.map((h) => (h ?? '').trim()).find((h) => /[a-z]/i.test(h) && !/^[\dx*\-\s]+$/i.test(h));
    if (tag) return `auto:${g.provider}|~${tag.toLowerCase()}`;
    const longest = g.hints.map((h) => accountDigits(h)).sort((x, y) => y.length - x.length || x.localeCompare(y))[0] ?? '';
    return `auto:${g.provider}|${longest}`;
  };
  return txs.map((t) => (groupOf.has(t) ? { ...t, accountId: idOf(groupOf.get(t)!) } : t));
}

export interface AccountSummary {
  /** Stable key: the account id (the user's, or an automatic one for accounts not named yet). */
  key: string;
  /** Every way this account's number was printed in messages. */
  hints: string[];
  /** A wallet (telebirr, EBirr) or a bank account. A bank account whose messages show no number is still a bank account. */
  kind: 'wallet' | 'bank';
  /** Set when the user has named this account. */
  account?: AccountConfig;
  provider: string;
  digits: string;
  count: number;
  balance?: Santim;
  asOf?: Date;
}

/**
 * Every account seen in the messages plus the ones the user named, with its latest known balance.
 * Unnamed ones are the suggestions shown in Settings.
 */
const WORD_HINT = /[a-z]/i;

/** Wallet or bank: by provider, a wallet-style tag on its messages ("EBirr wallet"), or a name that says wallet. */
function kindOf(provider: string, hints: readonly string[], name: string, digits: string): 'wallet' | 'bank' {
  if (isWalletProvider(provider)) return 'wallet';
  if (hints.some((h) => WORD_HINT.test(h) && !/^[\dx*\-\s]+$/i.test(h))) return 'wallet';
  return digits === '' && /wallet|ebirr|mobile\s*money/i.test(name) ? 'wallet' : 'bank';
}

/** What to call an account in lists: the user's name, else the bank with its digits. A bank account with no number says so. */
export function accountTitle(a: Pick<AccountSummary, 'account' | 'kind' | 'digits' | 'provider'>, providerLabel: (id: string) => string): string {
  if (a.account) return a.account.name;
  const bank = providerLabel(a.provider);
  if (a.kind === 'wallet') return `${bank} wallet`;
  return a.digits ? `${bank} ••${a.digits}` : `${bank} account`;
}

export function summarizeAccounts(txs: readonly Transaction[], accounts: readonly AccountConfig[]): AccountSummary[] {
  const map = new Map<string, AccountSummary>();
  for (const a of accounts) map.set(a.id, { key: a.id, hints: [...(a.hints ?? [])], kind: kindOf(a.provider, a.hints ?? [], a.name, a.digits), account: a, provider: a.provider, digits: a.digits, count: 0 });

  for (const t of txs) {
    const key = accountKeyOf(t);
    const autoDigits = key.startsWith('auto:') ? (key.split('|')[1] ?? '').replace(/^~.*/, '') : undefined;
    const entry = map.get(key) ?? { key, hints: [], kind: 'bank' as const, provider: t.provider, digits: autoDigits ?? accountDigits(t.accountHint), count: 0 };
    entry.count++;
    if (t.accountHint && !entry.hints.includes(t.accountHint)) entry.hints.push(t.accountHint);
    if (t.balanceAfter !== undefined && (!entry.asOf || t.occurredAt > entry.asOf)) {
      entry.balance = t.balanceAfter;
      entry.asOf = t.occurredAt;
    }
    map.set(key, entry);
  }
  for (const entry of map.values()) if (!entry.account) entry.kind = kindOf(entry.provider, entry.hints, '', entry.digits);
  return [...map.values()].sort((a, b) => Number(!!b.account) - Number(!!a.account) || b.count - a.count);
}

/**
 * Merges accounts into one. If any of the chosen accounts is already named, the first of those is kept (it keeps its name,
 * type and number) and absorbs the rest; otherwise a new account with the given name is created. The merged account
 * answers to every way its number was printed, so the automatic accounts it replaces disappear. Accounts must be at the same bank.
 */
export function mergeAccounts(accounts: readonly AccountConfig[], chosen: readonly AccountSummary[], name: string): AccountConfig[] {
  if (chosen.length < 2) return accounts.slice();
  const provider = chosen[0]!.provider;
  if (chosen.some((c) => c.provider !== provider)) throw new Error('Only accounts at the same bank can be merged');

  const named = chosen.filter((c) => c.account).map((c) => c.account!);
  const target = named[0];
  const hints = [...new Set(chosen.flatMap((c) => [...c.hints, ...(c.account?.hints ?? [])]))];
  const aliases = [...new Set(chosen.flatMap((c) => c.account?.aliases ?? []))];
  const longest = chosen.map((c) => c.digits).sort((x, y) => y.length - x.length)[0] ?? '';
  const label = name.trim() || target?.name || 'Account';

  // A "number not shown" bank group joins a numbered account: its messages should follow the account from now on.
  const absorbs = chosen.some((c) => c.digits === '' && c.kind === 'bank' && c.hints.length === 0) || named.some((a) => a.absorbsNumberless) || undefined;

  const merged: AccountConfig = target
    ? { ...target, name: label, hints, aliases, isSalary: named.some((a) => a.isSalary) || undefined, digits: target.digits || longest, absorbsNumberless: absorbs }
    : { id: newAccountId(label, accounts), name: label, provider, digits: longest, type: 'SPENDING', aliases, hints, absorbsNumberless: absorbs };

  const dropped = new Set(named.map((a) => a.id));
  return target ? accounts.filter((a) => !dropped.has(a.id) || a.id === target.id).map((a) => (a.id === target.id ? merged : a)) : [...accounts, merged];
}

/** Takes one printed form off a merged account, so its transactions become a separate account again. */
export function removeHint(accounts: readonly AccountConfig[], accountId: string, hint: string): AccountConfig[] {
  return accounts.map((a) => (a.id === accountId ? { ...a, hints: (a.hints ?? []).filter((h) => h !== hint) } : a));
}

/** Money available to spend: latest known balances of every account except savings ones. */
export function spendingBalance(summaries: readonly AccountSummary[]): Santim | undefined {
  const known = summaries.filter((a) => a.balance !== undefined && a.account?.type !== 'SAVINGS');
  return known.length ? known.reduce((s, a) => s + a.balance!, 0) : undefined;
}

/** Money set aside in savings accounts. */
export function savingsBalance(summaries: readonly AccountSummary[]): Santim | undefined {
  const known = summaries.filter((a) => a.balance !== undefined && a.account?.type === 'SAVINGS');
  return known.length ? known.reduce((s, a) => s + a.balance!, 0) : undefined;
}

export interface MergeSuggestion {
  provider: string;
  /** The group of messages that show no account number. */
  numberless: AccountSummary;
  /** The numbered account they most likely belong to. */
  target: AccountSummary;
}

/**
 * Most banks print your account number on only some messages (a transfer to another bank usually has none), which leaves a
 * "number not shown" group beside the numbered account. When a bank has exactly one numbered account, the other group is
 * most likely the same account; the user is asked to confirm. Wallets are never suggested, since they never show a number.
 */
export function suggestAccountMerges(summaries: readonly AccountSummary[], dismissed: readonly string[] = []): MergeSuggestion[] {
  const out: MergeSuggestion[] = [];
  const providers = [...new Set(summaries.map((s) => s.provider))];
  for (const provider of providers) {
    if (isWalletProvider(provider) || dismissed.includes(`merge:${provider}`)) continue;
    const mine = summaries.filter((s) => s.provider === provider && s.kind === 'bank');
    const numbered = mine.filter((s) => s.digits !== '');
    const numberless = mine.filter((s) => s.digits === '' && !s.account?.absorbsNumberless && s.count > 0);
    if (numbered.length !== 1 || numberless.length !== 1) continue;
    out.push({ provider, numberless: numberless[0]!, target: numbered[0]! });
  }
  return out;
}
