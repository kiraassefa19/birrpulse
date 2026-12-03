import { BucketConfig, BucketMove, cloneBuckets, DEFAULT_BUCKETS, SAVINGS_BUCKET_ID, validateBuckets } from '@/domain/budget';
import { DEFAULT_INCOME_CATEGORIES, IncomeCategoryConfig, normalizeIncomeColor, RETIRED_INCOME_IDS, validateIncomeCategories } from '@/domain/income';
import { BudgetPeriod, PayWindow, sanitizeWindow } from './pay-cycle';
import { Bill, sanitizeBills } from './bills';
import { Equb, sanitizeEqubs } from './equb';
import { sanitizeMoves } from './bucket-moves';
import { AmountRule, sanitizeAmountRules } from './amount-rules';
import { CalendarMode } from './ethiopian-calendar';
import { SavedView, sanitizeSavedViews } from './saved-views';
import { DebtNote, sanitizeDebtNotes } from './debt-notes';
import { DigestKind } from './digest';
import { QuietHours, sanitizeQuietHours } from './quiet-hours';
import { Goal, GoalDeposit, sanitizeDeposits, sanitizeGoals } from './goals';
import { sanitizeMonthly } from './monthly-payments';
import type { WidgetAmounts } from './widget-data';
import type { AppLock } from './privacy';
import { MAX_TAUGHT, TaughtSample } from './learning/taught';
import { AccountConfig } from '@/domain/accounts';
import { cleanFullName } from './own-name';
import { HomeLayout, normalizeHomeLayout } from './home-layout';
import { AccentKey, ACCENTS_KEYS, Density } from './personalization';
import { DEFAULT_PROVIDERS, isBankImageName, mergeDuplicateProviders, ProviderConfig } from '@/domain/providers';

export interface AppSettings {
  buckets: BucketConfig[];
  /** Kinds of money coming in (Salary, Gift, Side income, ...), renamable like buckets. */
  incomeCategories: IncomeCategoryConfig[];
  providers: ProviderConfig[];
  /** The user's full name as banks print it. Transfers to or from this name are treated as moves between their own accounts. */
  fullName: string;
  /** The user's own named accounts. */
  accounts: AccountConfig[];
  /** Payer names whose payments count as salary, lower-case. */
  salarySenders: string[];
  /** Whether the budget runs per calendar month or from each salary date to the next. */
  budgetPeriod: BudgetPeriod;
  /** The days of the month salary usually arrives (a single day or a range), or null to follow the last salary's date. */
  payday: PayWindow | null;
  /** Payments expected every month (rent, utilities) with the days they are due. */
  bills: Bill[];
  /** Bills marked paid by hand, as "billId:year-month", for payments that sent no message (cash). */
  billsPaid: string[];
  /** Due days, settled marks and notes on debts, by `OWE:name` or `OWED:name` (see debt-notes.ts). */
  debtNotes: Record<string, DebtNote>;
  /** Saving goals and yearly costs the user is setting money aside for, and what they put into each (see goals.ts). */
  goals: Goal[];
  goalDeposits: GoalDeposit[];
  /** Payments the user marked as monthly, kept out of the daily plan (see monthly-payments.ts). */
  monthlyPayees: string[];
  /** Money moved between buckets for one period (covering an overspent bucket). */
  bucketMoves: BucketMove[];
  /** Rotating savings groups the user belongs to. */
  equbs: Equb[];
  /** Equb contributions marked paid by hand (cash), as "equbId:round". */
  equbPaid: string[];
  /** Rounds of a cash equb the member says they missed, as "equbId:round". */
  equbMissed: string[];
  /** Messages the person explained to the app, so it can read banks it does not know (see learning/taught.ts). */
  taught: TaughtSample[];
  /** Ask for the phone's fingerprint, face or PIN to open the app. */
  appLock: AppLock;
  /** Hide amounts in notifications, so nothing shows on the lock screen. */
  hideInNotifications: boolean;
  /** Block screenshots and hide the app in the recent-apps view. */
  blockScreenshots: boolean;
  /** Whether widgets mask amounts: like the app's Hide amounts, always, or never. */
  widgetAmounts: WidgetAmounts;
  /** Kinds of account left off the widget: BANK, WALLET or SAVINGS. */
  widgetHiddenTypes: string[];
  /** Accounts (by their key) left off the home-screen widget, on top of banks switched off there. */
  widgetHiddenAccounts: string[];
  /** Remind before a bill is due and when one looks unpaid. */
  billReminders: boolean;
  /** The Savings share is taken from salary only, so other deposits never raise it. */
  savingsFromSalaryOnly: boolean;
  /** What the bucket percentages are taken from: all income, or salary only. */
  budgetBase: 'ALL' | 'SALARY';
  /** Ways of looking at Activity the user saved (see saved-views.ts). */
  savedViews: SavedView[];
  /** Which calendar dates are written in. */
  calendar: CalendarMode;
  /** Rules that file an unsorted payment by its size (see amount-rules.ts). */
  amountRules: AmountRule[];
  /** Alert about any single payment of at least this much, in santim, even when payment alerts are off. 0 means off. */
  largePayment: number;
  /** Hours of the day when alerts are held until they end, or null. */
  quietHours: QuietHours | null;
  /** A summary at the end of the day or the week, sent after `digestHour`. */
  digest: DigestKind;
  digestHour: number;
  /** Notify about new transactions (foreground and periodic background check). */
  notificationsEnabled: boolean;
  /** Within the above: tell me about each new payment or deposit. */
  notifyPayments: boolean;
  /** Within the above: warn when a bucket reaches 80% or 100% of its limit. */
  notifyLimits: boolean;
  /** Suggestions the user said no to, so they are not offered again (e.g. "salary:acme plc", "bank:zemenbank"). */
  dismissed: string[];
  /** The user chose to hide the "finish setting up" card. */
  setupDismissed: boolean;
  /** Light, dark, or follow the phone's setting. */
  themeMode: 'system' | 'light' | 'dark';
  /** The app's main colour. */
  accent: AccentKey;
  /** Comfortable, or compact for more on screen. */
  density: Density;
  /** Which sections Home shows and in what order. */
  home: HomeLayout;
  /** Mask amounts on screen for privacy. */
  hideAmounts: boolean;
  /** How many days of messages to read when syncing. */
  scanDays: number;
}

