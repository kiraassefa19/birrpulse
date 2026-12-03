/**
 * Ethiopian banks and wallets the app knows by name: the key logos are filed under (assets/banks/<KEY>.png), the usual
 * sender names, and the words that identify one in a bank's name. A bank the user added by hand ("Zemen Bank") is
 * recognised by its name or its senders, so it gets the right logo whatever id it was given.
 */
export interface KnownBank {
  key: string;
  label: string;
  /** Sender names its messages usually come from. Guesses; "Find my banks" confirms the real ones. */
  senders: string[];
  /** Any of these word groups in a bank's name identifies it (every word of a group must be present). */
  names: string[][];
  /** The logo of this bank's wallet, when it has one of its own (Coop's EBirr), used for accounts that are wallets. */
  walletKey?: string;
  /** Offered under "Quick add". Built-in banks and ones whose sender would clash with another bank are not. */
  preset?: boolean;
}

export const KNOWN_BANKS: readonly KnownBank[] = [
  { key: 'CBE', label: 'CBE', senders: ['cbe'], names: [['cbe'], ['commercial', 'bank', 'ethiopia']] },
  { key: 'TELEBIRR', label: 'telebirr', senders: ['telebirr', '127'], names: [['telebirr']] },
  { key: 'CBO', label: 'Coop Bank of Oromia', senders: ['cbo', 'coop'], names: [['coop'], ['cooperative', 'oromia'], ['cbo']], walletKey: 'EBIRR' },
  { key: 'AWASH', label: 'Awash Bank', senders: ['awash'], names: [['awash']], preset: true },
  { key: 'DASHEN', label: 'Dashen Bank', senders: ['dashen'], names: [['dashen']], preset: true },
  { key: 'ABYSSINIA', label: 'Bank of Abyssinia', senders: ['abyssinia', 'boa'], names: [['abyssinia'], ['boa']], preset: true },
  { key: 'ABAY', label: 'Abay Bank', senders: ['abay'], names: [['abay']], preset: true },
  { key: 'AMHARA', label: 'Amhara Bank', senders: ['amhara'], names: [['amhara']], preset: true },
  { key: 'ANBESA', label: 'Anbesa Bank', senders: ['anbesa'], names: [['anbesa']], preset: true },
  { key: 'BERHAN', label: 'Berhan Bank', senders: ['berhan'], names: [['berhan']], preset: true },
  { key: 'BUNNA', label: 'Bunna Bank', senders: ['bunna'], names: [['bunna']], preset: true },
  { key: 'ENAT', label: 'Enat Bank', senders: ['enatbank'], names: [['enat']], preset: true },
  { key: 'GLOBAL', label: 'Global Bank', senders: ['globalbank'], names: [['global', 'bank']], preset: true },
  { key: 'HIBRET', label: 'Hibret Bank', senders: ['hibret'], names: [['hibret'], ['hibrent']], preset: true },
  { key: 'NIB', label: 'Nib Bank', senders: ['nibbank', 'nib'], names: [['nib']], preset: true },
  // Oromia International Bank shares "oromia" with Coop Bank of Oromia's senders, so it is not offered as a preset.
  { key: 'OROMIA_INTERNATIONAL', label: 'Oromia International Bank', senders: ['oib'], names: [['oromia', 'international'], ['oromia', 'bank'], ['oib']] },
  { key: 'SHEBELE', label: 'Shabelle Bank', senders: ['shabelle', 'shebele'], names: [['shabelle'], ['shebele']], preset: true },
  { key: 'SIKET', label: 'Siket Bank', senders: ['siket'], names: [['siket']], preset: true },
  { key: 'SINQEE', label: 'Siinqee Bank', senders: ['siinqee', 'sinqee'], names: [['siinqee'], ['sinqee']], preset: true },
  { key: 'TSEDEY', label: 'Tsedey Bank', senders: ['tsedey'], names: [['tsedey']], preset: true },
  { key: 'WEGAGEN', label: 'Wegagen Bank', senders: ['wegagen'], names: [['wegagen']], preset: true },
  { key: 'ZAMZAM', label: 'ZamZam Bank', senders: ['zamzam'], names: [['zamzam']], preset: true },
  { key: 'ZEMEN', label: 'Zemen Bank', senders: ['zemen'], names: [['zemen']], preset: true },
  { key: 'MPESA', label: 'M-Pesa', senders: ['mpesa'], names: [['pesa']], preset: true },
];

/**
 * Products with a logo of their own that live inside a bank, such as Bank of Abyssinia's Apollo virtual card. They are
 * recognised by the name the user gives an account ("Apollo virtual card"), and also work as a bank of their own if the
 * user adds Apollo as one.
 */
export const KNOWN_PRODUCTS: ReadonlyArray<{ key: string; label: string; senders: string[]; names: string[][] }> = [
  { key: 'APOLLO', label: 'Apollo', senders: ['apollo'], names: [['apollo']] },
];

const tokens = (label: string): string[] => label.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** Which known bank a provider is, by id, by the words in its name, or by its senders; undefined for a bank the app does not know. */
export function bankKeyOf(provider: { id: string; label: string; senders: readonly string[] }): string | undefined {
  const byId = KNOWN_BANKS.find((b) => b.key === provider.id);
  if (byId) return byId.key;
  const words = new Set(tokens(provider.label));
  const byName = KNOWN_BANKS.find((b) => b.names.some((group) => group.every((w) => words.has(w))));
  if (byName) return byName.key;
  const product = KNOWN_PRODUCTS.find((x) => x.names.some((group) => group.every((w) => words.has(w))));
  if (product) return product.key;
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  return [...KNOWN_BANKS, ...KNOWN_PRODUCTS].find((b) => provider.senders.some((s) => b.senders.some((k) => flat(s) === flat(k))))?.key;
}

/** Every key a logo file may be named after: each bank's, and each wallet's own. */
export const LOGO_KEYS: readonly string[] = [...KNOWN_BANKS.flatMap((b) => (b.walletKey ? [b.key, b.walletKey] : [b.key])), ...KNOWN_PRODUCTS.map((x) => x.key)];

/**
 * The logos to try for an account, best first: a product the account is named after ("Apollo virtual card"), then for a
 * wallet account (Coop's EBirr) its own wallet logo, then its bank's logo. Empty when nothing is known.
 */
export function logoKeysFor(provider: { id: string; label: string; senders: readonly string[] }, kind?: 'wallet' | 'bank', accountName?: string): string[] {
  const words = new Set(tokens(accountName ?? ''));
  const product = words.size > 0 ? KNOWN_PRODUCTS.find((x) => x.names.some((group) => group.every((w) => words.has(w))))?.key : undefined;
  const key = bankKeyOf(provider);
  const wallet = kind === 'wallet' && key ? KNOWN_BANKS.find((b) => b.key === key)?.walletKey : undefined;
  return [product, wallet, key].filter((k): k is string => !!k).filter((k, i, all) => all.indexOf(k) === i);
}
