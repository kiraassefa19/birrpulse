import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { BUNDLED_LOGO_IDS } from '@/application/bank-logo-ids.generated';
import { sanitizeSettings } from '@/application/settings';
import { buildWidgetData, shippedLogoKey } from '@/application/widget-data';
import { bankKeyOf, KNOWN_BANKS, LOGO_KEYS, logoKeysFor } from '@/domain/known-banks';
import { BANK_PRESETS } from '@/domain/providers';
import { AccountSummary } from '@/application/accounts';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const gen = require('../scripts/make-bank-logos');
const root = path.join(__dirname, '..');

describe('bank logos that ship with the app', () => {
  it('lists exactly the logo files in assets/banks (run `npm run logos` after adding one)', () => {
    expect([...BUNDLED_LOGO_IDS]).toEqual(gen.logoIds());
    expect(fs.readFileSync(path.join(root, 'src/application/bank-logo-ids.generated.ts'), 'utf8')).toBe(gen.idsFile(gen.logoIds()));
    expect(fs.readFileSync(path.join(root, 'src/presentation/bank-logos.generated.ts'), 'utf8')).toBe(gen.imagesFile(gen.logoIds()));
  });

  it('only picks up PNG files named after a bank id in capitals', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logos-'));
    for (const f of ['CBE.png', 'AWASH.png', 'cbe.png', 'README.md', 'DASHEN.jpg', 'MY BANK.png', 'CUSTOM_ZEMEN.png']) fs.writeFileSync(path.join(dir, f), 'x');
    expect(gen.logoIds(dir)).toEqual(['AWASH', 'CBE', 'CUSTOM_ZEMEN']);
    expect(gen.logoIds(path.join(dir, 'missing'))).toEqual([]);
  });

  it('writes one literal require per logo, and an empty map when there are none', () => {
    expect(gen.imagesFile(['AWASH', 'CBE'])).toContain("AWASH: require('../../assets/banks/AWASH.png'),");
    expect(gen.imagesFile(['AWASH', 'CBE'])).toContain("CBE: require('../../assets/banks/CBE.png'),");
    expect(gen.imagesFile([])).toContain('= {};');
    expect(gen.idsFile(['CBE'])).toContain('["CBE"]');
  });

  it('uses the logo unless the person asked for initials or the app has none', () => {
    const cbe = { id: 'CBE', label: 'CBE', senders: ['CBE'] };
    expect(shippedLogoKey(cbe, ['CBE'])).toBe('CBE');
    expect(shippedLogoKey({ ...cbe, useInitials: true }, ['CBE'])).toBeUndefined();
    expect(shippedLogoKey({ id: 'AWASH', label: 'Awash Bank', senders: ['awash'] }, ['CBE'])).toBeUndefined();
    expect(shippedLogoKey(cbe, [])).toBeUndefined();
    expect(shippedLogoKey(undefined, ['CBE'])).toBeUndefined();
  });

  it('gives a bank added by hand the right logo, whatever id it got', () => {
    expect(shippedLogoKey({ id: 'CUSTOM_ZEMEN_BANK', label: 'Zemen Bank', senders: ['zemen'] }, ['ZEMEN'])).toBe('ZEMEN');
    expect(shippedLogoKey({ id: 'CUSTOM_X', label: 'My other bank', senders: ['zemenbank'.slice(0, 5)] }, ['ZEMEN'])).toBe('ZEMEN');
    expect(shippedLogoKey({ id: 'CUSTOM_BANK_OF_ABYSSINIA_2', label: 'Bank of Abyssinia', senders: ['BOA'] }, ['ABYSSINIA'])).toBe('ABYSSINIA');
  });

  it('remembers only an explicit choice of initials', () => {
    const saved = sanitizeSettings({
      providers: [
        { id: 'CBE', label: 'CBE', senders: ['CBE'], enabled: true, builtin: true, useInitials: true },
        { id: 'AWASH', label: 'Awash Bank', senders: ['awash'], enabled: true, builtin: true, useInitials: 'yes' },
      ],
    });
    expect(saved.providers.find((p) => p.id === 'CBE')?.useInitials).toBe(true);
    expect(saved.providers.find((p) => p.id === 'AWASH')?.useInitials).toBeUndefined();
  });

  it('tells the widget which bank has a logo, so it can load it by name', () => {
    const acct = (provider: string): AccountSummary => ({ key: provider, hints: [], kind: 'bank', provider, digits: '1', count: 1, balance: 100 });
    const d = buildWidgetData([acct('CBE'), acct('AWASH')], { hidden: false, providerLabel: (id) => id, title: (a) => a.provider, logoKeyFor: (id) => (id === 'CBE' ? 'CBE' : undefined) });
    expect(d.banks.find((b) => b.provider === 'CBE')).toMatchObject({ logoKey: 'CBE' });
    expect(d.banks.find((b) => b.provider === 'AWASH')?.logoKey).toBeUndefined();
  });

  it('is loaded by the widget from resources the plugin copies in, in a safe way', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const kotlin = require('../plugins/widgets').KOTLIN('com.birrpulse.app') as Record<string, string>;
    expect(kotlin.BalanceWidgetProvider).toContain('WidgetStore.shippedLogo(context, it)');
    expect(kotlin.BalanceWidgetProvider).toContain('bank.optString("logoKey", "")');
    expect(kotlin.WidgetStore).toContain('"bank_" + key.lowercase()');
    expect(kotlin.WidgetStore).toContain('key.matches(Regex("[A-Za-z0-9_]+"))');
    expect(fs.readFileSync(path.join(root, 'plugins/widgets.js'), 'utf8')).toContain('bank_${id.toLowerCase()}.png');
  });

  it('tells people to add only logos they have the right to use', () => {
    expect(fs.readFileSync(path.join(root, 'assets/banks/README.md'), 'utf8')).toMatch(/permission/i);
  });
});

