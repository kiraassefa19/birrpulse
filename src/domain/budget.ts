/** Buckets are user-defined; the defaults keep stable ids so saved choices survive upgrades. */
export type BucketId = string;

/** How a bucket's monthly limit is set: a share of income, or a fixed amount of money. */
export type BucketMode = 'PERCENT' | 'AMOUNT';

export interface BucketConfig {
  id: BucketId;
  label: string;
  /** Limit as a share of income, 0..1, when `mode` is PERCENT (the default). Zero for fixed-amount buckets. */
  share: number;
  /** Limit as money per budget period (in santim), when `mode` is AMOUNT. */
  amount?: number;
  mode?: BucketMode;
  color: string;
  /** Lower-case words; a payee containing one is suggested into this bucket. */
  keywords: string[];
  /** Name of the icon drawn for the bucket; unknown names fall back to the bucket's default icon. */
  icon?: string;
  /** Money left unspent last period is added to this period's limit. Never applies to Savings. */
  rollover?: boolean;
  /**
   * Paid once a month (rent, utilities, school fees): the whole limit is set aside from day one, so it is never spread
   * over the days as spending money, and paying it never counts as spending fast. Unset means the default for the id.
   */
  fixed?: boolean;
}

export const BUCKET_PALETTE = ['#60A5FA', '#F59E0B', '#A78BFA', '#34D399', '#F472B6', '#22D3EE', '#FB923C', '#A3E635', '#FACC15', '#E879F9', '#94A3B8'] as const;

/** Icons a bucket can show, in the order the picker offers them. Names match the presentation icon set. */
export const BUCKET_ICONS = ['home', 'cart', 'cup', 'bus', 'bolt', 'heart', 'book', 'gift', 'bag', 'piggy', 'sparkle', 'briefcase', 'tag'] as const;
export type BucketIcon = (typeof BUCKET_ICONS)[number];

const SAVINGS_BUCKET: BucketConfig = { id: 'SAVINGS', label: 'Savings', share: 0.15, color: '#A78BFA', icon: 'piggy', keywords: ['saving', 'equb', 'invest'] };

/**
 * Money moved between buckets for one budget period, e.g. covering an overspent Eating out from Shopping's room.
 * It only changes that period's limits; next period starts from the plan again.
 */
export interface BucketMove {
  id: string;
  /** First day of the budget period it applies to, as YYYY-MM-DD. */
  period: string;
  from: BucketId;
  to: BucketId;
  /** Santim. */
  amount: number;
}

/** Buckets that are usually paid once a month, so they start out as fixed costs (see BucketConfig.fixed). */
const FIXED_BY_DEFAULT: ReadonlySet<BucketId> = new Set(['HOUSING', 'UTILITIES', 'EDUCATION']);

/** Whether a bucket is a monthly fixed cost: the user's choice, else the default for its id. Savings never is. */
export const isFixedBucket = (b: Pick<BucketConfig, 'id' | 'fixed'>): boolean => b.id !== 'SAVINGS' && (b.fixed ?? FIXED_BY_DEFAULT.has(b.id));

/** The catch-all for spending that fits nowhere else, like a transfer to a person. It has no keywords on purpose. */
export const OTHER_BUCKET_ID: BucketId = 'OTHER';

/**
 * Everyday spending categories, the default for new installs. Shares follow a typical urban household (rent the
 * biggest, savings kept at 15%) and add up to 100. Keywords match the start of a word in the payee's name, so short
 * ones like "bar" don't catch "Mubarek" (see categorization.ts).
 */
