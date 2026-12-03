import { formatEtb, Santim } from '@/domain/money';
import { SAVINGS_BUCKET_ID } from '@/domain/budget';
import { logoKeysFor } from '@/domain/known-banks';
import { AccountSummary, accountTitle } from './accounts';
import { BUNDLED_LOGO_IDS } from './bank-logo-ids.generated';
import { dueLabel } from './bills';
import { busiestBuckets } from './bucket-state';
import { BudgetPlan, planCycle } from './pay-cycle';
import { AppSettings } from './settings';
import { Transaction } from '@/domain/transaction';
import { isStale } from './format';

export interface WidgetBank {
  /** The bank's id. */
  provider: string;
  /** A wallet (telebirr, Coop EBirr) or a bank account. */
  kind: 'wallet' | 'bank';
  /** The logo that ships with the app for this bank (a key in assets/banks), drawn when the user has no picture of their own. */
  logoKey?: string;
  /** What to call it: the user's name for the account, or the bank with its last digits. */
  name: string;
  /** One to three letters drawn on the coloured tile. */
  initials: string;
  /** Tile colour, #RRGGBB, dark enough for white letters. */
  color: string;
  /** The balance without the currency, e.g. "1,172.58". */
  balance: string;
  /** The latest message with a balance is old, so it may have changed. */
  stale: boolean;
  /** The user's own picture for this bank (a file name in the app's private folder); the tile shows it instead of the initials. */
  image?: string;
}

/** "Safe to spend today" and how the period is going, for the Today widget. */
export interface WidgetToday {
  /** What is left to spend today, e.g. "1,250.00". Negative when over. */
  safe: string;
  /** Today's share of the plan, e.g. "Daily allowance 1,800.00". */
  allowance: string;
  /** "12 days left" or "Plan ended". */
  caption: string;
  /** How much of the plan's spending budget is used, 0 to 100. */
  usedPct: number;
  over: boolean;
}

export interface WidgetBucket {
  label: string;
  /** How much of the limit is used, 0 to 100 (capped). */
  pct: number;
  spent: string;
  limit: string;
  over: boolean;
}

export interface WidgetBill {
  name: string;
  /** "Due now · 1–5 Nov", "In 3 days · 1 Nov", "Was due 1 Nov". */
  due: string;
  amount: string;
  state: 'OVERDUE' | 'DUE' | 'UPCOMING';
}

export interface WidgetData {
  /** Present when the plan could be worked out (a salary or a month with income). */
  today?: WidgetToday;
  buckets: WidgetBucket[];
  /** Bills not yet paid, most urgent first. */
  bills: WidgetBill[];
  updatedAt: number;
  /** The "hide amounts" setting; the widget masks balances until its eye is tapped. */
  hidden: boolean;
  title: string;
  /** All shown balances added together, e.g. "4,300.00 ETB". */
  total: string;
  banks: WidgetBank[];
  /** Accounts that did not fit. */
  more: number;
}

/** Words that say what kind of thing it is, not which one, so they are left out of the initials. */
const FILLER = new Set(['bank', 'of', 'wallet', 'the', 'and', 'super', 'app']);

/** "CBE" stays CBE; "Awash Bank" is AW; "Coop Bank of Oromia" is CO; "telebirr" is TE. */
export function initialsOf(label: string): string {
  const clean = label.replace(/[^\p{L}\p{N} ]/gu, ' ').trim();
  if (/^[A-Z0-9]{2,3}$/.test(clean)) return clean;
  const words = clean.split(/\s+/).filter((w) => w && !FILLER.has(w.toLowerCase()));
  const use = words.length > 0 ? words : clean.split(/\s+/).filter(Boolean);
  if (use.length === 0) return '•';
  return (use.length === 1 ? use[0]!.slice(0, 2) : use[0]![0]! + use[1]![0]!).toUpperCase();
}

/** Colours with at least 4.5:1 contrast against white letters. A bank always gets the same one. */
export const TILE_COLORS = ['#2563EB', '#7C3AED', '#047857', '#B45309', '#BE185D', '#0F766E', '#C2410C', '#4D7C0F'] as const;

/** The letters on a tile, in the app as on the widget. */
export const TILE_TEXT = '#FFFFFF';

export function tileColor(key: string): string {
  let sum = 0;
  for (const ch of key) sum = (sum * 31 + ch.charCodeAt(0)) >>> 0;
  return TILE_COLORS[sum % TILE_COLORS.length]!;
}

export type WidgetCategory = 'BANK' | 'WALLET' | 'SAVINGS';

