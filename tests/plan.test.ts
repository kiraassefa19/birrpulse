import { cloneBuckets, CLASSIC_BUCKETS } from '@/domain/budget';
import { bucketAlerts, notifyBucketAlerts } from '@/application/bucket-alerts';
import { summarizePeriod } from '@/application/analytics/analytics-service';
import { toCsv } from '@/application/csv-export';
import { currentCycle, detectPaydays, planCycle } from '@/application/pay-cycle';
import { detectRecurring } from '@/application/recurring';
import { sanitizeSettings } from '@/application/settings';
import { spendingBalance, AccountSummary } from '@/application/accounts';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 100_000,
  occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `s${n}`, isInternal: false, ...o,
});
const salary = (y: number, m: number, d: number, birr = 30_000) =>
  tx({ direction: 'CREDIT', isSalary: true, amount: birr * 100, counterparty: 'EMPLOYER', occurredAt: new Date(y, m, d, 10) });
const spend = (y: number, m: number, d: number, birr: number, o: Partial<Transaction> = {}) =>
  tx({ amount: birr * 100, occurredAt: new Date(y, m, d, 14), ...o });

describe('paydays', () => {
  it('merges a salary paid in parts and ignores non-salary credits', () => {
    const paydays = detectPaydays([salary(2026, 8, 25, 20_000), salary(2026, 8, 26, 10_000), tx({ direction: 'CREDIT', amount: 5_000_00 })]);
    expect(paydays).toHaveLength(1);
    expect(paydays[0]!.amount).toBe(3_000_000);
  });
});

describe('pay cycle', () => {
  const history = [salary(2026, 6, 25), salary(2026, 7, 25), salary(2026, 8, 25)];

  it('starts at the latest salary and lasts the usual gap between paydays', () => {
    const c = currentCycle(history, new Date(2026, 9, 5, 9), 'PAYDAY'); // 5 Oct
    expect(c.source).toBe('SALARY');
    expect(c.start).toEqual(new Date(2026, 8, 25));
    expect(c.daysTotal).toBe(30); // salary on the 25th, so the next one is expected on the 25th of October
    expect(c.dayNumber).toBe(11);
    expect(c.daysLeft).toBe(20);
    expect(c.end).toEqual(new Date(2026, 9, 25));
    expect(c.overdue).toBe(false);
  });

  it('is overdue once the expected payday passes with no new salary', () => {
    const c = currentCycle(history, new Date(2026, 9, 28), 'PAYDAY');
    expect(c).toMatchObject({ overdue: true, daysLeft: 0 });
  });

  it('expects the next salary on the same day next month, and handles short months', () => {
    expect(currentCycle([salary(2026, 8, 26)], new Date(2026, 9, 2), 'PAYDAY').end).toEqual(new Date(2026, 9, 26)); // 26 Sep -> 26 Oct
    expect(currentCycle([salary(2026, 0, 31)], new Date(2026, 1, 5), 'PAYDAY').end).toEqual(new Date(2026, 1, 28)); // 31 Jan -> 28 Feb
    expect(currentCycle([salary(2026, 11, 28)], new Date(2026, 11, 30), 'PAYDAY').end).toEqual(new Date(2027, 0, 28)); // across the year
  });

  it('starts a new cycle on its own when October\'s salary arrives', () => {
    const history = [salary(2026, 8, 26), salary(2026, 9, 26)];
    const c = currentCycle(history, new Date(2026, 9, 27), 'PAYDAY');
    expect(c.start).toEqual(new Date(2026, 9, 26));
    expect(c.end).toEqual(new Date(2026, 10, 26));
    expect(c.dayNumber).toBe(2);
  });

  it('uses 30 days when only one payday is known, and clamps odd gaps', () => {
    expect(currentCycle([salary(2026, 8, 25)], new Date(2026, 8, 30), 'PAYDAY').daysTotal).toBe(30);
    expect(currentCycle([salary(2026, 7, 1), salary(2026, 7, 8)], new Date(2026, 7, 9), 'PAYDAY').daysTotal).toBe(20);
  });

  it('falls back to the calendar month without salary or when asked', () => {
    const month = currentCycle(history, new Date(2026, 9, 5), 'MONTH');
    expect(month).toMatchObject({ source: 'MONTH', daysTotal: 31, dayNumber: 5, daysLeft: 27 });
    expect(currentCycle([], new Date(2026, 9, 5), 'PAYDAY').source).toBe('MONTH');
  });
});

