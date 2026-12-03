import { summarizePeriod } from '@/application/analytics/analytics-service';
import { assignBucket, EMPTY_RULES, knownMerchant, suggestBucket } from '@/application/categorization';
import { addKeyword, suggestKeywords, suggestPayeeRules } from '@/application/learn-buckets';
import { STEP, ONBOARDING_STEPS } from '@/application/onboarding';
import { planCycle } from '@/application/pay-cycle';
import { sanitizeSettings } from '@/application/settings';
import { BUCKET_ICONS, BucketConfig, bucketIcon, CLASSIC_BUCKETS, cloneBuckets, DEFAULT_BUCKETS, OTHER_BUCKET_ID, templateOf } from '@/domain/budget';
import { KNOWN_MERCHANTS } from '@/domain/merchants';
import { Transaction } from '@/domain/transaction';
import { ICON_NAMES } from '@/presentation/ui/icons';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 10_000, occurredAt: new Date(2026, 9, 5, 12), sourceSmsId: `s${n}`, isInternal: false, ...o,
});
const debit = (counterparty: string) => ({ direction: 'DEBIT' as const, kind: 'PAYMENT' as const, counterparty, isInternal: false });

describe('the Other bucket', () => {
  it('is in the defaults with a share but no keywords, so nothing lands there by itself', () => {
    const other = DEFAULT_BUCKETS.find((b) => b.id === OTHER_BUCKET_ID)!;
    expect(other.share).toBeGreaterThan(0);
    expect(other.keywords).toEqual([]);
  });
});