describe('the bank logos that were added', () => {
  const files = gen.logoIds() as string[];

  it('are all for banks the app knows, so each one can be found', () => {
    const known = new Set(LOGO_KEYS);
    expect(files.filter((id) => !known.has(id))).toEqual([]);
    expect(KNOWN_BANKS.map((b) => b.key).every((k) => LOGO_KEYS.includes(k))).toBe(true);
  });

  it('are square 256 pixel PNG files, small enough to ship', () => {
    for (const id of files) {
      const buf = fs.readFileSync(path.join(root, 'assets/banks', `${id}.png`));
      expect(buf.subarray(1, 4).toString()).toBe('PNG');
      expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([256, 256]);
      expect(buf.length).toBeLessThan(60 * 1024);
    }
  });

  it('are recognised for the built-in banks and the ones offered under Quick add', () => {
    for (const id of ['CBE', 'TELEBIRR', 'CBO', 'AWASH', 'DASHEN']) expect(bankKeyOf({ id, label: id, senders: [] })).toBe(id);
    for (const preset of BANK_PRESETS) {
      const key = bankKeyOf({ id: `CUSTOM_${preset.label.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`, label: preset.label, senders: preset.senders });
      expect(key).toBeDefined();
    }
  });

  it('keep Coop Bank of Oromia apart from Oromia International Bank', () => {
    expect(bankKeyOf({ id: 'CBO', label: 'Coop Bank of Oromia', senders: ['cbo', 'oromia'] })).toBe('CBO');
    expect(bankKeyOf({ id: 'CUSTOM_OROMIA', label: 'Oromia International Bank', senders: ['oib'] })).toBe('OROMIA_INTERNATIONAL');
    expect(bankKeyOf({ id: 'CUSTOM_Q', label: 'Some New Bank', senders: ['newbank'] })).toBeUndefined();
  });
});