describe('budget plan from the salary date', () => {
  // Salary 30,000 on 25 Sep after 25 Aug. Today is 5 Oct (day 11 of 30, 20 days left). Spent 6,000 on needs/wants.
  const now = new Date(2026, 9, 5, 18);
  const txs = [
    salary(2026, 7, 25), salary(2026, 8, 25),
    spend(2026, 8, 30, 4_000, { bucket: 'NEEDS' }),
    spend(2026, 9, 2, 2_000, { bucket: 'WANTS' }),
    spend(2026, 8, 20, 9_999, { bucket: 'NEEDS' }), // before the cycle: must not count
  ];
  const plan = planCycle(txs, { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', base: 'SALARY', now, balance: 2_400_000 });

  it('allocates the salary and counts only spending since payday', () => {
    expect(plan.summary.budgetBase).toBe(3_000_000);
    expect(plan.spendBudget).toBe(2_400_000); // 80% of 30,000: needs + wants
    expect(plan.spent).toBe(600_000);
    expect(plan.remaining).toBe(1_800_000);
  });

  it('works out a daily allowance for the rest of the cycle', () => {
    expect(plan.dailyAllowance).toBe(90_000); // 18,000 / 20 days
    expect(plan.leftToday).toBe(90_000);
  });

  it('subtracts what was already spent today', () => {
    const p = planCycle([...txs, spend(2026, 9, 5, 300, { bucket: 'WANTS' })], { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', base: 'SALARY', now });
    expect(p.spentToday).toBe(30_000);
    expect(p.dailyAllowance).toBe(90_000); // today's allowance is fixed from the start of the day
    expect(p.leftToday).toBe(60_000);
  });

  it('judges pace against the plan', () => {
    expect(plan.pace).toBe('BEHIND'); // 6,000 spent vs ~8,800 expected by day 11
    const fast = planCycle([...txs, spend(2026, 9, 4, 12_000, { bucket: 'WANTS' })], { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', base: 'SALARY', now });
    expect(fast.pace).toBe('AHEAD');
    expect(fast.projectedOver).toBe(true);
  });

  it('estimates how long the balance lasts and warns before payday', () => {
    expect(plan.avgDailySpend).toBe(54_545); // 6,000 / 11 days
    expect(plan.runwayDays).toBe(44); // 24,000 / ~545
    expect(plan.runsOutBeforePayday).toBe(false);
    const low = planCycle(txs, { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', base: 'SALARY', now, balance: 500_000 });
    expect(low.runwayDays).toBe(9);
    expect(low.runsOutBeforePayday).toBe(true);
  });

  it('tracks the savings target separately', () => {
    const p = planCycle([...txs, tx({ isInternal: true, transferKind: 'SAVINGS', amount: 400_000, occurredAt: new Date(2026, 9, 1) })], { buckets: CLASSIC_BUCKETS, period: 'PAYDAY', base: 'SALARY', now });
    expect(p.savingsTarget).toBe(600_000);
    expect(p.savingsDone).toBe(400_000);
  });
});

describe('spending balance', () => {
  const acc = (key: string, balance: number | undefined, type?: 'SAVINGS' | 'SPENDING'): AccountSummary => ({
    key, provider: 'CBE', digits: '', count: 1, balance, hints: [], kind: 'bank',
    account: type ? { id: key, name: key, provider: 'CBE', digits: '', type, aliases: [] } : undefined,
  });
  it('adds spending and unnamed accounts but not savings', () => {
    expect(spendingBalance([acc('a', 1000, 'SPENDING'), acc('b', 500), acc('c', 9000, 'SAVINGS'), acc('d', undefined)])).toBe(1500);
    expect(spendingBalance([])).toBeUndefined();
  });
});

describe('recurring payments', () => {
  const now = new Date(2026, 9, 10);
  const monthly = (name: string, birr: number, months: number[]) =>
    months.map((m) => spend(2026, m, 5, birr, { counterparty: name }));

  it('finds a steady monthly payment and projects the next one', () => {
    const r = detectRecurring([...monthly('Landlord Rent', 9_500, [6, 7, 8, 9])], now);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ name: 'Landlord Rent', amount: 950_000, count: 4 });
    expect(r[0]!.everyDays).toBeGreaterThanOrEqual(30);
    expect(r[0]!.monthlyCost).toBeGreaterThan(900_000);
  });

  it('ignores irregular amounts, too few payments and ones that stopped', () => {
    const uneven = [spend(2026, 6, 5, 100, { counterparty: 'X' }), spend(2026, 7, 5, 900, { counterparty: 'X' }), spend(2026, 8, 5, 100, { counterparty: 'X' })];
    expect(detectRecurring(uneven, now)).toEqual([]);
    expect(detectRecurring(monthly('Y', 500, [7, 8]), now)).toEqual([]);
    expect(detectRecurring(monthly('Old', 500, [0, 1, 2]), now)).toEqual([]);
  });
});

describe('bucket limit alerts', () => {
  const txs = [salary(2026, 9, 1), spend(2026, 9, 2, 12_000, { bucket: 'NEEDS' }), spend(2026, 9, 3, 9_500, { bucket: 'WANTS' })];
  const summary = summarizePeriod(txs, new Date(2026, 9, 1), new Date(2026, 10, 1), CLASSIC_BUCKETS);

  it('warns at 80% and 100%, never for savings, once per level', () => {
    const alerts = bucketAlerts(summary, 'c1');
    expect(alerts.map((a) => [a.id, a.level])).toEqual([['alert:c1:NEEDS:80', 80], ['alert:c1:WANTS:100', 100]]);
  });

  it('sends each alert once and stays quiet before the ledger is initialised', async () => {
    let state = { initialized: false, ids: [] as string[] };
    const ledger = { load: async () => state, save: async (s: typeof state) => void (state = s) };
    const sent: string[] = [];
    const notifier = { notify: async (c: { title: string }) => void sent.push(c.title) };

    expect(await notifyBucketAlerts(summary, 'c1', ledger, notifier)).toEqual([]);
    state = { initialized: true, ids: [] };
    expect(await notifyBucketAlerts(summary, 'c1', ledger, notifier)).toHaveLength(2);
    expect(await notifyBucketAlerts(summary, 'c1', ledger, notifier)).toHaveLength(0);
    expect(sent).toEqual(['Needs: 80% used', 'Wants is over budget']);
    expect(state.ids).toContain('alert:c1:WANTS:80');
  });
});

describe('csv export', () => {
  it('ends with the note and tags, escaped like the other columns', () => {
    const [header, row] = toCsv([spend(2026, 9, 3, 250, { note: 'for "mum", wedding', tags: ['wedding', 'gift'] })], { account: () => 'A', bucket: () => undefined }).split('\n');
    expect(header!.endsWith(',Note,Tags')).toBe(true);
    expect(row!.endsWith(',"for ""mum"", wedding",wedding; gift')).toBe(true);
  });

  it('writes escaped, oldest-first rows with plain decimals', () => {
    const rows = toCsv(
      [
        spend(2026, 9, 3, 250, { counterparty: 'Cafe, "Best"', bucket: 'WANTS', fee: 575, reference: 'FT1' }),
        tx({ direction: 'CREDIT', isSalary: true, amount: 3_000_000, occurredAt: new Date(2026, 9, 1, 8, 5), balanceAfter: 3_100_000 }),
      ],
      { account: () => 'Salary account', bucket: (id) => (id === 'WANTS' ? 'Wants' : undefined) },
    ).split('\n');
    expect(rows[0]).toContain('Direction');
    expect(rows[1]).toBe('2026-10-01,08:05,In,30000.00,,30000.00,Salary account,,,Salary,,31000.00,,');
    expect(rows[2]).toBe('2026-10-03,14:00,Out,250.00,5.75,255.75,Salary account,"Cafe, ""Best""",Wants,Expense,FT1,,,');
  });
});

describe('budget period setting', () => {
  it('keeps PAYDAY and falls back to MONTH', () => {
    expect(sanitizeSettings({ budgetPeriod: 'PAYDAY' }).budgetPeriod).toBe('PAYDAY');
    expect(sanitizeSettings({ budgetPeriod: 'x' }).budgetPeriod).toBe('MONTH');
    expect(sanitizeSettings({}).budgetPeriod).toBe('MONTH');
  });
});

describe('first run of the notification flow', () => {
  it('records over-budget buckets silently, then announces only later crossings', async () => {
    const { runNotifications } = await import('@/application/run-notifications');
    const { cloneDefaults } = await import('@/application/settings');
    let state = { initialized: false, ids: [] as string[] };
    const ledger = { load: async () => state, save: async (s: typeof state) => void (state = s) };
    const sent: string[] = [];
    const notifier = { notify: async (c: { title: string }) => void sent.push(c.title) };
    const now = new Date(2026, 9, 10, 12);
    const base = [salary(2026, 9, 1), spend(2026, 9, 2, 16_000, { bucket: 'NEEDS' })];
    const settings = { ...cloneDefaults(), buckets: cloneBuckets(CLASSIC_BUCKETS) };

    await runNotifications({ txs: base, settings, ledger, notifier, now });
    expect(sent).toEqual([]);

    await runNotifications({ txs: base, settings, ledger, notifier, now });
    expect(sent).toEqual([]);

    await runNotifications({ txs: [...base, spend(2026, 9, 9, 9_500, { bucket: 'WANTS' })], settings, ledger, notifier, now });
    expect(sent.some((t) => t.startsWith('Spent'))).toBe(true);
    expect(sent).toContain('Wants is over budget');
    expect(sent).not.toContain('Needs is over budget');
  });
});

describe('switching kinds of alert off', () => {
  async function run(change: Partial<import('@/application/settings').AppSettings>) {
    const { runNotifications } = await import('@/application/run-notifications');
    const { cloneDefaults } = await import('@/application/settings');
    let state = { initialized: false, ids: [] as string[] };
    const ledger = { load: async () => state, save: async (s: typeof state) => void (state = s) };
    const sent: string[] = [];
    const notifier = { notify: async (c: { title: string }) => void sent.push(c.title) };
    const now = new Date(2026, 9, 10, 12);
    const base = [salary(2026, 9, 1), spend(2026, 9, 2, 5_000, { bucket: 'NEEDS' })];
    const settings = { ...{ ...cloneDefaults(), buckets: cloneBuckets(CLASSIC_BUCKETS) }, ...change };
    await runNotifications({ txs: base, settings, ledger, notifier, now }); // first run is always silent
    const all = [...base, spend(2026, 9, 9, 9_500, { bucket: 'WANTS' })];
    await runNotifications({ txs: all, settings, ledger, notifier, now });
    return { sent, ledger, state: () => state, settings, all, notifier, now };
  }

  it('keeps both kinds on by default', async () => {
    const { sent } = await run({});
    expect(sent.some((t) => t.startsWith('Spent'))).toBe(true);
    expect(sent).toContain('Wants is over budget');
  });

  it('stays quiet about payments when only limit warnings are on', async () => {
    const { sent } = await run({ notifyPayments: false });
    expect(sent.some((t) => t.startsWith('Spent'))).toBe(false);
    expect(sent).toContain('Wants is over budget');
  });

  it('stays quiet about limits when only payments are on', async () => {
    const { sent } = await run({ notifyLimits: false });
    expect(sent.some((t) => t.startsWith('Spent'))).toBe(true);
    expect(sent.some((t) => t.includes('over budget'))).toBe(false);
  });

  it('does not replay what was missed once a kind is switched back on', async () => {
    const { runNotifications } = await import('@/application/run-notifications');
    const { sent, ledger, settings, all, notifier, now } = await run({ notifyPayments: false, notifyLimits: false });
    sent.length = 0;
    await runNotifications({ txs: all, settings: { ...settings, notifyPayments: true, notifyLimits: true }, ledger, notifier, now });
    expect(sent).toEqual([]);
  });

  it('keeps both new settings across saves and defaults them on', () => {
    expect(sanitizeSettings({}).notifyPayments).toBe(true);
    expect(sanitizeSettings({ notifyPayments: false, notifyLimits: false })).toMatchObject({ notifyPayments: false, notifyLimits: false });
  });
});
