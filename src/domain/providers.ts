import { KNOWN_BANKS } from './known-banks';
/** A bank or wallet whose SMS the app reads. Built-ins have dedicated parsers; custom ones use a generic parser. */
export interface ProviderConfig {
  id: string;
  label: string;
  /** SMS sender names/short codes exactly as shown in the messages app. */
  senders: string[];
  enabled: boolean;
  builtin: boolean;
  /** A short description shown instead of the sender names, e.g. "Bank account and CoopPay EBirr wallet". */
  note?: string;
  /** The user's own picture for this bank: a file name inside the app's private folder (see isBankImageName). */
  image?: string;
  /** Show this bank's accounts on the home-screen widget. Missing means yes; only an explicit false hides it. */
  onWidget?: boolean;
  /** Show initials even where the app ships a logo for this bank. */
  useInitials?: boolean;
}

/** File names the app saves bank pictures under, so a stored value can never point anywhere else. */
export const isBankImageName = (value: unknown): value is string => typeof value === 'string' && /^bank-[A-Za-z0-9_-]{1,60}\.(jpg|jpeg|png|webp)$/.test(value);

/** The file name for a bank's picture. The time makes each choice a new file, so a changed picture is never shown from a cache. */
export const bankImageName = (providerId: string, now: number = Date.now(), ext = 'jpg'): string => `bank-${providerId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40)}-${now}.${ext}`;

export const DEFAULT_PROVIDERS: readonly ProviderConfig[] = [
  { id: 'CBE', label: 'CBE', senders: ['CBE'], enabled: true, builtin: true, note: 'Commercial Bank of Ethiopia' },
  { id: 'TELEBIRR', label: 'telebirr', senders: ['127', 'telebirr'], enabled: true, builtin: true, note: 'Ethio telecom wallet' },
  // One institution with two kinds of account: the bank account (messages from CBO / COOP) and the CoopPay EBirr wallet
  // (COOPAYEBIRR). Sender names vary, and short ones must match exactly.
  { id: 'CBO', label: 'Coop Bank of Oromia', senders: ['cbo', 'cob', 'coop', 'cooperative', 'oromia', 'ebirr'], enabled: true, builtin: true, note: 'Bank account and CoopPay EBirr wallet' },
  { id: 'AWASH', label: 'Awash Bank', senders: ['awash'], enabled: true, builtin: true, note: 'Awash Bank' },
  // Dashen Bank and its Super App; messages show accounts as "5387********011" (first four and last digits).
  { id: 'DASHEN', label: 'Dashen Bank', senders: ['dashen', 'dbsuperapp'], enabled: true, builtin: true, note: 'Dashen Bank and Dashen Super App' },
];

export function newProviderId(label: string, existing: readonly ProviderConfig[]): string {
  const base = `CUSTOM_${label.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'BANK'}`;
  const taken = new Set(existing.map((p) => p.id));
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
  return id;
}

const normalize = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Whether an SMS sender belongs to a bank. Case, spaces and punctuation are ignored, so "Awash",
 * "AWASH-BANK" and "awashbank" all match the pattern "awash". Numeric short codes ("127") and very
 * short names ("CBE") must match exactly, so they can't catch phone numbers or unrelated senders.
 */
export function senderMatches(address: string, patterns: readonly string[]): boolean {
  const a = normalize(address);
  if (!a) return false;
  return patterns.some((p) => {
    const q = normalize(p);
    if (!q) return false;
    if (/^\d+$/.test(q) || q.length <= 3) return a === q;
    return a.includes(q) || (a.length >= 4 && q.includes(a));
  });
}

/** Common Ethiopian banks with their likely sender names. These are guesses; "Find my banks" confirms the real ones. */
export const BANK_PRESETS: ReadonlyArray<{ label: string; senders: string[] }> = KNOWN_BANKS.filter((b) => b.preset).map((b) => ({ label: b.label, senders: b.senders }));

/** The preset a sender name belongs to, if any, so discovered senders get a proper bank name. */
export const presetFor = (sender: string) => BANK_PRESETS.find((p) => senderMatches(sender, p.senders));

/**
 * Banks the user added by hand before the app built them in end up listed twice. This merges them: a custom bank whose
 * sender names are already covered by a built-in one is folded into it (and switched on if either was), the covered names are
 * dropped from the custom entry, and two custom banks sharing a sender become one. Returns the tidy list and which
 * provider id each removed entry became, so accounts named under the old id can follow.
 */
export function mergeDuplicateProviders(builtins: readonly ProviderConfig[], custom: readonly ProviderConfig[]): { providers: ProviderConfig[]; remap: Record<string, string> } {
  const merged = builtins.map((b) => ({ ...b }));
  const remap: Record<string, string> = {};
  const kept: ProviderConfig[] = [];

  for (const c of custom) {
    const host = merged.find((b) => c.senders.some((s) => senderMatches(s, b.senders)));
    if (host) {
      const rest = c.senders.filter((s) => !senderMatches(s, host.senders));
      if (c.enabled) host.enabled = true;
      if (rest.length === 0) {
        remap[c.id] = host.id;
        continue;
      }
      kept.push({ ...c, senders: rest });
      continue;
    }
    const twin = kept.find((k) => c.senders.some((s) => senderMatches(s, k.senders)));
    if (twin) {
      twin.senders = [...new Set([...twin.senders, ...c.senders])];
      twin.enabled = twin.enabled || c.enabled;
      remap[c.id] = twin.id;
      continue;
    }
    kept.push({ ...c });
  }
  return { providers: [...merged, ...kept], remap };
}

/** The first existing bank whose sender names already cover any of these, so a duplicate is never added. */
export const coveredBy = (senders: readonly string[], providers: readonly ProviderConfig[]): ProviderConfig | undefined =>
  providers.find((p) => senders.some((s) => senderMatches(s, p.senders)));

/** Providers that are wallets rather than banks. Their messages never show an account number, and that is normal. */
export const WALLET_PROVIDER_IDS: readonly string[] = ['TELEBIRR'];
export const isWalletProvider = (providerId: string): boolean => WALLET_PROVIDER_IDS.includes(providerId);