export const SCAN_DAY_OPTIONS = [30, 60, 90, 180, 365] as const;

export const cloneDefaults = (): AppSettings => ({
  notificationsEnabled: true,
  notifyPayments: true,
  notifyLimits: true,
  savedViews: [],
  calendar: 'GREGORIAN',
  amountRules: [],
  largePayment: 0,
  quietHours: null,
  digest: 'OFF',
  digestHour: 20,
  fullName: '',
  accounts: [],
  salarySenders: [],
  budgetBase: 'ALL',
  savingsFromSalaryOnly: true,
  budgetPeriod: 'MONTH',
  payday: null,
  bills: [],
  billsPaid: [],
  equbs: [],
  equbPaid: [],
  equbMissed: [],
  bucketMoves: [],
  monthlyPayees: [],
  goals: [],
  goalDeposits: [],
  debtNotes: {},
  widgetHiddenAccounts: [],
  widgetHiddenTypes: [],
  widgetAmounts: 'FOLLOW',
  taught: [],
  appLock: 'OFF',
  hideInNotifications: false,
  blockScreenshots: false,
  billReminders: true,
  dismissed: [],
  setupDismissed: false,
  themeMode: 'system',
  accent: 'green',
  density: 'comfortable',
  home: normalizeHomeLayout([], []),
  hideAmounts: false,
  scanDays: 60,
  buckets: cloneBuckets(DEFAULT_BUCKETS),
  incomeCategories: DEFAULT_INCOME_CATEGORIES.map((c) => ({ ...c, keywords: [...c.keywords] })),
  providers: DEFAULT_PROVIDERS.map((p) => ({ ...p, senders: [...p.senders] })),
});