describe('bucket icons', () => {
  it('only offers icons the app can draw', () => {
    for (const name of BUCKET_ICONS) expect(ICON_NAMES).toContain(name);
  });

  it('gives every default a distinct icon', () => {
    const icons = DEFAULT_BUCKETS.map(bucketIcon);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('falls back to the default for its id, then to a tag, for buckets saved before icons existed', () => {
    expect(bucketIcon({ id: 'GROCERIES' })).toBe('cart');
    expect(bucketIcon({ id: 'NEEDS', icon: 'not-an-icon' })).toBe('home');
    expect(bucketIcon({ id: 'MY_OWN' })).toBe('tag');
  });

  it('survive a save and reload, along with carry-over', () => {
    const buckets = cloneBuckets(DEFAULT_BUCKETS).map((b) => (b.id === 'HEALTH' ? { ...b, icon: 'gift', rollover: true } : b.id === 'SAVINGS' ? { ...b, rollover: true } : b));
    const back = sanitizeSettings(JSON.parse(JSON.stringify({ buckets }))).buckets;
    expect(back.find((b) => b.id === 'HEALTH')).toMatchObject({ icon: 'gift', rollover: true });
    expect(back.find((b) => b.id === 'SAVINGS')!.rollover).toBeUndefined(); // savings never carries over
  });
});

describe('templates', () => {
  it('recognises an untouched template by its buckets', () => {
    expect(templateOf(DEFAULT_BUCKETS)?.id).toBe('CATEGORIES');
    expect(templateOf(CLASSIC_BUCKETS)?.id).toBe('CLASSIC');
    expect(templateOf(DEFAULT_BUCKETS.slice(1))).toBeUndefined();
  });
});

describe('known merchants', () => {
  it('fill in when no keyword matches', () => {
    expect(knownMerchant('SHOA SHOPPING CENTER BOLE')?.label).toBe('Supermarkets');
    expect(suggestBucket(debit('Yango Ethiopia'))).toBe('TRANSPORT');
    expect(suggestBucket(debit('MultiChoice Ethiopia'))).toBe('UTILITIES');
  });

  it('map to the classic plan too', () => {
    expect(suggestBucket(debit('Yango Ethiopia'), CLASSIC_BUCKETS)).toBe('NEEDS');
    expect(suggestBucket(debit('Galani Coffee'), CLASSIC_BUCKETS)).toBe('WANTS');
  });

  it('never beat a keyword the user can see and change', () => {
    const mine = cloneBuckets(DEFAULT_BUCKETS).map((b) => (b.id === 'FAMILY' ? { ...b, keywords: [...b.keywords, 'yango'] } : b));
    expect(suggestBucket(debit('Yango Ethiopia'), mine)).toBe('FAMILY');
  });

  it('need a whole word for short names', () => {
    expect(knownMerchant('Nocturne Lounge')).toBeUndefined();
    expect(knownMerchant('NOC Megenagna')?.label).toBe('Fuel stations');
  });

  it('point only at buckets that exist in one of the templates', () => {
    const ids = new Set([...DEFAULT_BUCKETS, ...CLASSIC_BUCKETS].map((b) => b.id));
    for (const m of KNOWN_MERCHANTS) expect(m.buckets.every((id) => ids.has(id))).toBe(true);
  });
});

describe('carrying over what was left', () => {
  const buckets: BucketConfig[] = [
    { id: 'HEALTH', label: 'Health', share: 0, mode: 'AMOUNT', amount: 100_000, color: '#fff', keywords: [], rollover: true },
    { id: 'FOOD', label: 'Food', share: 0, mode: 'AMOUNT', amount: 100_000, color: '#fff', keywords: [] },
  ];
  const sep = (amount: number, bucket: string) => tx({ amount, bucket, occurredAt: new Date(2026, 8, 10) });
  const oct = (amount: number, bucket: string) => tx({ amount, bucket, occurredAt: new Date(2026, 9, 10) });
  const summary = (txs: Transaction[]) => summarizePeriod(txs, new Date(2026, 9, 1), new Date(2026, 10, 1), buckets, 'ALL', true, new Date(2026, 8, 1));
  const by = (s: ReturnType<typeof summary>, id: string) => s.buckets.find((b) => b.id === id)!;

  it('adds last period\'s unspent money to this period\'s limit, for buckets that ask for it', () => {
    const s = summary([sep(30_000, 'HEALTH'), sep(30_000, 'FOOD'), oct(10_000, 'HEALTH')]);
    expect(by(s, 'HEALTH')).toMatchObject({ carried: 70_000, allocated: 170_000, remaining: 160_000 });
    expect(by(s, 'FOOD')).toMatchObject({ carried: 0, allocated: 100_000 });
  });

  it('never carries overspending, and only looks one period back', () => {
    expect(by(summary([sep(150_000, 'HEALTH')]), 'HEALTH').carried).toBe(0);
    const s = summarizePeriod([sep(0, 'HEALTH')], new Date(2026, 9, 1), new Date(2026, 10, 1), buckets);
    expect(by(s, 'HEALTH').carried).toBe(0); // no previous period given
  });

  it('raises the payday plan\'s budget', () => {
    const plain = planCycle([], { buckets: buckets.map((b) => ({ ...b, rollover: false })), now: new Date(2026, 9, 15) });
    const carried = planCycle([], { buckets, now: new Date(2026, 9, 15) });
    expect(carried.spendBudget - plain.spendBudget).toBe(100_000); // nothing spent in September
  });
});

describe('learning from choices made by hand', () => {
  const buckets = cloneBuckets(DEFAULT_BUCKETS);

  it('offers to always file a payee the user keeps sorting the same way', () => {
    const a = tx({ counterparty: 'Abel Tesfaye' });
    const b = tx({ counterparty: 'ABEL TESFAYE ' });
    let rules = assignBucket(EMPTY_RULES, a, 'FAMILY', false);
    expect(suggestPayeeRules([a, b], rules, buckets, [])).toEqual([]); // once is not a habit
    rules = assignBucket(rules, b, 'FAMILY', false);
    expect(suggestPayeeRules([a, b], rules, buckets, [])).toEqual([expect.objectContaining({ kind: 'learnPayee', payee: 'Abel Tesfaye', bucketId: 'FAMILY', count: 2 })]);
  });

  it('stays quiet when the choices disagree, a rule already exists, or the user said no', () => {
    const a = tx({ counterparty: 'Abel' });
    const b = tx({ counterparty: 'Abel' });
    const mixed = assignBucket(assignBucket(EMPTY_RULES, a, 'FAMILY', false), b, 'OTHER', false);
    expect(suggestPayeeRules([a, b], mixed, buckets, [])).toEqual([]);
    const same = assignBucket(assignBucket(EMPTY_RULES, a, 'FAMILY', false), b, 'FAMILY', false);
    expect(suggestPayeeRules([a, b], { ...same, byCounterparty: { abel: 'FAMILY' } }, buckets, [])).toEqual([]);
    expect(suggestPayeeRules([a, b], same, buckets, ['learn:payee:abel:FAMILY'])).toEqual([]);
  });

  it('offers a keyword shared by payees filed in the same bucket', () => {
    const rules = { ...EMPTY_RULES, byCounterparty: { 'lewis pets bole': 'OTHER', 'lewis pets cmc': 'OTHER' } };
    const found = suggestKeywords([], rules, buckets, []);
    expect(found).toEqual([expect.objectContaining({ kind: 'learnKeyword', keyword: 'lewis', bucketId: 'OTHER' }), expect.objectContaining({ keyword: 'pets' })]);
  });

  it('skips words used in other buckets, already-known keywords, filler words and the user\'s own name', () => {
    const rules = { ...EMPTY_RULES, byCounterparty: { 'lewis pets bole': 'OTHER', 'lewis pets cmc': 'OTHER', 'lewis cafe': 'FOOD', 'abebe supermarket plc': 'GROCERIES', 'abebe supermarket two plc': 'GROCERIES' } };
    const words = suggestKeywords([], rules, buckets, [], 'Abebe Kebede').map((s) => (s.kind === 'learnKeyword' ? s.keyword : ''));
    expect(words).toEqual(['pets']);
  });

  it('adds an accepted keyword to that bucket only, once', () => {
    const next = addKeyword(addKeyword(buckets, 'OTHER', 'pets'), 'OTHER', 'pets');
    expect(next.find((b) => b.id === 'OTHER')!.keywords).toEqual(['pets']);
    expect(next.find((b) => b.id === 'FOOD')!.keywords).toEqual(buckets.find((b) => b.id === 'FOOD')!.keywords);
  });
});

describe('onboarding', () => {
  it('asks for the budget plan before SMS access, which stays last', () => {
    expect(STEP.BUDGET).toBeLessThan(STEP.ACCESS);
    expect(STEP.ACCESS).toBe(ONBOARDING_STEPS - 1);
  });
});
