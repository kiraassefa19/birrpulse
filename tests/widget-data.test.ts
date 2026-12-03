import { CLASSIC_BUCKETS } from '@/domain/budget';
import { AccountSummary } from '@/application/accounts';
import { buildWidgetData, initialsOf, TILE_COLORS, tileColor } from '@/application/widget-data';

const NOW = new Date(2026, 9, 10, 12);
const acct = (o: Partial<AccountSummary> & { key: string }): AccountSummary => ({ hints: [], kind: 'bank', provider: 'CBE', digits: '', count: 1, ...o });
const labels: Record<string, string> = { CBE: 'CBE', TELEBIRR: 'telebirr', AWASH: 'Awash Bank', CBO: 'Coop Bank of Oromia', BOA: 'Bank of Abyssinia', DASHEN: 'Dashen Bank' };
const opts = { hidden: false, now: NOW, providerLabel: (id: string) => labels[id] ?? id, title: (a: AccountSummary) => a.account?.name ?? `${labels[a.provider]} ••${a.digits}` };

describe('widget initials and colours', () => {
  it('makes short, readable initials', () => {
    expect(initialsOf('CBE')).toBe('CBE');
    expect(initialsOf('telebirr')).toBe('TE');
    expect(initialsOf('Awash Bank')).toBe('AW');
    expect(initialsOf('Coop Bank of Oromia')).toBe('CO');
    expect(initialsOf('Bank of Abyssinia')).toBe('AB');
    expect(initialsOf('Dashen Bank')).toBe('DA');
    expect(initialsOf('Nib International Bank')).toBe('NI');
    expect(initialsOf('')).toBe('•');
  });

  it('gives the same bank the same colour every time, from the readable set', () => {
    expect(tileColor('AWASH')).toBe(tileColor('AWASH'));
    for (const k of ['CBE', 'TELEBIRR', 'AWASH', 'CBO', 'DASHEN', 'CUSTOM_X']) expect(TILE_COLORS).toContain(tileColor(k));
  });

  it('keeps white letters readable on every tile colour', () => {
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    };
    for (const hex of TILE_COLORS) expect(1.05 / (lum(hex) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('widget data', () => {
  const accounts = [
    acct({ key: 'a', provider: 'CBE', digits: '2266', balance: 120_000, asOf: new Date(2026, 9, 10, 9) }),
    acct({ key: 'b', provider: 'TELEBIRR', kind: 'wallet', balance: 17_258, asOf: new Date(2026, 9, 9) }),
    acct({ key: 'c', provider: 'AWASH', digits: '1500', balance: 204_813, asOf: new Date(2026, 9, 1) }),
    acct({ key: 's', provider: 'CBE', digits: '9', balance: 900_000, account: { id: 'S', name: 'Savings', provider: 'CBE', digits: '9', type: 'SAVINGS', aliases: [] }, asOf: NOW }),
    acct({ key: 'n', provider: 'DASHEN', digits: '011' }),
  ];

  it('lists spending accounts biggest first, savings last, and skips accounts with no balance', () => {
    const d = buildWidgetData(accounts, opts);
    expect(d.banks.map((b) => b.name)).toEqual(['Awash Bank ••1500', 'CBE ••2266', 'telebirr ••', 'Savings']);
    expect(d.banks[0]).toMatchObject({ initials: 'AW', balance: '2,048.13' });
  });

  it('adds up every balance and marks old ones', () => {
    const d = buildWidgetData(accounts, opts);
    expect(d.total).toBe('12,420.71 ETB');
    expect(d.banks.map((b) => b.stale)).toEqual([true, false, false, false]);
    expect(d.title).toBe('All accounts');
    expect(d.updatedAt).toBe(NOW.getTime());
  });

  it('counts what does not fit', () => {
    const d = buildWidgetData(accounts, { ...opts, max: 2 });
    expect(d.banks).toHaveLength(2);
    expect(d.more).toBe(2);
  });

  it('carries the hide setting and survives having no balances', () => {
    expect(buildWidgetData(accounts, { ...opts, hidden: true }).hidden).toBe(true);
    expect(buildWidgetData([], opts)).toMatchObject({ banks: [], more: 0, total: '0.00 ETB' });
  });
});

describe('your own picture per bank', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { isBankImageName, bankImageName } = require('@/domain/providers');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { sanitizeSettings } = require('@/application/settings');

  it('only accepts file names the app itself makes', () => {
    expect(isBankImageName('bank-CBE-1760000000000.jpg')).toBe(true);
    expect(isBankImageName('bank-CUSTOM_ZEMEN-1.png')).toBe(true);
    for (const bad of ['../etc/passwd', 'bank-x/../../y.jpg', '/data/x.jpg', 'photo.jpg', 'bank-.jpg', 'bank-a.exe', 5, undefined, null]) expect(isBankImageName(bad)).toBe(false);
  });

  it('names each choice afresh, so a changed picture is not shown from a cache', () => {
    const a = bankImageName('CBE', 1, 'jpg');
    const b = bankImageName('CBE', 2, 'jpg');
    expect(a).not.toBe(b);
    expect(isBankImageName(a)).toBe(true);
    expect(isBankImageName(bankImageName('weird id/../x', 5))).toBe(true);
  });

  it('is kept in the settings for built-in and added banks, and bad values are dropped', () => {
    const saved = sanitizeSettings({
      providers: [
        { id: 'CBE', label: 'CBE', senders: ['CBE'], enabled: true, builtin: true, image: 'bank-CBE-1.jpg' },
        { id: 'AWASH', label: 'Awash Bank', senders: ['awash'], enabled: true, builtin: true, image: '../../secret.jpg' },
        { id: 'CUSTOM_ZEMEN', label: 'Zemen', senders: ['zemen'], enabled: true, builtin: false, image: 'bank-CUSTOM_ZEMEN-2.png' },
      ],
    });
    const byId = (id: string) => saved.providers.find((p: { id: string }) => p.id === id);
    expect(byId('CBE').image).toBe('bank-CBE-1.jpg');
    expect(byId('AWASH').image).toBeUndefined();
    expect(byId('CUSTOM_ZEMEN').image).toBe('bank-CUSTOM_ZEMEN-2.png');
  });

  it('goes to the widget with the bank, and is left out when there is none', () => {
    const d = buildWidgetData(
      [acct({ key: 'a', provider: 'CBE', digits: '2266', balance: 100 }), acct({ key: 'b', provider: 'AWASH', digits: '1', balance: 50 })],
      { ...opts, imageFor: (id) => (id === 'CBE' ? 'bank-CBE-1.jpg' : undefined) },
    );
    expect(d.banks.find((b) => b.name.startsWith('CBE'))?.image).toBe('bank-CBE-1.jpg');
    expect(d.banks.find((b) => b.name.startsWith('Awash'))?.image).toBeUndefined();
  });

  it('is drawn by the widget as a small round picture, with the initials tile as the fallback', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const all = Object.values(require('../plugins/widgets').KOTLIN('com.birrpulse.app')).join('\n') as string;
    expect(all).toContain('WidgetStore.userPicture(context, it)');
    expect(all).toContain('inSampleSize');
    expect(all).toContain('name.contains("/") || name.contains("..")');
    expect(all).toContain('R.drawable.widget_tile');
  });
});

describe('choosing which banks the widget shows', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { sanitizeSettings } = require('@/application/settings');
  const list = [
    acct({ key: 'a', provider: 'CBE', digits: '2266', balance: 100_000, asOf: NOW }),
    acct({ key: 'b', provider: 'TELEBIRR', kind: 'wallet', balance: 50_000, asOf: NOW }),
    acct({ key: 'c', provider: 'AWASH', digits: '1500', balance: 25_000, asOf: NOW }),
  ];

  it('shows everything when no choice is made, titled "All accounts"', () => {
    const d = buildWidgetData(list, opts);
    expect(d.banks).toHaveLength(3);
    expect(d.title).toBe('All accounts');
    expect(d.total).toBe('1,750.00 ETB');
  });

  it('shows only the chosen banks, adds up only those, and says so', () => {
    const d = buildWidgetData(list, { ...opts, includeProvider: (id) => id !== 'TELEBIRR' });
    expect(d.banks.map((b) => b.initials)).toEqual(['CBE', 'AW']);
    expect(d.total).toBe('1,250.00 ETB');
    expect(d.title).toBe('Selected accounts');
  });

  it('can show nothing, and does not count the hidden ones as "more"', () => {
    const d = buildWidgetData(list, { ...opts, includeProvider: () => false });
    expect(d).toMatchObject({ banks: [], more: 0, total: '0.00 ETB', title: 'Selected accounts' });
  });

  it('is kept in the settings only as an explicit "no"', () => {
    const saved = sanitizeSettings({
      providers: [
        { id: 'CBE', label: 'CBE', senders: ['CBE'], enabled: true, builtin: true, onWidget: false },
        { id: 'AWASH', label: 'Awash Bank', senders: ['awash'], enabled: true, builtin: true, onWidget: 'maybe' },
        { id: 'CUSTOM_Z', label: 'Zemen', senders: ['zemen'], enabled: true, builtin: false, onWidget: false },
      ],
    });
    const by = (id: string) => saved.providers.find((p: { id: string }) => p.id === id);
    expect(by('CBE').onWidget).toBe(false);
    expect(by('AWASH').onWidget).toBeUndefined();
    expect(by('CUSTOM_Z').onWidget).toBe(false);
  });

  it('is told to the person when nothing is left to show', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    expect(require('../plugins/widgets').KOTLIN('com.birrpulse.app').BalanceWidgetProvider).toContain('No banks to show');
  });
});

describe('choosing which accounts the widget shows', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { sanitizeSettings } = require('@/application/settings');
  const list = [
    acct({ key: 'ACC_SALARY', provider: 'CBE', digits: '2266', balance: 100_000, asOf: NOW }),
    acct({ key: 'ACC_SAVINGS', provider: 'CBE', digits: '9', balance: 900_000, asOf: NOW }),
    acct({ key: 'auto-1', provider: 'AWASH', digits: '1500', balance: 25_000, asOf: NOW }),
  ];

  it('leaves out an account, not just its whole bank, and adds up the rest', () => {
    const d = buildWidgetData(list, { ...opts, includeAccount: (a) => a.key !== 'ACC_SAVINGS' });
    expect(d.banks.map((b) => b.name)).toEqual(['CBE ••2266', 'Awash Bank ••1500']);
    expect(d.total).toBe('1,250.00 ETB');
    expect(d.title).toBe('Selected accounts');
  });

  it('applies the bank choice and the account choice together', () => {
    const d = buildWidgetData(list, { ...opts, includeProvider: (id) => id !== 'AWASH', includeAccount: (a) => a.key !== 'ACC_SAVINGS' });
    expect(d.banks.map((b) => b.name)).toEqual(['CBE ••2266']);
    expect(d.total).toBe('1,000.00 ETB');
  });

  it('keeps accounts without a balance out of every count', () => {
    expect(buildWidgetData([...list, acct({ key: 'x', provider: 'DASHEN' })], opts).banks).toHaveLength(3);
  });

  it('is kept in the settings as a clean list of keys', () => {
    expect(sanitizeSettings({}).widgetHiddenAccounts).toEqual([]);
    expect(sanitizeSettings({ widgetHiddenAccounts: ['a', 'a', 7, '', 'b'] }).widgetHiddenAccounts).toEqual(['a', 'b']);
    expect(sanitizeSettings({ widgetHiddenAccounts: 'nope' }).widgetHiddenAccounts).toEqual([]);
  });
});