const isProvider = (p: unknown): p is ProviderConfig => {
  const x = p as Partial<ProviderConfig> | null;
  return !!x && typeof x.id === 'string' && typeof x.label === 'string' && Array.isArray(x.senders) && x.senders.every((s) => typeof s === 'string');
};

/** Keeps only taught samples that are complete and make sense, so a damaged file can never break reading messages. */
function sanitizeTaught(raw: unknown): TaughtSample[] {
  if (!Array.isArray(raw)) return [];
  const out: TaughtSample[] = [];
  for (const x of raw as Partial<TaughtSample>[]) {
    if (!x || typeof x.id !== 'string' || typeof x.provider !== 'string' || typeof x.body !== 'string' || x.body.length > 2000) continue;
    if (x.direction !== 'CREDIT' && x.direction !== 'DEBIT') continue;
    if (!Number.isInteger(x.amountSlot) || !Array.isArray(x.feeSlots) || !x.feeSlots.every((i) => Number.isInteger(i))) continue;
    out.push({
      id: x.id,
      provider: x.provider,
      body: x.body,
      direction: x.direction,
      amountSlot: x.amountSlot!,
      balanceSlot: Number.isInteger(x.balanceSlot) ? x.balanceSlot : undefined,
      feeSlots: x.feeSlots as number[],
      name: typeof x.name === 'string' && x.name.trim() ? x.name.trim().slice(0, 80) : undefined,
      taughtAt: Number.isFinite(x.taughtAt) ? (x.taughtAt as number) : 0,
    });
  }
  return out.slice(-MAX_TAUGHT);
}

const OLD_SAVINGS_KEYWORDS = ['deposit', 'equb', 'invest', 'saving'];

/** The old default Savings keywords included "deposit", which filed things like "COOPay Deposit" under Savings by itself. Unchanged defaults are updated; the user's own lists are left alone. */
function dropBroadSavingsKeyword(b: BucketConfig): BucketConfig {
  const untouched = b.id === 'SAVINGS' && [...b.keywords].sort().join('|') === OLD_SAVINGS_KEYWORDS.join('|');
  return untouched ? { ...b, keywords: b.keywords.filter((k) => k !== 'deposit') } : b;
}

