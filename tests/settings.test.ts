import { sanitizeSettings } from '@/application/settings';
import { GenericSmsParser } from '@/infrastructure/parsers/generic.parser';
import { buildRegistry } from '@/infrastructure/parsers/registry-factory';
import { newBucketId, validateBuckets, DEFAULT_BUCKETS, CLASSIC_BUCKETS } from '@/domain/budget';
import { sms } from './fixtures';

const awash = { id: 'CUSTOM_AWASH', label: 'Awash', senders: ['AwashBank'], enabled: true, builtin: false };

describe('settings', () => {
  it('falls back to defaults for garbage and keeps built-in providers', () => {
    const s = sanitizeSettings({ buckets: 'nope', providers: 5 });
    expect(s.buckets.map((b) => b.id)).toEqual(DEFAULT_BUCKETS.map((b) => b.id));
    expect(s.providers.map((p) => p.id)).toEqual(['CBE', 'TELEBIRR', 'CBO', 'AWASH', 'DASHEN']);
  });

  it('keeps valid custom buckets, custom banks and disabled flags', () => {
    const buckets = [
      { id: 'A', label: 'Core', share: 0.7, color: '#fff', keywords: ['x'] },
      { id: 'B', label: 'Fun', share: 0.3, color: '#000', keywords: [] },
    ];
    const s = sanitizeSettings({ buckets, providers: [{ id: 'CUSTOM_ZEMEN', label: 'Zemen', senders: ['ZemenBank'], enabled: true, builtin: false }, { id: 'CBE', label: 'CBE', senders: ['CBE'], enabled: false, builtin: true }] });
    expect(s.buckets.map((b) => b.id)).toEqual(['A', 'B']);
    expect(s.providers.find((p) => p.id === 'CBE')?.enabled).toBe(false);
    expect(s.providers.some((p) => p.id === 'CUSTOM_ZEMEN')).toBe(true);
  });

  it('rejects bucket sets that do not total 100%', () => {
    expect(() => validateBuckets([{ ...DEFAULT_BUCKETS[0]!, share: 1.1 }])).toThrow(/100%/);
    expect(() => validateBuckets([{ ...DEFAULT_BUCKETS[0]!, share: 0.9 }])).not.toThrow(); // the rest is unplanned
    expect(() => validateBuckets([])).toThrow();
  });

  it('makes unique bucket ids', () => {
    expect(newBucketId('Kids & School', CLASSIC_BUCKETS)).toBe('KIDS_SCHOOL');
    expect(newBucketId('Needs', CLASSIC_BUCKETS)).toBe('NEEDS_2');
  });
});

describe('custom banks', () => {
  const parser = new GenericSmsParser(awash);

  it('parses a debit and ignores the balance amount', () => {
    const t = parser.parse(sms('1', 'AwashBank', 'Your account has been debited with ETB 1,250.00 on 01/10/2026 10:00:00. Balance: ETB 8,000.00. Ref: AB12CD34'))!;
    expect(t).toMatchObject({ provider: 'CUSTOM_AWASH', direction: 'DEBIT', amount: 125000, balanceAfter: 800000, reference: 'AB12CD34' });
  });

  it('parses a credit and rejects non-transactions', () => {
    expect(parser.parse(sms('2', 'AwashBank', 'You received Birr 500 from Kebede'))).toMatchObject({ direction: 'CREDIT', amount: 50000 });
    expect(parser.parse(sms('3', 'AwashBank', 'Your OTP is 123456'))).toBeNull();
  });

  it('registry only routes enabled banks', () => {
    const msg = sms('4', 'AwashBank', 'debited ETB 100.00');
    expect(buildRegistry([awash]).parse(msg)).not.toBeNull();
    expect(buildRegistry([{ ...awash, enabled: false }]).parse(msg)).toBeNull();
  });
});

describe('appearance setting', () => {
  it('keeps light and dark, otherwise follows the phone', () => {
    expect(sanitizeSettings({ themeMode: 'light' }).themeMode).toBe('light');
    expect(sanitizeSettings({ themeMode: 'dark' }).themeMode).toBe('dark');
    expect(sanitizeSettings({ themeMode: 'neon' }).themeMode).toBe('system');
    expect(sanitizeSettings({}).themeMode).toBe('system');
  });
});