export const DEFAULT_BUCKETS: readonly BucketConfig[] = [
  { id: 'HOUSING', label: 'Housing', share: 0.22, color: '#60A5FA', icon: 'home', keywords: ['rent', 'landlord', 'condominium', 'real estate', 'apartment'] },
  {
    id: 'GROCERIES', label: 'Groceries', share: 0.15, color: '#34D399', icon: 'cart',
    keywords: ['supermarket', 'grocery', 'groceries', 'market', 'mini market', 'shemachoch', 'gebeya', 'butcher', 'bakery', 'fruit', 'vegetable', 'fresh corner'],
  },
  {
    id: 'FOOD', label: 'Eating out', share: 0.07, color: '#F59E0B', icon: 'cup',
    keywords: ['cafe', 'café', 'coffee', 'buna', 'restaurant', 'pizza', 'burger', 'kitfo', 'juice', 'pastry', 'cake', 'lounge', 'bar', 'food', 'tomoca', 'kaldi'],
  },
  {
    id: 'TRANSPORT', label: 'Transport', share: 0.08, color: '#22D3EE', icon: 'bus',
    keywords: ['transport', 'ride', 'taxi', 'feres', 'zayride', 'fuel', 'petrol', 'benzine', 'gas station', 'parking', 'garage', 'car wash', 'airline', 'selam bus', 'sky bus'],
  },
  {
    id: 'UTILITIES', label: 'Utilities', share: 0.07, color: '#FACC15', icon: 'bolt',
    keywords: ['ethio telecom', 'telecom', 'safaricom', 'electric', 'eeu', 'water', 'aawsa', 'internet', 'wifi', 'dstv', 'gotv', 'canal+', 'airtime'],
  },
  { id: 'HEALTH', label: 'Health', share: 0.04, color: '#F472B6', icon: 'heart', keywords: ['pharmacy', 'pharma', 'clinic', 'hospital', 'medical', 'health', 'laboratory', 'diagnostic', 'dental', 'optical'] },
  { id: 'EDUCATION', label: 'Education', share: 0.04, color: '#A3E635', icon: 'book', keywords: ['school', 'academy', 'college', 'university', 'kindergarten', 'tuition', 'tutor', 'training'] },
  {
    id: 'FAMILY', label: 'Family & giving', share: 0.06, color: '#FB923C', icon: 'gift',
    keywords: ['iddir', 'idir', 'edir', 'mahber', 'mahiber', 'church', 'mosque', 'tithe', 'asrat', 'gift', 'wedding', 'donation', 'charity'],
  },
  {
    id: 'SHOPPING', label: 'Shopping & fun', share: 0.07, color: '#E879F9', icon: 'bag',
    keywords: ['shop', 'mall', 'boutique', 'fashion', 'cloth', 'shoe', 'electronics', 'salon', 'barber', 'beauty', 'cosmetic', 'cinema', 'movie', 'gym', 'fitness'],
  },
  { id: OTHER_BUCKET_ID, label: 'Other', share: 0.05, color: '#94A3B8', icon: 'tag', keywords: [] },
  SAVINGS_BUCKET,
];

/** The original three-bucket 50 / 30 / 20 plan. Existing installs keep it until they pick another template. */
export const CLASSIC_BUCKETS: readonly BucketConfig[] = [
  {
    id: 'NEEDS', label: 'Needs', share: 0.5, color: '#60A5FA', icon: 'home',
    keywords: ['rent', 'pharmacy', 'clinic', 'hospital', 'ethio telecom', 'electric', 'water', 'supermarket', 'market', 'transport', 'ride', 'school'],
  },
  {
    id: 'WANTS', label: 'Wants', share: 0.3, color: '#F59E0B', icon: 'sparkle',
    keywords: ['cafe', 'coffee', 'restaurant', 'pizza', 'cinema', 'movie', 'bar', 'shop', 'mall', 'gift'],
  },
  { ...SAVINGS_BUCKET, share: 0.2 },
];

export interface BucketTemplate {
  id: 'CATEGORIES' | 'CLASSIC';
  label: string;
  hint: string;
  buckets: readonly BucketConfig[];
}

export const BUCKET_TEMPLATES: readonly BucketTemplate[] = [
  { id: 'CATEGORIES', label: 'Everyday categories', hint: 'Housing, groceries, eating out, transport, utilities and more', buckets: DEFAULT_BUCKETS },
  { id: 'CLASSIC', label: 'Needs / Wants / Savings', hint: 'Three broad buckets, split 50 / 30 / 20', buckets: CLASSIC_BUCKETS },
];