describe("Coop's EBirr wallet has its own logo", () => {
  const coop = { id: 'CBO', label: 'Coop Bank of Oromia', senders: ['cbo', 'coop', 'ebirr'] };
  const acct = (kind: 'wallet' | 'bank'): AccountSummary => ({ key: kind, hints: [], kind, provider: 'CBO', digits: kind === 'bank' ? '2266' : '', count: 1, balance: 100_000 });

  it('tries the wallet logo first for a wallet account, then the bank\'s', () => {
    expect(logoKeysFor(coop, 'wallet')).toEqual(['EBIRR', 'CBO']);
    expect(logoKeysFor(coop, 'bank')).toEqual(['CBO']);
    expect(logoKeysFor(coop)).toEqual(['CBO']);
    expect(logoKeysFor({ id: 'AWASH', label: 'Awash Bank', senders: ['awash'] }, 'wallet')).toEqual(['AWASH']);
    expect(logoKeysFor({ id: 'CUSTOM_Q', label: 'Unknown', senders: ['q'] }, 'wallet')).toEqual([]);
  });

  it('uses EBirr for the wallet account and Coop for the bank account', () => {
    expect(shippedLogoKey(coop, ['CBO', 'EBIRR'], 'wallet')).toBe('EBIRR');
    expect(shippedLogoKey(coop, ['CBO', 'EBIRR'], 'bank')).toBe('CBO');
  });

  it('falls back to the bank\'s logo when there is no EBirr file, and respects "initials"', () => {
    expect(shippedLogoKey(coop, ['CBO'], 'wallet')).toBe('CBO');
    expect(shippedLogoKey({ ...coop, useInitials: true }, ['CBO', 'EBIRR'], 'wallet')).toBeUndefined();
    expect(shippedLogoKey(coop, [], 'wallet')).toBeUndefined();
  });

  it('is what the widget draws for each account', () => {
    const d = buildWidgetData([acct('wallet'), acct('bank')].map((a, i) => ({ ...a, balance: 100_000 - i })), {
      hidden: false, providerLabel: (id) => id, title: (a) => a.kind, logoKeyFor: (id, kind) => shippedLogoKey(coop, ['CBO', 'EBIRR'], kind),
    });
    expect(d.banks.map((b) => [b.kind, b.logoKey])).toEqual([['wallet', 'EBIRR'], ['bank', 'CBO']]);
  });

  it('is shipped, and registered with the widget', () => {
    expect(gen.logoIds()).toContain('EBIRR');
    expect(fs.existsSync(path.join(root, 'assets/banks/EBIRR.png'))).toBe(true);
  });
});

describe('the Apollo virtual card has its own logo', () => {
  const boa = { id: 'CUSTOM_BANK_OF_ABYSSINIA', label: 'Bank of Abyssinia', senders: ['boa', 'abyssinia'] };

  it('is used for an account the person names after it, before the bank\'s own logo', () => {
    expect(logoKeysFor(boa, 'bank', 'Apollo virtual card')).toEqual(['APOLLO', 'ABYSSINIA']);
    expect(logoKeysFor(boa, 'bank', 'My salary account')).toEqual(['ABYSSINIA']);
    expect(logoKeysFor(boa, 'bank')).toEqual(['ABYSSINIA']);
    expect(shippedLogoKey(boa, ['ABYSSINIA', 'APOLLO'], 'bank', 'apollo card')).toBe('APOLLO');
    expect(shippedLogoKey(boa, ['ABYSSINIA'], 'bank', 'Apollo virtual card')).toBe('ABYSSINIA');
    expect(shippedLogoKey({ ...boa, useInitials: true }, ['ABYSSINIA', 'APOLLO'], 'bank', 'Apollo virtual card')).toBeUndefined();
  });

  it('is used when Apollo is added as a bank of its own', () => {
    expect(bankKeyOf({ id: 'CUSTOM_APOLLO', label: 'Apollo', senders: ['apollo'] })).toBe('APOLLO');
    expect(bankKeyOf({ id: 'CUSTOM_X', label: 'Virtual card', senders: ['apollo'] })).toBe('APOLLO');
  });

  it('reaches the widget by the account\'s name', () => {
    const acct: AccountSummary = { key: 'k', hints: [], kind: 'bank', provider: 'CUSTOM_BANK_OF_ABYSSINIA', digits: '5', count: 1, balance: 10_000, account: { id: 'A', name: 'Apollo virtual card', provider: 'CUSTOM_BANK_OF_ABYSSINIA', digits: '5', type: 'SPENDING', aliases: [] } };
    const d = buildWidgetData([acct], { hidden: false, providerLabel: () => 'Bank of Abyssinia', title: (a) => a.account!.name, logoKeyFor: (id, kind, name) => shippedLogoKey(boa, ['ABYSSINIA', 'APOLLO'], kind, name) });
    expect(d.banks[0]!.logoKey).toBe('APOLLO');
  });

  it('is shipped as a logo file', () => {
    expect(gen.logoIds()).toContain('APOLLO');
    expect(LOGO_KEYS).toContain('APOLLO');
  });
});