export const WIDGET_CATEGORIES: ReadonlyArray<{ key: WidgetCategory; label: string }> = [
  { key: 'BANK', label: 'Bank accounts' },
  { key: 'WALLET', label: 'Wallets' },
  { key: 'SAVINGS', label: 'Savings' },
];

/** Which kind of account this is for the widget: savings first (whatever the bank), then wallets such as telebirr, then bank accounts. */
export function accountCategory(a: Pick<AccountSummary, 'kind' | 'account'>): WidgetCategory {
  return a.account?.type === 'SAVINGS' ? 'SAVINGS' : a.kind === 'wallet' ? 'WALLET' : 'BANK';
}

/** Whether the widget shows an account: its bank, its kind and the account itself must all be left on. */
export function widgetShows(
  a: AccountSummary,
  choices: { providers: readonly { id: string; onWidget?: boolean }[]; widgetHiddenAccounts: readonly string[]; widgetHiddenTypes: readonly string[] },
): boolean {
  return choices.providers.find((p) => p.id === a.provider)?.onWidget !== false && !choices.widgetHiddenTypes.includes(accountCategory(a)) && !choices.widgetHiddenAccounts.includes(a.key);
}

const plain = (amount: Santim): string => formatEtb(amount).replace(/\s*ETB$/, '');

/**
 * What the home-screen widget shows: every account with a known balance, spending accounts first and biggest first,
 * as many as fit (`max`), the rest counted. The balances are the latest from the messages, so each row says when it
 * is stale. Pure, so the app, the background check and the tests all build the same thing.
 */
export function buildWidgetData(
  accounts: readonly AccountSummary[],
  options: { hidden: boolean; now?: Date; providerLabel: (providerId: string) => string; title: (a: AccountSummary) => string; imageFor?: (providerId: string) => string | undefined; logoKeyFor?: (providerId: string, kind: 'wallet' | 'bank', accountName?: string) => string | undefined; includeProvider?: (providerId: string) => boolean; includeAccount?: (account: AccountSummary) => boolean; plan?: BudgetPlan; max?: number },
): WidgetData {
  const now = options.now ?? new Date();
  const max = options.max ?? 4;
  const included = accounts.filter((a) => (options.includeProvider?.(a.provider) ?? true) && (options.includeAccount?.(a) ?? true));
  const known = included
    .filter((a) => a.balance !== undefined)
    .sort((a, b) => Number(a.account?.type === 'SAVINGS') - Number(b.account?.type === 'SAVINGS') || b.balance! - a.balance!);
  const shown = known.slice(0, max);
  return {
    ...fromPlan(options.plan),
    updatedAt: now.getTime(),
    hidden: options.hidden,
    // With some banks left out, the total is of the chosen ones, and says so.
    title: included.length < accounts.length ? 'Selected accounts' : 'All accounts',
    total: formatEtb(known.reduce((s, a) => s + a.balance!, 0)),
    banks: shown.map((a) => ({
      provider: a.provider,
      kind: a.kind,
      logoKey: options.logoKeyFor?.(a.provider, a.kind, a.account?.name),
      name: options.title(a),
      initials: initialsOf(options.providerLabel(a.provider)),
      color: tileColor(a.provider),
      balance: plain(a.balance!),
      stale: isStale(a.asOf, now),
      image: options.imageFor?.(a.provider),
    })),
    more: Math.max(known.length - shown.length, 0),
  };
}

/** The Today, Buckets and Bills parts of the widget payload, from the current plan. Empty when there is no plan. */
export function fromPlan(plan: BudgetPlan | undefined): { today?: WidgetToday; buckets: WidgetBucket[]; bills: WidgetBill[] } {
  if (!plan) return { buckets: [], bills: [] };
  const { cycle } = plan;
  const hasBudget = plan.spendBudget > 0;
  const safe = cycle.daysLeft > 0 ? plan.leftToday : plan.remaining;
  const today: WidgetToday | undefined = hasBudget
    ? {
        safe: plain(safe),
        allowance: cycle.daysLeft > 0 ? `Daily allowance ${plain(plan.dailyAllowance)}` : 'Left in this plan',
        caption: cycle.daysLeft > 0 ? `${cycle.daysLeft} day${cycle.daysLeft === 1 ? '' : 's'} left` : 'Plan ended',
        usedPct: Math.min(100, Math.max(0, Math.round((plan.spent / plan.spendBudget) * 100))),
        over: safe < 0,
      }
    : undefined;

  const buckets = busiestBuckets(plan.summary.buckets.filter((b) => b.id !== SAVINGS_BUCKET_ID && b.allocated > 0), 4)
    .map((b) => ({
      label: b.label,
      pct: Math.min(100, Math.max(0, Math.round(((b.spent + b.saved) / b.allocated) * 100))),
      spent: plain(b.spent + b.saved),
      limit: plain(b.allocated),
      over: b.overspent,
    }));

  const bills = plan.bills
    .filter((o) => o.state !== 'PAID')
    .sort((a, b) => Number(b.state === 'OVERDUE') - Number(a.state === 'OVERDUE') || Number(b.state === 'DUE') - Number(a.state === 'DUE') || a.start.getTime() - b.start.getTime())
    .slice(0, 3)
    .map((o) => ({ name: o.bill.name, due: dueLabel(o), amount: plain(o.bill.amount), state: o.state as WidgetBill['state'] }));

  return { today, buckets, bills };
}

