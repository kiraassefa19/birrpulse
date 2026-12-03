import { computeInsights, cycleRanges, monthRange, periodTrend } from '@/application/analytics/insights';
import { monthStory, summaryText } from '@/application/analytics/narrative';
import { DEFAULT_BUCKETS } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

let n = 0;
const base = { provider: 'CBE', kind: 'PAYMENT' as const, isInternal: false, sourceSmsId: 'x' };
const tx = (y: number, m: number, d: number, birr: number, o: Partial<Transaction> = {}): Transaction => ({ ...base, id: `t${++n}`, direction: 'DEBIT', amount: birr * 100, occurredAt: new Date(y, m, d, 12), counterparty: 'Shop', bucket: 'NEEDS', ...o });
const salary = (y: number, m: number, d: number, birr = 20_000): Transaction => tx(y, m, d, birr, { direction: 'CREDIT', isSalary: true, counterparty: 'ACME PLC', bucket: undefined });
const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');

describe('pay cycles as periods', () => {
  const txs = [salary(2026, 7, 27), salary(2026, 8, 26), salary(2026, 9, 25), tx(2026, 8, 28, 300), tx(2026, 9, 2, 700), tx(2026, 9, 28, 500)];
  const now = new Date(2026, 9, 30, 12);

  it('runs from one salary to the next, and the latest to when the next is expected', () => {
    const c = cycleRanges(txs, now);
    expect(c).toHaveLength(3);
    expect([ymd(c[0]!.from), ymd(c[0]!.to)]).toEqual(['2026-8-27', '2026-9-26']);
    expect([ymd(c[1]!.from), ymd(c[1]!.to)]).toEqual(['2026-9-26', '2026-10-25']);
    expect(ymd(c[2]!.from)).toBe('2026-10-25');
    expect(c[2]!.to.getTime()).toBeGreaterThan(now.getTime());
    expect(c.every((r) => r.kind === 'CYCLE')).toBe(true);
  });

  it('is empty before any salary is recognised', () => {
    expect(cycleRanges([tx(2026, 9, 2, 100)], now)).toEqual([]);
  });

  it('labels a cycle by its first and last day, and compares with the cycle before', () => {
    const c = cycleRanges(txs, now);
    expect(c[1]!.label).toBe('Sep 26 – Oct 24');
    expect(ymd(c[1]!.previous!.from)).toBe('2026-8-27');
    expect(c[0]!.previous!.from.getTime()).toBe(c[0]!.previous!.to.getTime()); // nothing before the first
  });

  it('works out spending by cycle, not by calendar month', () => {
    const c = cycleRanges(txs, now);
    const ins = computeInsights(txs, c[1]!, DEFAULT_BUCKETS, now);
    expect(ins.current.expenses).toBe(100_000); // 300 on 28 Sep and 700 on 2 Oct are both in the cycle that began on 26 Sep
    expect(ins.unit).toBe('pay cycle');
    expect(ins.periodDays).toBe(29);
    expect(ins.isCurrent).toBe(false);
  });

  it('knows where in the current cycle today is, and projects over the cycle\'s length', () => {
    const c = cycleRanges(txs, now);
    const ins = computeInsights(txs, c[2]!, DEFAULT_BUCKETS, now);
    expect(ins.isCurrent).toBe(true);
    expect(ins.today).toBe(6); // 25 Oct is day 1
    expect(ins.projectedSpend).toBe(Math.round(ins.current.expenses / 6) * ins.periodDays);
    expect(ins.previousDailySpend).toHaveLength(29);
  });

  it('says "pay cycle" where a month would be said', () => {
    const c = cycleRanges(txs, now);
    const text = monthStory(computeInsights([...txs, tx(2026, 9, 29, 5000)], c[2]!, DEFAULT_BUCKETS, now)).map((l) => l.text).join(' ');
    expect(text).toMatch(/last pay cycle/);
    expect(text).not.toMatch(/last month/);
  });

  it('lists the cycles for a trend', () => {
    const t = periodTrend(txs, cycleRanges(txs, now));
    expect(t.map((x) => x.label)).toEqual(['Aug 27', 'Sep 26', 'Oct 25']);
    expect(t[1]!.income).toBe(2_000_000);
  });
});

describe('calendar months keep working as before', () => {
  it('still has the month\'s days and compares with the month before', () => {
    const ins = computeInsights([tx(2026, 8, 5, 100), tx(2026, 9, 5, 200)], monthRange(new Date(2026, 9, 15)), DEFAULT_BUCKETS, new Date(2026, 9, 15));
    expect(ins.periodDays).toBe(31);
    expect(ins.previousDailySpend).toHaveLength(30);
    expect(ins.unit).toBe('month');
    expect(ins.today).toBe(15);
  });
});

describe('where money came from', () => {
  const now = new Date(2026, 9, 20, 12);
  const range = monthRange(now);
  const credit = (d: number, birr: number, who: string | undefined, o: Partial<Transaction> = {}) => tx(2026, 9, d, birr, { direction: 'CREDIT', counterparty: who, bucket: undefined, ...o });

  it('groups income by payer, biggest first, and marks salary', () => {
    const ins = computeInsights([credit(1, 20_000, 'ACME PLC', { isSalary: true }), credit(5, 500, 'ABEL'), credit(9, 700, 'abel '), credit(12, 100, 'MARTHA')], range, DEFAULT_BUCKETS, now);
    expect(ins.topSources.map((s) => [s.name, s.total, s.count, s.salary])).toEqual([['ACME PLC', 2_000_000, 1, true], ['ABEL', 120_000, 2, false], ['MARTHA', 10_000, 1, false]]);
  });

  it('leaves out own transfers, counts a payer-less deposit by its bank, and ignores fully repaid money', () => {
    const ins = computeInsights([credit(2, 900, 'ME', { isInternal: true }), credit(3, 400, undefined, { counterpartyBank: 'Awash International Bank S C' }), credit(4, 300, 'FRIEND', { paybackApplied: 30_000 })], range, DEFAULT_BUCKETS, now);
    expect(ins.topSources.map((s) => s.name)).toEqual(['Awash International Bank S C']);
  });
});

describe('sharing a summary', () => {
  it('is plain text with the totals, the story and the biggest payees', () => {
    const now = new Date(2026, 9, 20, 12);
    const ins = computeInsights([salary(2026, 9, 1), tx(2026, 9, 3, 6000, { counterparty: 'Landlord' }), tx(2026, 8, 3, 1000)], monthRange(now), DEFAULT_BUCKETS, now);
    const text = summaryText(ins, 'October 2026', (n) => `${n / 100} ETB`);
    const lines = text.split('\n');
    expect(lines[0]).toBe('BirrPulse · October 2026');
    expect(lines[1]).toBe('In 20000 ETB · Out 6000 ETB · Kept 14000 ETB');
    expect(lines.some((l) => l.startsWith('• '))).toBe(true);
    expect(text).toContain('Biggest payees:\nLandlord: 6000 ETB');
  });

  it('says "Short by" when more went out than came in', () => {
    const now = new Date(2026, 9, 20, 12);
    const ins = computeInsights([salary(2026, 9, 1, 1000), tx(2026, 9, 3, 1500)], monthRange(now), DEFAULT_BUCKETS, now);
    expect(summaryText(ins, 'October 2026', (n) => `${n / 100}`).split('\n')[1]).toBe('In 1000 · Out 1500 · Short by 500');
  });
});