import { DEFAULT_HOME_ORDER, moveSection, normalizeHomeLayout, toggleSection, visibleSections } from '@/application/home-layout';

describe('personalization settings', () => {
  it('keeps valid choices and falls back to the defaults otherwise', () => {
    expect(sanitizeSettings({ accent: 'violet', density: 'compact' })).toMatchObject({ accent: 'violet', density: 'compact' });
    expect(sanitizeSettings({ accent: 'hotpink', density: 'tiny' })).toMatchObject({ accent: 'green', density: 'comfortable' });
    expect(sanitizeSettings({})).toMatchObject({ accent: 'green', density: 'comfortable' });
  });
});

describe('Home layout', () => {
  it('starts with every section, in the default order, none hidden', () => {
    expect(normalizeHomeLayout(undefined, undefined)).toEqual({ order: [...DEFAULT_HOME_ORDER], hidden: [] });
  });

  it('repairs a saved layout: drops unknown ids and duplicates, adds missing sections at the end', () => {
    const l = normalizeHomeLayout(['recent', 'bogus', 'recent', 'plan'], ['plan', 'nope']);
    expect(l.order).toEqual(['recent', 'plan', 'balance', 'accounts', 'coming', 'bills', 'equb', 'goals', 'buckets']);
    expect(l.hidden).toEqual(['plan']);
    expect(normalizeHomeLayout('x', 5)).toEqual({ order: [...DEFAULT_HOME_ORDER], hidden: [] });
  });

  it('draws only the visible sections, in order', () => {
    expect(visibleSections({ order: ['recent', 'plan', 'balance', 'accounts', 'buckets'], hidden: ['plan', 'accounts'] })).toEqual(['recent', 'balance', 'buckets']);
  });

  it('moves a section up or down but never off either end', () => {
    expect(moveSection(DEFAULT_HOME_ORDER, 'plan', -1)).toEqual(['balance', 'plan', 'accounts', 'coming', 'bills', 'equb', 'goals', 'buckets', 'recent']);
    expect(moveSection(DEFAULT_HOME_ORDER, 'balance', -1)).toEqual([...DEFAULT_HOME_ORDER]);
    expect(moveSection(DEFAULT_HOME_ORDER, 'recent', 1)).toEqual([...DEFAULT_HOME_ORDER]);
  });

  it('hides and shows a section', () => {
    expect(toggleSection([], 'plan')).toEqual(['plan']);
    expect(toggleSection(['plan'], 'plan')).toEqual([]);
  });

  it('survives being saved and read back', () => {
    const saved = JSON.parse(JSON.stringify({ home: { order: ['recent', 'balance'], hidden: ['buckets'] } }));
    expect(sanitizeSettings(saved).home).toEqual({ order: ['recent', 'balance', 'accounts', 'plan', 'coming', 'bills', 'equb', 'goals', 'buckets'], hidden: ['buckets'] });
  });

  it('adds sections that did not exist yet (Equb, Coming up, Goals) to a saved layout, without disturbing the user\'s order', () => {
    const old = normalizeHomeLayout(['plan', 'balance', 'accounts', 'bills', 'buckets', 'recent'], ['recent']);
    expect(old.order).toEqual(['plan', 'balance', 'accounts', 'bills', 'buckets', 'recent', 'coming', 'equb', 'goals']);
    expect(old.hidden).toEqual(['recent']);
  });
});

import { coveredBy, senderMatches as matches } from '@/domain/providers';

