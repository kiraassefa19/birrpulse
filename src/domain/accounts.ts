/** SAVINGS accounts turn transfers into them into "moved to savings"; SPENDING covers salary and everyday accounts. */
export type AccountType = 'SPENDING' | 'SAVINGS';

/** One of the user's own bank accounts or wallets, named by them (e.g. "Salary account"). */
export interface AccountConfig {
  id: string;
  name: string;
  /** Provider id this account belongs to, e.g. 'CBE'. */
  provider: string;
  /** Visible end of the account number as it appears in messages. Empty means "the whole wallet" (e.g. telebirr). */
  digits: string;
  type: AccountType;
  /** Payee names that really mean this account, like "Equb Savings" or "My savings". */
  aliases: string[];
  /**
   * The full account number, digits only, when the user has entered it. It lets the app match the partly hidden forms
   * banks print ("****2266", "5387********011") by their first and last visible digits.
   */
  number?: string;
  /**
   * Other ways this account's number appears in messages, for example "****7011" and "5387********011" when a bank
   * prints it differently in different messages. Filled when accounts are merged.
   */
  hints?: string[];
  /**
   * Messages from this bank that show no account number belong here. Set when the user merges a "number not shown" group into
   * a numbered account, because most banks print the number on only some messages.
   */
  absorbsNumberless?: boolean;
  /** Salary lands here: credits into it from outside count as salary. */
  isSalary?: boolean;
}

/** The identifying digits of a masked account: "1*****1234" gives "1234", "5387********011" gives "011". */
export function accountDigits(hint?: string): string {
  if (!hint) return '';
  const trailing = /(\d+)$/.exec(hint)?.[1];
  return (trailing ?? /^(\d+)/.exec(hint)?.[1] ?? '').slice(-4);
}

/** Digits match when one ends with the other, so "7011" and "011" refer to the same account. */
export const digitsMatch = (a: string, b: string): boolean => !!a && !!b && (a.endsWith(b) || b.endsWith(a));

export function newAccountId(name: string, existing: readonly AccountConfig[]): string {
  const base = `ACC_${name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'ACCOUNT'}`;
  const taken = new Set(existing.map((a) => a.id));
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
  return id;
}

/** A number as a message shows it: any leading and trailing digits that are visible, and whether the middle is hidden. */
export interface VisibleNumber {
  prefix: string;
  suffix: string;
  /** True when part of the number is replaced by * or X. */
  masked: boolean;
}

const MIN_VISIBLE = 3;

/**
 * Reads "****2266" (suffix 2266), "5387********011" (prefix 5387, suffix 011), "1*****1234", or a complete "1000123456".
 * Returns undefined for text with too few digits to identify anything, such as a wallet name.
 */
export function parseVisibleNumber(hint?: string): VisibleNumber | undefined {
  const text = (hint ?? '').trim();
  // Anything with other letters ("EBirr wallet") is a name, not a number.
  if (!text || !/^[\dXx*\-\s]+$/.test(text)) return undefined;

  if (!/[Xx*]/.test(text)) {
    const digits = text.replace(/\D/g, '');
    return digits.length >= MIN_VISIBLE ? { prefix: digits, suffix: digits, masked: false } : undefined;
  }

  const parts = text.replace(/[Xx]+/g, '*').split(/\*+/);
  const prefix = (parts[0] ?? '').replace(/\D/g, '');
  const suffix = (parts[parts.length - 1] ?? '').replace(/\D/g, '');
  return prefix.length + suffix.length >= MIN_VISIBLE ? { prefix, suffix, masked: true } : undefined;
}

const stripZeros = (digits: string): string => digits.replace(/^0+/, '');

/**
 * Whether a number shown in a message (complete or partly hidden) belongs to the user's full account number.
 * The first and last visible digits must both agree, and at least three digits must be visible.
 */
export function matchesAccountNumber(shown: string | undefined, fullNumber: string | undefined): boolean {
  const full = (fullNumber ?? '').replace(/\D/g, '');
  const visible = parseVisibleNumber(shown);
  if (!full || !visible) return false;
  if (!visible.masked) {
    const a = stripZeros(visible.prefix);
    const b = stripZeros(full);
    return a === b || (a.length >= 6 && b.endsWith(a)) || (b.length >= 6 && a.endsWith(b));
  }
  return full.startsWith(visible.prefix) && full.endsWith(visible.suffix) && full.length >= visible.prefix.length + visible.suffix.length;
}

/** The last 3 or 4 digits to remember with an account when only the full number is known. */
export const lastDigits = (fullNumber: string): string => fullNumber.replace(/\D/g, '').slice(-4);

const wordTag = (hint: string | undefined): string | undefined => {
  const t = (hint ?? '').trim().toLowerCase();
  return t && /[a-z]/.test(t) && !/^[\dx*\-\s]+$/.test(t) ? t : undefined;
};

/**
 * Could two ways of showing an account number be the same account? They are when the visible ends agree (the shorter tail
 * is the end of the longer one) and any visible start digits agree. Wallet names ("EBirr wallet") match only themselves, and a
 * message with no number matches only another with none.
 */
export function sameAccountHint(a: string | undefined, b: string | undefined): boolean {
  const ta = wordTag(a);
  const tb = wordTag(b);
  if (ta || tb) return ta === tb;
  const da = accountDigits(a);
  const db = accountDigits(b);
  if (!da && !db) return true;
  if (!da || !db || !digitsMatch(da, db)) return false;
  const x = parseVisibleNumber(a);
  const y = parseVisibleNumber(b);
  if (x && y && x.prefix && y.prefix && x.masked !== false && y.masked !== false) {
    return x.prefix.startsWith(y.prefix) || y.prefix.startsWith(x.prefix);
  }
  return true;
}
