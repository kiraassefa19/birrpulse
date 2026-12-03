import { summarizePeriod } from '@/application/analytics/analytics-service';
import { demoSms } from '@/presentation/demo-data';
import { buildTransactions } from '@/application/build-transactions';

describe('demo data through the real pipeline', () => {
  const txs = buildTransactions(demoSms());

  it('parses every sample message', () => expect(txs).toHaveLength(demoSms().length));

  it('pairs both CBE to Telebirr transfers as internal', () => {
    expect(txs.filter((t) => t.isInternal)).toHaveLength(4);
  });

  it('assigns buckets from counterparty keywords', () => {
    const bucketOf = (name: string) => txs.find((t) => t.counterparty?.includes(name))?.bucket;
    expect(bucketOf('Landlord Rent')).toBe('HOUSING');
    expect(bucketOf('Tomoca Coffee')).toBe('FOOD');
    expect(bucketOf('Shoa Supermarket')).toBe('GROCERIES');
    expect(bucketOf('Bole Pizza Restaurant')).toBe('FOOD');
    expect(bucketOf('Equb Savings')).toBe('SAVINGS');
  });

  it('summarises the current month without counting internal transfers', () => {
    const now = new Date();
    const s = summarizePeriod(txs, new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth() + 1, 1));
    expect(s.income).toBe(2_800_000);
    expect(s.internalVolume).toBe(550_000);
  });
});