describe('choosing which kinds of account the widget shows', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { accountCategory, widgetShows, WIDGET_CATEGORIES } = require('@/application/widget-data');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { sanitizeSettings } = require('@/application/settings');
  const saving = { id: 'S', name: 'Savings', provider: 'CBE', digits: '9', type: 'SAVINGS' as const, aliases: [] };
  const list = [
    acct({ key: 'bank', provider: 'CBE', digits: '2266', balance: 100_000, asOf: NOW }),
    acct({ key: 'wallet', provider: 'TELEBIRR', kind: 'wallet', balance: 50_000, asOf: NOW }),
    acct({ key: 'save', provider: 'CBE', digits: '9', balance: 900_000, account: saving, asOf: NOW }),
    acct({ key: 'coop-wallet', provider: 'CBO', kind: 'wallet', balance: 10_000, asOf: NOW }),
  ];
  const choices = (o: Partial<{ hiddenTypes: string[]; hiddenAccounts: string[]; off: string[] }> = {}) => ({
    providers: ['CBE', 'TELEBIRR', 'CBO'].map((id) => ({ id, onWidget: (o.off ?? []).includes(id) ? false : undefined })),
    widgetHiddenAccounts: o.hiddenAccounts ?? [],
    widgetHiddenTypes: o.hiddenTypes ?? [],
  });

  it('puts every account in one of three kinds, savings first', () => {
    expect(list.map(accountCategory)).toEqual(['BANK', 'WALLET', 'SAVINGS', 'WALLET']);
    expect(WIDGET_CATEGORIES.map((c: { key: string }) => c.key)).toEqual(['BANK', 'WALLET', 'SAVINGS']);
  });

  it('hides a whole kind, such as savings', () => {
    const d = buildWidgetData(list, { ...opts, includeAccount: (a) => widgetShows(a, choices({ hiddenTypes: ['SAVINGS'] })) });
    expect(d.banks.map((b) => b.initials)).toEqual(['CBE', 'TE', 'CO']);
    expect(d.total).toBe('1,600.00 ETB');
    expect(d.title).toBe('Selected accounts');
  });

  it('can show only wallets', () => {
    const d = buildWidgetData(list, { ...opts, includeAccount: (a) => widgetShows(a, choices({ hiddenTypes: ['BANK', 'SAVINGS'] })) });
    expect(d.banks).toHaveLength(2);
    expect(d.banks.every((b) => ['TE', 'CO'].includes(b.initials))).toBe(true);
  });

  it('needs the bank, the kind and the account all to be left on', () => {
    expect(widgetShows(list[0]!, choices())).toBe(true);
    expect(widgetShows(list[0]!, choices({ off: ['CBE'] }))).toBe(false);
    expect(widgetShows(list[0]!, choices({ hiddenTypes: ['BANK'] }))).toBe(false);
    expect(widgetShows(list[0]!, choices({ hiddenAccounts: ['bank'] }))).toBe(false);
    expect(widgetShows(list[1]!, choices({ hiddenAccounts: ['bank'], hiddenTypes: ['SAVINGS'] }))).toBe(true);
  });

  it('is kept in the settings as known kinds only', () => {
    expect(sanitizeSettings({}).widgetHiddenTypes).toEqual([]);
    expect(sanitizeSettings({ widgetHiddenTypes: ['SAVINGS', 'SAVINGS', 'WALLET', 'nonsense', 3] }).widgetHiddenTypes).toEqual(['SAVINGS', 'WALLET']);
  });
});

