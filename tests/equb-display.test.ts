import { emptyState } from '@/application/activity-empty';
import { EQUB_FILTER, FILTERS, matchesFilter } from '@/application/activity-filter';
import { buildActivityView, matchesQuery } from '@/application/activity-view';
import { computeInsights, monthRange } from '@/application/analytics/insights';
import { monthStory } from '@/application/analytics/narrative';
import { toCsv } from '@/application/csv-export';
import { resolveRange } from '@/application/date-ranges';
import { equbFlow, orderBuckets, spendingMix } from '@/application/insights-breakdown';
import { equbExplanation, isNeutralRole, lentTitle, loanTitle, roleLabel, txRole, txTitle } from '@/application/transaction-labels';
import { CLASSIC_BUCKETS } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

let n = 0;
const base = { provider: 'CBE', kind: 'TRANSFER' as const, isInternal: false, sourceSmsId: 'x' };
const spend = (d: number, birr: number, o: Partial<Transaction> = {}): Transaction => ({ ...base, id: `s${++n}`, direction: 'DEBIT', amount: birr * 100, occurredAt: new Date(2026, 9, d, 12), counterparty: 'Shop', ...o });
const earn = (d: number, birr: number, o: Partial<Transaction> = {}): Transaction => ({ ...base, id: `e${++n}`, direction: 'CREDIT', amount: birr * 100, occurredAt: new Date(2026, 9, d, 9), counterparty: 'Employer', ...o });

const contribution = spend(3, 1000, { counterparty: 'Almaz Equb', equb: 'office', bucket: 'SAVINGS' });
const payout = earn(20, 10_000, { counterparty: 'Almaz Equb', equb: 'office', equbPayout: true });

describe('transaction labels', () => {
  it('names each kind of money, equb first', () => {
    expect(txRole(contribution)).toBe('EQUB_CONTRIBUTION');
    expect(txRole(payout)).toBe('EQUB_PAYOUT');
    expect(txRole(spend(1, 5))).toBe('EXPENSE');
    expect(txRole(earn(1, 5, { isSalary: true }))).toBe('SALARY');
    expect(txRole(earn(1, 5, { paybackFor: 'x' }))).toBe('PAYBACK');
    expect(txRole(spend(1, 5, { isInternal: true, transferKind: 'SAVINGS' }))).toBe('SAVINGS');
    expect(txRole(spend(1, 5, { isInternal: true }))).toBe('OWN');
    // A payout flag on outgoing money is ignored rather than mislabelled.
    expect(txRole(spend(1, 5, { equbPayout: true }))).toBe('EXPENSE');
  });

  it('keeps transfers and equb payouts out of income and spending', () => {
    expect(isNeutralRole('EQUB_PAYOUT')).toBe(true);
    expect(isNeutralRole('OWN')).toBe(true);
    expect(isNeutralRole('EQUB_CONTRIBUTION')).toBe(false);
    expect(isNeutralRole('EXPENSE')).toBe(false);
  });

  it('titles rows by what they are', () => {
    expect(txTitle(contribution)).toBe('Equb contribution');
    expect(txTitle(payout)).toBe('Equb payout');
    expect(txTitle(spend(1, 5, { counterparty: 'Cafe' }))).toBe('Cafe');
    expect(txTitle(spend(1, 5, { counterparty: undefined, kind: 'AIRTIME' }))).toBe('Airtime');
    expect(txTitle(earn(1, 5, { counterparty: undefined }))).toBe('Money received');
    expect(txTitle(earn(1, 5, { counterparty: 'Abel', paybackFor: 'x' }))).toBe('Payback from Abel');
    expect(loanTitle({ direction: 'DEBIT', counterparty: 'Endekise loan repayment' })).toBe('Endekise loan repayment');
    expect(lentTitle({ direction: 'CREDIT', counterparty: 'Abel' })).toBe('Abel paid you back');
  });

  it('gives a short type and a one-line explanation for equb money', () => {
    expect(roleLabel(spend(1, 5, { repaid: 100 }))).toBe('Shared expense');
    expect(roleLabel(payout)).toBe('Equb payout');
    expect(equbExplanation(contribution, 'Office')).toMatch(/“Office”.*Savings/);
    expect(equbExplanation(payout)).toMatch(/your equb.*not counted as income/);
    expect(equbExplanation(spend(1, 5))).toBeUndefined();
  });
});

