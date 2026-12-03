import { notifyDebtReminders } from '@/application/bill-alerts';
import { applyDebtNotes, debtKey, debtReminders, sanitizeDebtNotes, setDebtNote } from '@/application/debt-notes';
import { summarizeDebts, summarizeLent } from '@/application/debts';
import { buildDigest, digestSlot, notifyDigest } from '@/application/digest';
import { Equb, equbStatus, equbStatuses } from '@/application/equb';
import { equbSummary } from '@/application/equb-summary';
import { describeForNotification, notifyNewTransactions } from '@/application/notify-new-transactions';
import { planCycle } from '@/application/pay-cycle';
import { describeQuiet, quietEnd, quietNotifier, sanitizeQuietHours } from '@/application/quiet-hours';
import { runNotifications } from '@/application/run-notifications';
import { cloneDefaults } from '@/application/settings';
import { formatEtb } from '@/domain/money';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({ id: `a${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `a${n}`, isInternal: false, ...o });
const at = (m: number, d: number, h = 12, min = 0) => new Date(2026, m, d, h, min);
const ledgerOf = (initialized = true, ids: string[] = []) => {
  let state = { initialized, ids };
  return { load: async () => state, save: async (s: typeof state) => { state = s; }, ids: () => state.ids };
};
const inbox = () => {
  const sent: Array<{ title: string; body: string; at?: Date; txId?: string }> = [];
  return { sent, notifier: { notify: async (c: { title: string; body: string; at?: Date; txId?: string }) => { sent.push(c); } } };
};

describe('debts with a due day', () => {
  const borrowed = tx({ direction: 'CREDIT', amount: 1_000_000, isInternal: true, transferKind: 'LOAN', counterparty: 'Kebede Lender' });
  const repaid = tx({ direction: 'DEBIT', amount: 300_000, isInternal: true, transferKind: 'LOAN', counterparty: 'KEBEDE LENDER' });
  const lent = tx({ direction: 'DEBIT', amount: 500_000, isInternal: true, transferKind: 'LENT', counterparty: 'Abel' });
  const now = at(9, 20);
  const owe = () => applyDebtNotes(summarizeDebts([borrowed, repaid]), 'OWE', notes, now);
  let notes: Record<string, { due?: string; settled?: boolean; note?: string }> = {};

  it('counts what is still owed, and works out the days to the due day and whether it has passed', () => {
    notes = setDebtNote({}, debtKey('OWE', 'Kebede Lender'), { due: at(9, 21) });
    const [d] = owe();
    expect(d).toMatchObject({ outstanding: 700_000, daysToDue: 1, overdue: false, settled: false, side: 'OWE' });
    expect(applyDebtNotes(summarizeDebts([borrowed]), 'OWE', setDebtNote({}, debtKey('OWE', 'Kebede Lender'), { due: at(9, 10) }), now)[0]!.overdue).toBe(true);
  });

  it('treats a debt settled in cash as nothing outstanding, and keeps owing and owed apart', () => {
    const settled = setDebtNote({}, debtKey('OWE', 'Kebede Lender'), { settled: true });
    expect(applyDebtNotes(summarizeDebts([borrowed, repaid]), 'OWE', settled, now)[0]).toMatchObject({ outstanding: 0, settled: true, overdue: false });
    expect(applyDebtNotes(summarizeLent([lent]), 'OWED', settled, now)[0]!.outstanding).toBe(500_000); // a different person on the other side
  });

  it('keeps and drops notes, and survives a damaged file', () => {
    const k = debtKey('OWED', 'Abel');
    let m = setDebtNote({}, k, { due: at(10, 5), note: '  after the wedding ' });
    expect(m[k]).toEqual({ due: '2026-11-05', note: 'after the wedding' });
    m = setDebtNote(setDebtNote(m, k, { due: null }), k, { note: null });
    expect(m).toEqual({});
    expect(sanitizeDebtNotes({ 'OWE:abel': { due: '2026-11-05', settled: true, note: 'x' }, 'BAD:key': { settled: true }, 'OWED:z': { due: 'soon' }, 'OWE:q': 'no' })).toEqual({ 'OWE:abel': { due: '2026-11-05', settled: true, note: 'x' } });
  });

  it('reminds the day before, once when late, in words that fit who owes whom, and never when settled', () => {
    const view = (due: Date, side: 'OWE' | 'OWED', settled = false) => {
      const key = debtKey(side, side === 'OWE' ? 'Kebede Lender' : 'Abel');
      const m = setDebtNote({}, key, { due, settled: settled || undefined });
      return (side === 'OWE' ? applyDebtNotes(summarizeDebts([borrowed]), 'OWE', m, now) : applyDebtNotes(summarizeLent([lent]), 'OWED', m, now))[0]!;
    };
    expect(debtReminders([view(at(9, 21), 'OWE')], formatEtb)[0]).toMatchObject({ title: 'Pay back Kebede Lender tomorrow' });
    expect(debtReminders([view(at(9, 20), 'OWED')], formatEtb)[0]!.title).toBe('Abel said they would pay you today');
    expect(debtReminders([view(at(9, 15), 'OWE')], formatEtb)[0]!.id).toMatch(/:late$/);
    expect(debtReminders([view(at(9, 15), 'OWED')], formatEtb)[0]!.title).toBe('Abel has not paid you back');
    expect(debtReminders([view(at(8, 1), 'OWE')], formatEtb)).toEqual([]); // far too long ago to nag about
    expect(debtReminders([view(at(9, 21), 'OWE', true)], formatEtb)).toEqual([]);
    expect(debtReminders([view(at(10, 20), 'OWE')], formatEtb)).toEqual([]); // not close yet
  });

  it('sends each reminder once, and stays quiet until the ledger is set up', async () => {
    const reminders = [{ id: 'debt:x:soon', title: 'Pay back X', body: 'b' }];
    const { sent, notifier } = inbox();
    const ledger = ledgerOf(true);
    expect(await notifyDebtReminders(reminders, ledger, notifier)).toBe(1);
    expect(await notifyDebtReminders(reminders, ledger, notifier)).toBe(0);
    expect(sent).toHaveLength(1);
    expect(await notifyDebtReminders(reminders, ledgerOf(false), notifier)).toBe(0);
  });
});

describe('two equbs with the same collector', () => {
  const a: Equb = { id: 'a', name: 'First share', amount: 500_000, frequency: 'MONTHLY', members: 12, start: '2026-10-01', payee: 'Selam Equb' };
  const b: Equb = { ...a, id: 'b', name: 'Second share' };
  const pay = (day: number) => tx({ amount: 500_000, counterparty: 'SELAM EQUB', occurredAt: at(9, day) });

  it('gives each payment to one equb only, so two shares are not both settled by one transfer', () => {
    const [p1, p2] = [pay(2), pay(3)];
    const two = equbStatuses([a, b], [p1, p2], at(9, 5));
    expect(two[0]!.rounds[0]!.paidBy?.id).toBe(p1.id);
    expect(two[1]!.rounds[0]!.paidBy?.id).toBe(p2.id);
    const one = equbStatuses([a, b], [p1], at(9, 5));
    expect(one[0]!.rounds[0]!.state).toBe('PAID');
    expect(one[1]!.rounds[0]!.state).not.toBe('PAID');
    // Asked one at a time, both would claim it: that is the mistake equbStatuses prevents.
    expect(equbStatus(b, [p1], at(9, 5)).rounds[0]!.state).toBe('PAID');
  });
});

describe('a cash equb and the days that were missed', () => {
  const daily: Equb = { id: 'dq', name: 'Market equb', amount: 10_000, frequency: 'DAILY', members: 100, start: '2026-10-01', cash: true };
  const now = at(9, 5, 15);

  it('counts every day as paid unless the member says they missed it, then shows that day as late', () => {
    const all = equbStatus(daily, [], now);
    expect(all.paidCount).toBe(5);
    const s = equbStatus(daily, [], now, [], ['dq:3']);
    expect(s.rounds[2]).toMatchObject({ state: 'LATE', missed: true });
    expect(s).toMatchObject({ paidCount: 4, lateCount: 1 });
    expect(s.contributed).toBe(40_000);
  });

  it('lets a later catch-up payment mark the day paid again', () => {
    const s = equbStatus(daily, [], now, ['dq:3'], ['dq:3']);
    expect(s.rounds[2]).toMatchObject({ state: 'PAID', manual: true });
    expect(s.rounds[2]!.missed).toBeUndefined();
  });

  it('ignores a missed mark on a round that was never assumed paid (it is simply late already)', () => {
    const bank: Equb = { ...daily, cash: undefined, payee: 'Collector' };
    expect(equbStatus(bank, [], now, [], ['dq:3']).rounds[2]!.missed).toBeUndefined();
  });
});

describe('what an equb has cost and returned', () => {
  const equb: Equb = { id: 'e', name: 'Office equb', amount: 500_000, frequency: 'MONTHLY', members: 12, start: '2026-08-01', payee: 'Selam Equb', myRound: 3 };
  const pay = (m: number) => tx({ amount: 500_000, counterparty: 'SELAM EQUB', occurredAt: at(m, 2) });
  const now = at(9, 20);

  it('adds up what was paid, what is left to pay, and the position before the turn comes', () => {
    const s = equbSummary(equbStatus(equb, [pay(7), pay(8), pay(9)], now));
    expect(s).toMatchObject({ contributed: 1_500_000, toPay: 9 * 500_000, received: 0, fee: 0, position: -1_500_000 });
    expect(s.paidShare).toBeCloseTo(3 / 12);
  });

  it('counts the pot as received once it has come, and shows what the collector keeps when the payout is smaller', () => {
    const got = tx({ direction: 'CREDIT', amount: 5_700_000, counterparty: 'Selam Equb', occurredAt: at(9, 10) });
    const s = equbSummary(equbStatus({ ...equb, payout: 5_700_000 }, [pay(7), pay(8), pay(9), got], now));
    expect(s).toMatchObject({ received: 5_700_000, fee: 300_000, position: 5_700_000 - 1_500_000 });
    const marked = equbSummary(equbStatus({ ...equb, payoutReceived: '2026-10-10' }, [pay(7), pay(8), pay(9)], now));
    expect(marked.received).toBe(6_000_000); // no message was seen, so the expected pot is used
  });

  it('is announced on its own when it arrives, and a contribution is not called spending', () => {
    const payout = describeForNotification(tx({ direction: 'CREDIT', amount: 6_000_000, counterparty: 'Selam Equb', equbPayout: true, equb: 'e' }), undefined, 'Office equb');
    expect(payout.title).toBe('Equb payout received: 60,000.00 ETB');
    expect(payout.body).toContain('Office equb');
    expect(payout.body).toContain('not income');
    const c = describeForNotification(tx({ amount: 500_000, counterparty: 'Selam Equb', equb: 'e' }), 'Savings', 'Office equb');
    expect(c.title).toBe('Equb contribution: 5,000.00 ETB');
    expect(c.body).toContain('savings');
  });
});

describe('quiet hours', () => {
  const night = { from: 22, to: 7 };

  it('ends the next morning for a night-time alert, and the same morning for an early one', () => {
    expect(quietEnd(at(9, 17, 23, 30), night)).toEqual(at(9, 18, 7, 0));
    expect(quietEnd(at(9, 18, 3, 0), night)).toEqual(at(9, 18, 7, 0));
    expect(quietEnd(at(9, 17, 12, 0), night)).toBeUndefined();
    expect(quietEnd(at(9, 17, 7, 0), night)).toBeUndefined(); // 7:00 itself is already over
    expect(quietEnd(at(9, 17, 14, 0), { from: 13, to: 15 })).toEqual(at(9, 17, 15, 0));
    expect(quietEnd(at(9, 17, 3, 0), null)).toBeUndefined();
  });

  it('accepts sensible hours only, and describes them in words', () => {
    expect(sanitizeQuietHours({ from: 22, to: 7 })).toEqual(night);
    expect(sanitizeQuietHours({ from: 8, to: 8 })).toBeNull();
    expect(sanitizeQuietHours({ from: 25, to: 7 })).toBeNull();
    expect(sanitizeQuietHours('x')).toBeNull();
    expect(describeQuiet(night)).toBe('10 pm to 7 am');
    expect(describeQuiet({ from: 0, to: 12 })).toBe('12 am to 12 pm');
  });

  it('holds what comes in at night until morning and lets daytime alerts straight through', async () => {
    const { sent, notifier } = inbox();
    let clock = at(9, 17, 23, 30);
    const quiet = quietNotifier(notifier, night, () => clock);
    await quiet.notify({ title: 'a', body: 'b' });
    clock = at(9, 18, 12, 0);
    await quiet.notify({ title: 'c', body: 'd' });
    expect(sent[0]!.at).toEqual(at(9, 18, 7, 0));
    expect(sent[1]!.at).toBeUndefined();
    expect(quietNotifier(notifier, null)).toBe(notifier);
  });

  it('applies to everything the app sends', async () => {
    const { sent, notifier } = inbox();
    const now = at(9, 17, 23, 30);
    const fresh = tx({ amount: 25_000, counterparty: 'Cafe', occurredAt: now });
    await runNotifications({ txs: [fresh], settings: { ...cloneDefaults(), quietHours: night }, ledger: ledgerOf(true), notifier, now });
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((m) => m.at?.getTime() === at(9, 18, 7, 0).getTime())).toBe(true);
  });
});

describe('a large payment', () => {
  const now = at(9, 17, 12);
  const big = tx({ amount: 800_000, counterparty: 'Landlord', occurredAt: now });
  const small = (i: number) => tx({ amount: 10_000 + i, counterparty: `Cafe ${i}`, occurredAt: now });

  it('is announced on its own even when ordinary payment alerts are off', async () => {
    const quiet = inbox();
    const loud = inbox();
    await notifyNewTransactions([big, small(1)], ledgerOf(true), quiet.notifier, () => undefined, now, () => undefined, { largeAbove: 500_000, largeNotifier: loud.notifier });
    expect(loud.sent.map((m) => m.title)).toEqual(['Large payment: 8,000.00 ETB']);
    expect(loud.sent[0]!.txId).toBe(big.id);
    expect(quiet.sent.map((m) => m.title)).toEqual(['Spent 100.01 ETB']); // the small one, through the ordinary notifier
  });

  it('stays out of the burst summary, so one big payment is never lost among many small ones', async () => {
    const quiet = inbox();
    const loud = inbox();
    await notifyNewTransactions([big, small(1), small(2), small(3), small(4)], ledgerOf(true), quiet.notifier, () => undefined, now, () => undefined, { largeAbove: 500_000, largeNotifier: loud.notifier });
    expect(loud.sent).toHaveLength(1);
    expect(quiet.sent.map((m) => m.title)).toEqual(['4 new transactions']);
  });

  it('does nothing special when no limit is set', async () => {
    const quiet = inbox();
    await notifyNewTransactions([big], ledgerOf(true), quiet.notifier, () => undefined, now);
    expect(quiet.sent[0]!.title).toBe('Spent 8,000.00 ETB');
  });
});

describe('a daily or weekly summary', () => {
  const salary = tx({ direction: 'CREDIT', isSalary: true, amount: 3_000_000, counterparty: 'EMPLOYER', occurredAt: at(9, 1) });
  const coffee = (d: number, birr: number, h = 12) => tx({ amount: birr * 100, counterparty: 'Cafe', bucket: 'FOOD', occurredAt: at(9, d, h) });
  const sat = at(9, 17, 20, 30); // Saturday evening
  const sun = at(9, 18, 20, 30);

  it('is due after the chosen hour, daily, or on Sunday evening, weekly', () => {
    expect(digestSlot('DAILY', 20, at(9, 17, 19, 59))).toBeUndefined();
    expect(digestSlot('DAILY', 20, sat)).toBe('digest:day:2026-10-17');
    expect(digestSlot('WEEKLY', 20, sat)).toBeUndefined();
    expect(digestSlot('WEEKLY', 20, sun)).toBe('digest:week:2026-10-18');
    expect(digestSlot('OFF', 20, sun)).toBeUndefined();
  });

  it('says what was spent today and what is left a day, or that nothing was spent', () => {
    const txs = [salary, coffee(17, 150), coffee(17, 50, 13)];
    const plan = planCycle(txs, { now: sat });
    const d = buildDigest('DAILY', plan, txs, sat, formatEtb);
    expect(d.title).toBe('Today you spent 200.00 ETB');
    expect(d.body).toContain('2 payments');
    expect(d.body).toContain('a day for the rest of the');
    const quietDay = buildDigest('DAILY', planCycle([salary], { now: sat }), [salary], sat, formatEtb);
    expect(quietDay.title).toBe('Nothing spent today');
  });

  it('compares the week with the one before', () => {
    const txs = [salary, coffee(13, 400), coffee(5, 800)]; // this week from Monday 12th, last week the 5th
    const plan = planCycle(txs, { now: sun });
    const d = buildDigest('WEEKLY', plan, txs, sun, formatEtb);
    expect(d.title).toBe('This week you spent 400.00 ETB');
    expect(d.body).toContain('50% less than last week');
  });

  it('is sent once, not on a first run, and recorded quietly when asked', async () => {
    const txs = [salary, coffee(17, 150)];
    const plan = planCycle(txs, { now: sat });
    const { sent, notifier } = inbox();
    const ledger = ledgerOf(true);
    expect(await notifyDigest('DAILY', 20, plan, txs, sat, formatEtb, ledger, notifier)).toBe(true);
    expect(await notifyDigest('DAILY', 20, plan, txs, sat, formatEtb, ledger, notifier)).toBe(false);
    expect(sent).toHaveLength(1);
    expect(await notifyDigest('DAILY', 20, plan, txs, sat, formatEtb, ledgerOf(false), notifier)).toBe(false);
    const quiet = ledgerOf(true);
    expect(await notifyDigest('DAILY', 20, plan, txs, sat, formatEtb, quiet, notifier, { silent: true })).toBe(false);
    expect(quiet.ids()).toContain('digest:day:2026-10-17');
    expect(sent).toHaveLength(1);
  });
});