describe('banks listed twice are merged', () => {
  // Exactly what the screenshot showed: banks added by hand before the app built them in.
  const saved = [
    { id: 'CBE', label: 'CBE', senders: ['CBE'], enabled: true, builtin: true },
    { id: 'TELEBIRR', label: 'telebirr', senders: ['127', 'telebirr'], enabled: true, builtin: true },
    { id: 'CBO', label: 'Coop Bank of Oromia', senders: ['cbo'], enabled: false, builtin: true }, // switched off to avoid the duplicate
    { id: 'AWASH', label: 'Awash Bank', senders: ['awash'], enabled: true, builtin: true },
    { id: 'DASHEN', label: 'Dashen Bank', senders: ['dashen'], enabled: true, builtin: true },
    { id: 'CUSTOM_DASHEN_BANK', label: 'Dashen Bank', senders: ['dashen'], enabled: true, builtin: false },
    { id: 'CUSTOM_COOP', label: 'Coop', senders: ['CBO', 'COOPayEBIRR'], enabled: true, builtin: false },
    { id: 'CUSTOM_BANK_OF_ABYSSINIA', label: 'Bank of Abyssinia', senders: ['BOA'], enabled: true, builtin: false },
    { id: 'CUSTOM_DB_SUPERAPP', label: 'DB SuperApp', senders: ['DB SuperApp'], enabled: true, builtin: false },
  ];
  const accounts = [
    { id: 'A1', name: 'Coop wallet', provider: 'CUSTOM_COOP', digits: '', type: 'SPENDING', aliases: [] },
    { id: 'A2', name: 'Dashen main', provider: 'CUSTOM_DB_SUPERAPP', digits: '011', type: 'SPENDING', aliases: [] },
    { id: 'A3', name: 'Abyssinia', provider: 'CUSTOM_BANK_OF_ABYSSINIA', digits: '1234', type: 'SPENDING', aliases: [] },
  ];
  const result = sanitizeSettings({ providers: saved, accounts });

  it('shows each institution once', () => {
    expect(result.providers.map((p) => p.label)).toEqual(['CBE', 'telebirr', 'Coop Bank of Oromia', 'Awash Bank', 'Dashen Bank', 'Bank of Abyssinia']);
  });

  it('switches the built-in bank on when the duplicate you added was on', () => {
    expect(result.providers.find((p) => p.id === 'CBO')!.enabled).toBe(true);
  });

  it('moves accounts you named under a removed duplicate onto the bank that replaced it', () => {
    expect(result.accounts.map((a) => [a.name, a.provider])).toEqual([['Coop wallet', 'CBO'], ['Dashen main', 'DASHEN'], ['Abyssinia', 'CUSTOM_BANK_OF_ABYSSINIA']]);
  });

  it('knows the senders the duplicates used: Coop bank and wallet are one bank, Dashen includes its Super App', () => {
    const find = (id: string) => result.providers.find((p) => p.id === id)!;
    for (const sender of ['CBO', 'COOPayEBIRR', 'CoopPay-Ebirr', 'EBIRR']) expect(matches(sender, find('CBO').senders)).toBe(true);
    for (const sender of ['DASHENBANK', 'DB SuperApp', 'dbsuperapp']) expect(matches(sender, find('DASHEN').senders)).toBe(true);
  });

  it('is stable: merging an already tidy list changes nothing', () => {
    expect(sanitizeSettings(result).providers).toEqual(result.providers);
    expect(sanitizeSettings({}).providers.map((p) => p.id)).toEqual(['CBE', 'TELEBIRR', 'CBO', 'AWASH', 'DASHEN']);
  });

  it('keeps a custom bank that only partly overlaps, minus the covered names', () => {
    const r = sanitizeSettings({ providers: [{ id: 'CUSTOM_MIX', label: 'Mixed', senders: ['awash', 'NewBank'], enabled: true, builtin: false }] });
    expect(r.providers.find((p) => p.id === 'CUSTOM_MIX')!.senders).toEqual(['NewBank']);
  });

  it('folds two custom banks that share a sender into one', () => {
    const r = sanitizeSettings({ providers: [
      { id: 'CUSTOM_A', label: 'Zemen', senders: ['ZemenBank'], enabled: false, builtin: false },
      { id: 'CUSTOM_B', label: 'Zemen Bank', senders: ['zemenbank', 'ZEMEN'], enabled: true, builtin: false },
    ] });
    const zemen = r.providers.filter((p) => !p.builtin);
    expect(zemen).toHaveLength(1);
    expect(zemen[0]).toMatchObject({ id: 'CUSTOM_A', enabled: true });
  });

  it('refuses to add a sender a bank already covers', () => {
    expect(coveredBy(['dashen'], result.providers)?.id).toBe('DASHEN');
    expect(coveredBy(['COOPAYEBIRR'], result.providers)?.id).toBe('CBO');
    expect(coveredBy(['BrandNew'], result.providers)).toBeUndefined();
  });
});