/** The template a set of buckets was made from, judged by its ids in order, or undefined once it has been changed. */
export const templateOf = (buckets: readonly Pick<BucketConfig, 'id'>[]): BucketTemplate | undefined =>
  BUCKET_TEMPLATES.find((t) => t.buckets.length === buckets.length && t.buckets.every((b, i) => buckets[i]!.id === b.id));

const isBucketIcon = (name: string | undefined): name is BucketIcon => !!name && (BUCKET_ICONS as readonly string[]).includes(name);

/** The icon to draw: the bucket's own choice, else the default for its id (older saved buckets have none), else a tag. */
export function bucketIcon(b: Pick<BucketConfig, 'id' | 'icon'>): BucketIcon {
  if (isBucketIcon(b.icon)) return b.icon;
  const known = [...DEFAULT_BUCKETS, ...CLASSIC_BUCKETS].find((d) => d.id === b.id)?.icon;
  return isBucketIcon(known) ? known : 'tag';
}

/** A fresh, editable copy of a set of buckets. */
export const cloneBuckets = (buckets: readonly BucketConfig[]): BucketConfig[] => buckets.map((b) => ({ ...b, keywords: [...b.keywords] }));

/** Where airtime top-ups go: the first of these the user still has. */
export const AIRTIME_BUCKET_IDS: readonly BucketId[] = ['UTILITIES', 'NEEDS'];
/** The bucket that counts money the user moves into savings. */
export const SAVINGS_BUCKET_ID: BucketId = 'SAVINGS';

export const bucketMode = (b: Pick<BucketConfig, 'mode'>): BucketMode => b.mode ?? 'PERCENT';

/** Shares are compared in whole percent to avoid float noise from user input. Only percentage buckets count. */
export const totalPercent = (buckets: readonly Pick<BucketConfig, 'share' | 'mode'>[]): number =>
  Math.round(buckets.filter((b) => bucketMode(b) === 'PERCENT').reduce((s, b) => s + b.share * 100, 0));

/** Money set aside in fixed-amount buckets (santim). */
export const fixedTotal = (buckets: readonly Pick<BucketConfig, 'amount' | 'mode'>[]): number =>
  buckets.filter((b) => bucketMode(b) === 'AMOUNT').reduce((s, b) => s + (b.amount ?? 0), 0);

/** The limit of one bucket for a budget base (santim): its fixed amount, or its share of the base. */
export const allocatedFor = (b: Pick<BucketConfig, 'share' | 'amount' | 'mode'>, base: number): number =>
  bucketMode(b) === 'AMOUNT' ? Math.max(0, Math.round(b.amount ?? 0)) : Math.round(base * b.share);

/**
 * Percentages may add up to less than 100%, and what is left is simply unplanned: nobody has to account for every birr
 * before they can save a change. They can never add up to more than 100%.
 */
export function validateBuckets(buckets: readonly BucketConfig[]): void {
  if (buckets.length === 0) throw new Error('At least one bucket is required');
  const ids = new Set(buckets.map((b) => b.id));
  if (ids.size !== buckets.length) throw new Error('Bucket ids must be unique');
  if (buckets.some((b) => !b.label.trim())) throw new Error('Every bucket needs a name');
  if (buckets.some((b) => b.share < 0)) throw new Error('Bucket shares cannot be negative');
  if (buckets.some((b) => bucketMode(b) === 'AMOUNT' && !((b.amount ?? 0) >= 0))) throw new Error('Bucket amounts cannot be negative');
  const total = totalPercent(buckets);
  if (total > 100) throw new Error(`Percentages add up to ${total}%, more than 100%`);
}

export function newBucketId(label: string, existing: readonly BucketConfig[]): BucketId {
  const base = label.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'BUCKET';
  const taken = new Set(existing.map((b) => b.id));
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
  return id;
}

export const parseKeywords = (text: string): string[] =>
  [...new Set(text.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean))];
