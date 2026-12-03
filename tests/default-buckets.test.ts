import { billTemplateBucket, BILL_TEMPLATES } from '@/application/bills';
import { busiestBuckets, splitQuietBuckets } from '@/application/bucket-state';
import { bucketForName, keywordScore, suggestBucket } from '@/application/categorization';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { BUCKET_PALETTE, BUCKET_TEMPLATES, CLASSIC_BUCKETS, DEFAULT_BUCKETS, isFixedBucket, SAVINGS_BUCKET_ID, validateBuckets } from '@/domain/budget';

const debit = (counterparty: string, kind: 'PAYMENT' | 'AIRTIME' = 'PAYMENT') => ({ direction: 'DEBIT' as const, kind, counterparty, isInternal: false });

describe('default buckets', () => {
  it('are everyday categories that add up to 100% and keep a Savings bucket', () => {
    expect(DEFAULT_BUCKETS.map((b) => b.id)).toEqual(['HOUSING', 'GROCERIES', 'FOOD', 'TRANSPORT', 'UTILITIES', 'HEALTH', 'EDUCATION', 'FAMILY', 'SHOPPING', 'OTHER', 'SAVINGS']);
    expect(() => validateBuckets(DEFAULT_BUCKETS)).not.toThrow();
    expect(DEFAULT_BUCKETS.some((b) => b.id === SAVINGS_BUCKET_ID)).toBe(true);
  });

  it('each get their own colour from the palette', () => {
    const colors = DEFAULT_BUCKETS.map((b) => b.color);
    expect(new Set(colors).size).toBe(colors.length);
    expect(colors.every((c) => (BUCKET_PALETTE as readonly string[]).includes(c))).toBe(true);
  });

  it('are what a new install starts with', () => {
    expect(cloneDefaults().buckets.map((b) => b.id)).toEqual(DEFAULT_BUCKETS.map((b) => b.id));
  });

  it('leave an existing Needs / Wants / Savings setup alone', () => {
    expect(sanitizeSettings({ buckets: CLASSIC_BUCKETS }).buckets.map((b) => b.id)).toEqual(['NEEDS', 'WANTS', 'SAVINGS']);
  });

  it('offer both plans as valid templates', () => {
    for (const t of BUCKET_TEMPLATES) expect(() => validateBuckets(t.buckets)).not.toThrow();
  });
});

describe('suggesting a bucket from the payee', () => {
  it.each([
    ['Landlord Rent', 'HOUSING'],
    ['Shoa Supermarket', 'GROCERIES'],
    ['Kebele Shemachoch', 'GROCERIES'],
    ['Tomoca Coffee', 'FOOD'],
    ['Feres Ride', 'TRANSPORT'],
    ['NOC Fuel Station', 'TRANSPORT'],
    ['Ethio Telecom', 'UTILITIES'],
    ['Ethiopian Electric Utility', 'UTILITIES'],
    ['Bethel Pharmacy', 'HEALTH'],
    ['Hope Academy', 'EDUCATION'],
    ['Sefer Iddir', 'FAMILY'],
    ['Edna Mall', 'SHOPPING'],
    ['Equb Savings', 'SAVINGS'],
  ])('%s goes to %s', (name, id) => expect(suggestBucket(debit(name))).toBe(id));

  it('does not match a short keyword hidden inside a person\'s name', () => {
    expect(suggestBucket(debit('Mubarek Ahmed'))).toBeUndefined(); // "bar"
    expect(suggestBucket(debit('Abebe Tadesse'))).toBeUndefined();
  });

  it('prefers the longer keyword when two buckets match', () => {
    expect(bucketForName('Sami Barber Shop')).toBe('SHOPPING'); // "barber" beats "bar"
    expect(bucketForName('Fresh Corner Supermarket')).toBe('GROCERIES');
  });

  it('still finds long keywords run together with other words', () => {
    expect(keywordScore('shoasupermarket', 'supermarket')).toBeGreaterThan(0);
    expect(keywordScore('mubarek', 'bar')).toBe(0);
    expect(keywordScore('bar & lounge', 'bar')).toBeGreaterThan(keywordScore('shoasupermarket', 'supermarket'));
  });

  it('files airtime under Utilities, or Needs on the classic plan', () => {
    expect(suggestBucket(debit('', 'AIRTIME'))).toBe('UTILITIES');
    expect(suggestBucket(debit('', 'AIRTIME'), CLASSIC_BUCKETS)).toBe('NEEDS');
  });
});

describe('bill templates', () => {
  it('start in the bucket their name fits', () => {
    const pick = (name: string) => billTemplateBucket(name, DEFAULT_BUCKETS);
    expect(BILL_TEMPLATES.map((t) => [t.name, pick(t.name)])).toEqual([
      ['Rent', 'HOUSING'], ['Electricity', 'UTILITIES'], ['Water', 'UTILITIES'], ['Internet', 'UTILITIES'], ['School fees', 'EDUCATION'],
    ]);
  });

  it('fall back to Needs on the classic plan', () => {
    expect(billTemplateBucket('Internet', CLASSIC_BUCKETS)).toBe('NEEDS');
  });
});

describe('fitting many buckets on small screens', () => {
  const b = (id: string, spent: number, allocated = 1000, saved = 0) => ({ id, spent, saved, allocated });

  it('folds away untouched buckets only when there are many', () => {
    const few = [b('A', 0), b('B', 5)];
    expect(splitQuietBuckets(few)).toEqual({ active: few, quiet: [] });
    const many = [b('A', 0), b('B', 5), b('C', 0), b('D', 0, 1000, 20), b('E', 0)];
    const { active, quiet } = splitQuietBuckets(many);
    expect(active.map((x) => x.id)).toEqual(['B', 'D']);
    expect(quiet.map((x) => x.id)).toEqual(['A', 'C', 'E']);
  });

  it('picks the buckets nearest their limit, in the user\'s order', () => {
    const list = [b('A', 100), b('B', 900), b('C', 0), b('D', 500), b('E', 1200)];
    expect(busiestBuckets(list, 3).map((x) => x.id)).toEqual(['B', 'D', 'E']);
  });
});

describe('monthly fixed-cost buckets', () => {
  it('start as Housing, Utilities and Education, never Savings, and the choice survives a reload', () => {
    expect(DEFAULT_BUCKETS.filter(isFixedBucket).map((b) => b.id)).toEqual(['HOUSING', 'UTILITIES', 'EDUCATION']);
    expect(isFixedBucket({ id: 'SAVINGS', fixed: true })).toBe(false);
    const edited = DEFAULT_BUCKETS.map((b) => (b.id === 'HOUSING' ? { ...b, fixed: false } : b.id === 'FOOD' ? { ...b, fixed: true } : b));
    const back = sanitizeSettings(JSON.parse(JSON.stringify({ buckets: edited }))).buckets;
    expect(back.filter(isFixedBucket).map((b) => b.id)).toEqual(['FOOD', 'UTILITIES', 'EDUCATION']);
  });
});