/** The plan the Today, Buckets and Bills widgets are drawn from: the same one Home shows, from the user's settings. */
export function widgetPlan(txs: readonly Transaction[], settings: AppSettings, now: Date = new Date()): BudgetPlan {
  return planCycle(txs, {
    buckets: settings.buckets,
    base: settings.budgetBase,
    period: settings.budgetPeriod,
    now,
    savingsFromSalaryOnly: settings.savingsFromSalaryOnly,
    payWindow: settings.payday,
    bills: settings.bills,
    billsPaid: settings.billsPaid,
    equbs: settings.equbs,
    equbPaid: settings.equbPaid,
    equbMissed: settings.equbMissed,
    bucketMoves: settings.bucketMoves,
    monthlyPayees: settings.monthlyPayees,
    goals: settings.goals,
    goalDeposits: settings.goalDeposits,
  });
}

/**
 * The key of the logo that ships with the app for this account, if there is one and the person has not chosen initials.
 * A wallet account uses its own logo (Coop's EBirr) when there is one, and its bank's otherwise.
 */
export function shippedLogoKey(
  provider: { id: string; label: string; senders: readonly string[]; useInitials?: boolean } | undefined,
  shipped: readonly string[],
  kind?: 'wallet' | 'bank',
  accountName?: string,
): string | undefined {
  if (!provider || provider.useInitials === true) return undefined;
  return logoKeysFor(provider, kind, accountName).find((k) => shipped.includes(k));
}

/** How the widgets treat amounts: follow the app's "Hide amounts", always hide them, or always show them. */
export type WidgetAmounts = 'FOLLOW' | 'HIDE' | 'SHOW';

export const WIDGET_AMOUNT_CHOICES: ReadonlyArray<{ key: WidgetAmounts; label: string }> = [
  { key: 'FOLLOW', label: 'Like the app' },
  { key: 'HIDE', label: 'Always hide' },
  { key: 'SHOW', label: 'Always show' },
];

/** Whether the widgets start with amounts masked (the eye on a widget reveals them for a moment). */
export const widgetHidden = (settings: { widgetAmounts: WidgetAmounts; hideAmounts: boolean }): boolean =>
  settings.widgetAmounts === 'HIDE' || (settings.widgetAmounts === 'FOLLOW' && settings.hideAmounts);

/** The widgets are always dark, so a preview in the app draws them in these colours whatever the app's theme. */
export const WIDGET_COLORS = {
  background: '#141B2F',
  border: '#2A3558',
  text: '#F2F5FF',
  muted: '#9AA4C2',
  green: '#4ADE80',
  red: '#F87171',
  amber: '#FBBF24',
  track: '#2A3558',
} as const;

/** Everything the widgets show, from the accounts, transactions and the user's settings; the app, the background check and the Widgets page all use this. */
export function widgetDataFor(accounts: readonly AccountSummary[], txs: readonly Transaction[], settings: AppSettings, now: Date = new Date()): WidgetData {
  const provider = (id: string) => settings.providers.find((p) => p.id === id);
  const label = (id: string) => provider(id)?.label ?? id;
  return buildWidgetData(accounts, {
    now,
    hidden: widgetHidden(settings),
    providerLabel: label,
    title: (a) => accountTitle(a, label),
    imageFor: (id) => provider(id)?.image,
    logoKeyFor: (id, kind, name) => shippedLogoKey(provider(id), BUNDLED_LOGO_IDS, kind, name),
    includeAccount: (a) => widgetShows(a, settings),
    plan: widgetPlan(txs, settings, now),
  });
}
