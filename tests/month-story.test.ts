import { computeInsights, monthRange } from '@/application/analytics/insights';
import { monthStory } from '@/application/analytics/narrative';
import { Transaction } from '@/domain/transaction';
import { CLASSIC_BUCKETS } from '@/domain/budget';

let n = 0;
const base = { provider: 'CBE', kind: 'PAYMENT' as const, isInternal: false, sourceSmsId: 'x' };
const spend = (m: number, d: number, birr: number, o: Partial<Transaction> = {}): Transaction => ({ ...base, id: `s${++n}`, direction: 'DEBIT', amount: birr * 100, occurredAt: new Date(2026, m, d, 12), counterparty: 'Shop', bucket: 'NEEDS', ...o });
const earn = (m: number, d: number, birr: number): Transaction => ({ ...base, id: `e${++n}`, direction: 'CREDIT', amount: birr * 100, occurredAt: new Date(2026, m, d, 9), counterparty: 'Employer', isSalary: true });

const OCT = monthRange(new Date(2026, 9, 31), 0);
const story = (txs: Transaction[], now = new Date(2026, 9, 31)) => monthStory(computeInsights(txs, OCT, CLASSIC_BUCKETS, now));

describe('weekday spending', () => {
  it('sums by weekday, Monday first', () => {
    // 5 Oct 2026 is a Monday, 11 Oct a Sunday.
    const ins = computeInsights([spend(9, 5, 100), spend(9, 11, 40)], OCT, CLASSIC_BUCKETS, new Date(2026, 9, 31));
    expect(ins.weekdaySpend).toEqual([10_000, 0, 0, 0, 0, 0, 4_000]);
  });
});

describe('month story', () => {
  it('says nothing when nothing stands out', () => {
    expect(story([])).toEqual([]);
  });

  it('reports spending up against last month and the bucket that drove it', () => {
    const lines = story([spend(8, 10, 1000), spend(9, 10, 500, { bucket: 'WANTS' }), spend(9, 12, 2000), earn(9, 1, 20_000)]);
    const change = lines.find((l) => l.id === 'change')!;
    expect(change.text).toMatch(/spent 150% more than last month/);
    expect(change.tone).toBe('bad');
    expect(lines.find((l) => l.id === 'driver')!.text).toMatch(/^Needs rose the most/);
  });

  it('praises spending less', () => {
    const lines = story([spend(8, 10, 5000), spend(9, 10, 2000)]);
    expect(lines.find((l) => l.id === 'change')).toMatchObject({ tone: 'good', icon: 'arrowDown' });
  });

  it('flags buckets over or near their limit', () => {
    const lines = story([earn(9, 1, 1000), spend(9, 3, 600)]); // Needs limit is 50% of 1,000 income
    expect(lines.some((l) => l.id === 'over-NEEDS' && l.tone === 'bad')).toBe(true);
    const near = story([earn(9, 1, 1000), spend(9, 3, 420)]);
    expect(near.find((l) => l.id === 'close')).toMatchObject({ tone: 'warn' });
  });

  it('compares the pace to the plan for the current month only', () => {
    const hot = story([earn(9, 1, 10_000), spend(9, 2, 4000), spend(9, 3, 1000)], new Date(2026, 9, 5));
    expect(hot.find((l) => l.id === 'pace')?.tone).toBe('warn');
    const past = story([earn(9, 1, 10_000), spend(9, 2, 4000)], new Date(2026, 10, 15));
    expect(past.find((l) => l.id === 'pace')).toBeUndefined();
  });

  it('notices a weekday habit and one dominant payment', () => {
    const fridays = [2, 9, 16, 23, 30].map((d) => spend(9, d, 300)); // Fridays in Oct 2026
    const lines = story([...fridays, spend(9, 14, 100), spend(9, 15, 100), earn(9, 1, 20_000)]);
    expect(lines.find((l) => l.id === 'weekday')!.text).toMatch(/Fridays/);
    const big = story([spend(9, 1, 100), spend(9, 2, 100), spend(9, 3, 100), spend(9, 4, 100), spend(9, 5, 5000, { counterparty: 'Landlord' })]);
    expect(big.find((l) => l.id === 'big')!.text).toMatch(/Landlord/);
  });

  it('reports what was kept, or the shortfall', () => {
    expect(story([earn(9, 1, 10_000), spend(9, 2, 1000)]).find((l) => l.id === 'kept')).toMatchObject({ tone: 'good' });
    expect(story([earn(9, 1, 1000), spend(9, 2, 1500)]).find((l) => l.id === 'kept')).toMatchObject({ tone: 'bad' });
  });

  it('puts problems before good news and caps the list', () => {
    const lines = story([earn(9, 1, 1000), spend(9, 3, 900), spend(8, 3, 100)]);
    expect(lines.length).toBeLessThanOrEqual(5);
    const tones = lines.map((l) => l.tone);
    expect(tones.indexOf('bad')).toBeLessThan(tones.includes('good') ? tones.indexOf('good') : 99);
  });
});