describe('equb in Activity', () => {
  const lookups = { bucketLabel: () => undefined, providerLabel: (id: string) => id, equbName: (id: string) => (id === 'office' ? 'Office circle' : undefined) };

  it('has an equb filter that is kept out of the fixed chip list', () => {
    expect(FILTERS.map((f) => f.key)).not.toContain('EQUB');
    expect(EQUB_FILTER.key).toBe('EQUB');
    expect(matchesFilter(contribution, 'EQUB')).toBe(true);
    expect(matchesFilter(payout, 'EQUB')).toBe(true);
    expect(matchesFilter(spend(1, 5), 'EQUB')).toBe(false);
  });

  it('finds equb payments by the word equb or the equb name', () => {
    expect(matchesQuery(contribution, 'equb', lookups)).toBe(true);
    expect(matchesQuery(contribution, 'office circle', lookups)).toBe(true);
    expect(matchesQuery(payout, 'payout', lookups)).toBe(true);
    expect(matchesQuery(spend(1, 5), 'equb', lookups)).toBe(false);
  });

  it('counts equb payments and leaves the payout out of money in', () => {
    const view = buildActivityView([contribution, payout, earn(1, 500)], { filter: 'ALL', range: resolveRange('ALL', new Date(2026, 9, 31)), accountKey: 'ALL', query: '', sort: 'NEWEST', ...lookups, now: new Date(2026, 9, 31) });
    expect(view.counts.EQUB).toBe(2);
    expect(view.income).toBe(50_000);
    expect(view.spent).toBe(0); // an equb contribution is saving, not spending
    expect(view.count).toBe(3);
  });

  it('explains an empty equb filter', () => {
    expect(emptyState({ totalCount: 3, filter: 'EQUB', narrowed: false, query: '' })).toMatchObject({ icon: 'piggy', actions: ['reset'] });
  });

  it('labels equb money in the CSV export, with its name when known', () => {
    const rows = toCsv([contribution, payout], { account: () => 'CBE', bucket: () => 'Savings', equb: lookups.equbName }).split('\n');
    expect(rows[1]).toContain('Equb contribution (Office circle)');
    expect(rows[2]).toContain('Equb payout (Office circle)');
    expect(toCsv([payout], { account: () => 'CBE', bucket: () => undefined })).toContain(',Equb payout,');
  });
});

describe('equb and fixed costs in Insights', () => {
  const OCT = { from: new Date(2026, 9, 1), to: new Date(2026, 10, 1) };

  it('totals what went into and came out of equbs', () => {
    const flow = equbFlow([contribution, spend(10, 1000, { equb: 'office' }), payout, spend(4, 50)], OCT);
    expect(flow).toMatchObject({ contributed: 200_000, contributions: 2, payout: 1_000_000, payouts: 1, payoutPayers: ['almaz equb'] });
    expect(equbFlow([contribution], { from: new Date(2026, 10, 1), to: new Date(2026, 11, 1) }).contributed).toBe(0);
  });

  it('splits fixed costs (equb, bills, monthly rent) from day-to-day spending', () => {
    const rent = (m: number) => ({ ...spend(2, 6000, { counterparty: 'Landlord' }), id: `rent${m}`, occurredAt: new Date(2026, m, 2, 9) });
    const txs = [rent(7), rent(8), rent(9), contribution, spend(5, 300, { counterparty: 'EEU' }), spend(6, 200), spend(7, 100)];
    const bills = [{ id: 'b', name: 'Electricity', amount: 30_000, dayFrom: 1, dayTo: 10, payee: 'EEU' }];
    const mix = spendingMix(txs, OCT, 10, { bills, now: new Date(2026, 9, 10) });
    expect(mix.fixed).toBe(600_000 + 100_000 + 30_000);
    expect(mix.fixedCount).toBe(3);
    expect(mix.dayToDay).toBe(30_000);
    expect(mix.dayToDayPerDay).toBe(3_000);
    expect(spendingMix([], OCT, 0).dayToDayPerDay).toBe(0);
  });

  it('lists buckets with spending first, biggest first', () => {
    const { used, empty } = orderBuckets([{ id: 'a', spent: 0 }, { id: 'b', spent: 5 }, { id: 'c', spent: 9 }]);
    expect(used.map((b) => b.id)).toEqual(['c', 'b']);
    expect(empty.map((b) => b.id)).toEqual(['a']);
  });

  it('does not count an equb payout as income that was kept', () => {
    const range = monthRange(new Date(2026, 9, 31), 0);
    const txs = [earn(1, 10_000, { isSalary: true }), spend(5, 9_500, { bucket: 'NEEDS' }), payout];
    const ins = computeInsights(txs, range, CLASSIC_BUCKETS, new Date(2026, 9, 31));
    const plain = monthStory(ins).find((l) => l.id === 'kept')!;
    expect(plain.tone).toBe('good'); // the payout makes it look like half the money was kept
    const lines = monthStory(ins, 5, { equbPayout: payout.amount });
    expect(lines.find((l) => l.id === 'kept')!.text).toBe('You kept 5% of your income.');
    expect(lines.find((l) => l.id === 'equb-payout')!.text).toMatch(/equb payout/);
    expect(monthStory(ins, 5, { equbContributed: 100_000 }).some((l) => l.id === 'equb-in')).toBe(true);
  });
});