describe('Today, Buckets and Bills for the other widgets', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { planCycle } = require('@/application/pay-cycle');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { fromPlan } = require('@/application/widget-data');
  const tx = (o: Record<string, unknown>) => ({ provider: 'CBE', kind: 'PAYMENT', isInternal: false, sourceSmsId: 'x', id: `t${Math.random()}`, ...o });
  const salary = tx({ direction: 'CREDIT', amount: 3_000_000, occurredAt: new Date(2026, 8, 26, 10), isSalary: true });
  const spend = (d: number, birr: number, bucket = 'NEEDS') => tx({ direction: 'DEBIT', amount: birr * 100, occurredAt: new Date(2026, 9, d, 12), bucket });
  const now = new Date(2026, 9, 10, 15);
  const rent = { id: 'rent', name: 'Rent', amount: 1_200_000, dayFrom: 8, dayTo: 8 };
  const water = { id: 'water', name: 'Water', amount: 50_000, dayFrom: 20, dayTo: 20 };

  it('has nothing to show without a plan', () => {
    expect(fromPlan(undefined)).toEqual({ buckets: [], bills: [] });
  });

  it('says how much is safe to spend today and how the plan is going', () => {
    const plan = planCycle([salary, spend(2, 2000), spend(9, 500)], { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', now });
    const { today } = fromPlan(plan);
    expect(today).toMatchObject({ over: false });
    expect(today!.safe).toMatch(/^[\d,]+\.\d{2}$/);
    expect(today!.allowance).toMatch(/^Daily allowance /);
    expect(today!.caption).toMatch(/days? left$/);
    expect(today!.usedPct).toBeGreaterThan(0);
  });

  it('lists the budget buckets with how much of each limit is used, leaving out savings', () => {
    const plan = planCycle([salary, spend(2, 16000, 'NEEDS'), spend(3, 100, 'WANTS')], { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', now });
    const { buckets } = fromPlan(plan);
    expect(buckets.map((b: { label: string }) => b.label)).toEqual(['Needs', 'Wants']);
    expect(buckets[0]).toMatchObject({ spent: '16,000.00', over: true, pct: 100 });
    expect(buckets[1].over).toBe(false);
  });

  it('lists unpaid bills, overdue first, then due, then soonest', () => {
    const plan = planCycle([salary], { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', now, bills: [water, rent], billsPaid: [] });
    const { bills } = fromPlan(plan);
    expect(bills.map((b: { name: string }) => b.name)).toEqual(['Rent', 'Water']);
    expect(bills[0]).toMatchObject({ state: 'OVERDUE', amount: '12,000.00' });
    expect(bills[0].due).toMatch(/^Was due/);
    expect(fromPlan(planCycle([salary], { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', now, bills: [water, rent], billsPaid: ['rent:2026-10'] })).bills.map((b: { name: string }) => b.name)).toEqual(['Water']);
  });

  it('leaves Today out when there is no spending budget yet', () => {
    expect(fromPlan(planCycle([], { buckets: CLASSIC_BUCKETS, period: 'MONTH', now })).today).toBeUndefined();
  });

  it('is part of the data the widgets read', () => {
    const plan = planCycle([salary, spend(2, 2000)], { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', now, bills: [water] });
    const d = buildWidgetData([acct({ key: 'a', provider: 'CBE', digits: '1', balance: 100 })], { ...opts, plan });
    expect(d.today).toBeDefined();
    expect(d.buckets.length).toBeGreaterThan(0);
    expect(d.bills).toHaveLength(1);
    expect(buildWidgetData([], opts)).toMatchObject({ buckets: [], bills: [] });
  });
});

describe('how the widgets treat amounts', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { widgetHidden, WIDGET_AMOUNT_CHOICES, widgetDataFor } = require('@/application/widget-data');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { sanitizeSettings, cloneDefaults } = require('@/application/settings');

  it('follows the app, or always hides, or always shows', () => {
    expect(widgetHidden({ widgetAmounts: 'FOLLOW', hideAmounts: true })).toBe(true);
    expect(widgetHidden({ widgetAmounts: 'FOLLOW', hideAmounts: false })).toBe(false);
    expect(widgetHidden({ widgetAmounts: 'HIDE', hideAmounts: false })).toBe(true);
    expect(widgetHidden({ widgetAmounts: 'SHOW', hideAmounts: true })).toBe(false);
    expect(WIDGET_AMOUNT_CHOICES.map((c: { key: string }) => c.key)).toEqual(['FOLLOW', 'HIDE', 'SHOW']);
  });

  it('is kept in the settings, defaulting to following the app', () => {
    expect(sanitizeSettings({}).widgetAmounts).toBe('FOLLOW');
    expect(sanitizeSettings({ widgetAmounts: 'HIDE' }).widgetAmounts).toBe('HIDE');
    expect(sanitizeSettings({ widgetAmounts: 'SHOW' }).widgetAmounts).toBe('SHOW');
    expect(sanitizeSettings({ widgetAmounts: 'sometimes' }).widgetAmounts).toBe('FOLLOW');
  });

  it('builds everything the widgets show from the settings, in one place', () => {
    const settings = { ...cloneDefaults(), widgetAmounts: 'HIDE', widgetHiddenTypes: ['SAVINGS'] };
    const accounts = [
      acct({ key: 'a', provider: 'CBE', digits: '1', balance: 100_000, asOf: NOW }),
      acct({ key: 's', provider: 'CBE', digits: '2', balance: 900_000, asOf: NOW, account: { id: 'S', name: 'Savings', provider: 'CBE', digits: '2', type: 'SAVINGS', aliases: [] } }),
    ];
    const d = widgetDataFor(accounts, [], settings, NOW);
    expect(d.hidden).toBe(true);
    expect(d.banks).toHaveLength(1);
    expect(d.title).toBe('Selected accounts');
    expect(d.banks[0].initials).toBe('CBE');
  });

  it('has a page of its own, found by search', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { searchSettings } = require('@/application/settings-search');
    expect(searchSettings('widget')[0]).toBe('widgets');
    expect(searchSettings('home screen')).toContain('widgets');
  });
});