/** Rebuilds settings from untrusted stored JSON: invalid parts fall back to defaults, built-in providers always exist. */
export function sanitizeSettings(raw: unknown): AppSettings {
  const defaults = cloneDefaults();
  const r = (raw ?? {}) as { buckets?: unknown; incomeCategories?: unknown; providers?: unknown; notificationsEnabled?: unknown; hideAmounts?: unknown; themeMode?: unknown; accent?: unknown; density?: unknown; home?: unknown; dismissed?: unknown; setupDismissed?: unknown; scanDays?: unknown; accounts?: unknown; fullName?: unknown; salarySenders?: unknown; savingsFromSalaryOnly?: unknown; budgetBase?: unknown; budgetPeriod?: unknown; payday?: unknown; bills?: unknown; billsPaid?: unknown; equbs?: unknown; equbPaid?: unknown; equbMissed?: unknown; bucketMoves?: unknown; monthlyPayees?: unknown; goals?: unknown; goalDeposits?: unknown; debtNotes?: unknown; widgetHiddenAccounts?: unknown; widgetHiddenTypes?: unknown; widgetAmounts?: unknown; taught?: unknown; appLock?: unknown; hideInNotifications?: unknown; blockScreenshots?: unknown; billReminders?: unknown; notifyPayments?: unknown; notifyLimits?: unknown; savedViews?: unknown; calendar?: unknown; amountRules?: unknown; largePayment?: unknown; quietHours?: unknown; digest?: unknown; digestHour?: unknown };

  let buckets = defaults.buckets;
  if (Array.isArray(r.buckets)) {
    try {
      const candidate = (r.buckets as BucketConfig[]).map((b) => ({
        id: String(b.id),
        label: String(b.label),
        share: b.mode === 'AMOUNT' ? 0 : Number(b.share),
        mode: b.mode === 'AMOUNT' ? ('AMOUNT' as const) : undefined,
        amount: b.mode === 'AMOUNT' && Number.isFinite(Number(b.amount)) && Number(b.amount) >= 0 ? Math.round(Number(b.amount)) : undefined,
        color: String(b.color),
        keywords: Array.isArray(b.keywords) ? b.keywords.map(String) : [],
        ...(typeof b.icon === 'string' && b.icon ? { icon: b.icon } : {}),
        ...(b.rollover === true && b.id !== SAVINGS_BUCKET_ID ? { rollover: true } : {}),
        ...(typeof b.fixed === 'boolean' && b.id !== SAVINGS_BUCKET_ID ? { fixed: b.fixed } : {}),
      }));
      validateBuckets(candidate);
      buckets = candidate.map(dropBroadSavingsKeyword);
    } catch {
      /* keep defaults */
    }
  }

  let incomeCategories = defaults.incomeCategories;
  if (Array.isArray(r.incomeCategories)) {
    try {
      const candidate = (r.incomeCategories as Partial<IncomeCategoryConfig>[]).filter((c) => !RETIRED_INCOME_IDS.includes(String(c?.id))).map((c, i) => ({
        id: String(c.id),
        label: String(c.label ?? '').trim().slice(0, 40),
        color: normalizeIncomeColor(typeof c.color === 'string' ? c.color : '', i),
        keywords: Array.isArray(c.keywords) ? c.keywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean) : [],
      }));
      validateIncomeCategories(candidate);
      incomeCategories = candidate;
    } catch {
      /* keep defaults */
    }
  }

  const saved = Array.isArray(r.providers) ? (r.providers as unknown[]).filter(isProvider) : [];
  const builtins = defaults.providers.map((p) => {
    const s = saved.find((x) => x.id === p.id);
    return s ? { ...p, enabled: s.enabled !== false, image: isBankImageName(s.image) ? s.image : undefined, onWidget: s.onWidget === false ? false : undefined, useInitials: s.useInitials === true ? true : undefined } : p;
  });
  const custom = saved
    .filter((p) => !builtins.some((b) => b.id === p.id))
    .map((p) => ({ id: p.id, label: p.label, senders: p.senders, enabled: p.enabled !== false, builtin: false, image: isBankImageName(p.image) ? p.image : undefined, onWidget: p.onWidget === false ? false : undefined, useInitials: p.useInitials === true ? true : undefined }));
  // Banks added by hand before the app built them in would show up twice; fold them together.
  const { providers, remap } = mergeDuplicateProviders(builtins, custom);

  const accounts: AccountConfig[] = Array.isArray(r.accounts)
    ? (r.accounts as Partial<AccountConfig>[])
        .filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string' && typeof a.provider === 'string')
        .map((a) => ({
          id: a.id!, name: a.name!, provider: remap[a.provider!] ?? a.provider!, digits: typeof a.digits === 'string' ? a.digits : '',
          type: a.type === 'SAVINGS' ? 'SAVINGS' as const : 'SPENDING' as const,
          aliases: Array.isArray(a.aliases) ? a.aliases.map(String) : [],
          isSalary: a.isSalary === true,
          absorbsNumberless: a.absorbsNumberless === true ? true : undefined,
          hints: Array.isArray(a.hints) ? [...new Set(a.hints.map(String).map((h) => h.trim()).filter(Boolean))].slice(0, 12) : undefined,
          number: typeof a.number === 'string' && /^\d{6,24}$/.test(a.number.replace(/\D/g, '')) ? a.number.replace(/\D/g, '') : undefined,
        }))
    : [];

  const goals = sanitizeGoals(r.goals);

  const salarySenders = Array.isArray(r.salarySenders)
    ? [...new Set((r.salarySenders as unknown[]).map((x) => String(x).trim().toLowerCase()).filter(Boolean))]
    : [];

  return {
    buckets,
    incomeCategories,
    providers,
    fullName: typeof r.fullName === 'string' ? cleanFullName(r.fullName) : '',
    accounts,
    salarySenders,
    savingsFromSalaryOnly: r.savingsFromSalaryOnly !== false,
    budgetBase: r.budgetBase === 'SALARY' ? 'SALARY' : 'ALL',
    budgetPeriod: r.budgetPeriod === 'PAYDAY' ? 'PAYDAY' : 'MONTH',
    payday: sanitizeWindow(r.payday),
    bills: sanitizeBills(r.bills),
    equbs: sanitizeEqubs(r.equbs),
    equbMissed: Array.isArray(r.equbMissed) ? [...new Set((r.equbMissed as unknown[]).map(String).filter((k) => /^.+:\d+$/.test(k)))].slice(-2000) : [],
    bucketMoves: sanitizeMoves(r.bucketMoves, buckets),
    monthlyPayees: sanitizeMonthly(r.monthlyPayees),
    goals,
    goalDeposits: sanitizeDeposits(r.goalDeposits, goals),
    debtNotes: sanitizeDebtNotes(r.debtNotes),
    equbPaid: Array.isArray(r.equbPaid) ? [...new Set((r.equbPaid as unknown[]).map(String).filter((k) => /^.+:\d+$/.test(k)))].slice(-2000) : [],
    billsPaid: Array.isArray(r.billsPaid) ? [...new Set((r.billsPaid as unknown[]).map(String).filter((k) => /^.+:\d{4}-\d{1,2}$/.test(k)))].slice(-120) : [],
    widgetHiddenAccounts: Array.isArray(r.widgetHiddenAccounts) ? [...new Set((r.widgetHiddenAccounts as unknown[]).filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 80))].slice(0, 100) : [],
    widgetHiddenTypes: Array.isArray(r.widgetHiddenTypes) ? [...new Set((r.widgetHiddenTypes as unknown[]).filter((k): k is string => k === 'BANK' || k === 'WALLET' || k === 'SAVINGS'))] : [],
    widgetAmounts: r.widgetAmounts === 'HIDE' || r.widgetAmounts === 'SHOW' ? r.widgetAmounts : 'FOLLOW',
    taught: sanitizeTaught(r.taught),
    appLock: r.appLock === 'NOW' || r.appLock === 'MINUTE' || r.appLock === 'FIVE' ? r.appLock : 'OFF',
    hideInNotifications: r.hideInNotifications === true,
    blockScreenshots: r.blockScreenshots === true,
    billReminders: r.billReminders !== false,
    notificationsEnabled: r.notificationsEnabled !== false,
    notifyPayments: r.notifyPayments !== false,
    notifyLimits: r.notifyLimits !== false,
    savedViews: sanitizeSavedViews(r.savedViews),
    calendar: r.calendar === 'ETHIOPIAN' || r.calendar === 'ETHIOPIAN_AM' ? r.calendar : 'GREGORIAN',
    amountRules: sanitizeAmountRules(r.amountRules),
    largePayment: Number.isFinite(Number(r.largePayment)) && Number(r.largePayment) > 0 ? Math.round(Number(r.largePayment)) : 0,
    quietHours: sanitizeQuietHours(r.quietHours),
    digest: r.digest === 'DAILY' || r.digest === 'WEEKLY' ? r.digest : 'OFF',
    digestHour: Number.isInteger(r.digestHour) && (r.digestHour as number) >= 0 && (r.digestHour as number) <= 23 ? (r.digestHour as number) : 20,
    dismissed: Array.isArray(r.dismissed) ? [...new Set((r.dismissed as unknown[]).map(String))].slice(-200) : [],
    setupDismissed: r.setupDismissed === true,
    accent: (ACCENTS_KEYS as readonly string[]).includes(r.accent as string) ? (r.accent as AccentKey) : 'green',
    density: r.density === 'compact' ? 'compact' : 'comfortable',
    home: normalizeHomeLayout((r.home as { order?: unknown } | undefined)?.order, (r.home as { hidden?: unknown } | undefined)?.hidden),
    themeMode: r.themeMode === 'light' || r.themeMode === 'dark' ? r.themeMode : 'system',
    hideAmounts: r.hideAmounts === true,
    scanDays: (SCAN_DAY_OPTIONS as readonly number[]).includes(r.scanDays as number) ? (r.scanDays as number) : 60,
  };
}
