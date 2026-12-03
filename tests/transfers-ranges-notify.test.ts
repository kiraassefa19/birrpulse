import { summarizePeriod } from '@/application/analytics/analytics-service';
import { buildTransactions } from '@/application/build-transactions';
import { describeCustom, inRange, resolveRange } from '@/application/date-ranges';
import { describeForNotification, notifyNewTransactions } from '@/application/notify-new-transactions';
import { assignTransfer, EMPTY_TRANSFER_RULES } from '@/application/transfer-rules';
import { detectInternalTransfers } from '@/application/transfers/internal-transfer-detector';
import { Transaction } from '@/domain/transaction';
import { CBE_DEBIT, sms } from './fixtures';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 500_000,
  occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `s${n}`, isInternal: false, ...o,
});

describe('salary account to savings account at the same bank', () => {
  const out = tx({ id: 'out', direction: 'DEBIT', accountHint: '1*****1111' });
  const into = tx({ id: 'in', direction: 'CREDIT', accountHint: '1*****2222', occurredAt: new Date(2026, 9, 1, 12, 1) });

  it('pairs two CBE accounts when the account hints differ', () => {
    const r = detectInternalTransfers([out, into]);
    expect(r.every((t) => t.isInternal && t.transferKind === 'OWN')).toBe(true);
  });

  it('does not pair same-bank legs on the same or unknown account', () => {
    expect(detectInternalTransfers([out, { ...into, accountHint: '1*****1111' }]).some((t) => t.isInternal)).toBe(false);
    expect(detectInternalTransfers([{ ...out, accountHint: undefined }, { ...into, accountHint: undefined }]).some((t) => t.isInternal)).toBe(false);
  });

  it('respects a locked "not a transfer" decision', () => {
    const r = detectInternalTransfers([{ ...out, internalLocked: true }, into]);
    expect(r.some((t) => t.isInternal)).toBe(false);
  });
});

describe('manual transfer rules', () => {
  const msg = sms('1', 'CBE', 'Dear Customer, your Account 1*****1234 has been Debited with ETB 4,000.00 to Equb Savings. Your Current Balance is ETB 1,000.00. Thank you for Banking with CBE');

  it('marking a payee as savings removes it from spending and counts it as saved', () => {
    const first = buildTransactions([msg])[0]!;
    const rules = assignTransfer(EMPTY_TRANSFER_RULES, first, 'SAVINGS', true);
    const txs = buildTransactions([msg], undefined, rules);
    expect(txs[0]).toMatchObject({ isInternal: true, transferKind: 'SAVINGS' });
    const s = summarizePeriod(txs, new Date(2026, 0, 1), new Date(2027, 0, 1));
    expect(s.expenses).toBe(0);
    expect(s.savedToSavings).toBe(400_000);
    expect(s.buckets.find((b) => b.id === 'SAVINGS')).toMatchObject({ saved: 400_000, overspent: false });
  });

  it('"not a transfer" breaks an automatic pair', () => {
    const credit = sms('2', '127', 'Dear K, You have received ETB 1,000.00 from Commercial Bank of Ethiopia on 01/10/2026 12:00:30. Your transaction number is CJ1. Your current balance is ETB 1.00.');
    const paired = buildTransactions([CBE_DEBIT, credit]);
    expect(paired.every((t) => t.isInternal)).toBe(true);
    const rules = assignTransfer(EMPTY_TRANSFER_RULES, paired.find((t) => t.provider === 'CBE')!, 'NONE', false);
    expect(buildTransactions([CBE_DEBIT, credit], undefined, rules).some((t) => t.isInternal)).toBe(false);
  });
});

describe('date ranges', () => {
  const now = new Date(2026, 9, 15, 14, 30);

  it('resolves presets', () => {
    expect(resolveRange('ALL', now)).toEqual({});
    expect(resolveRange('TODAY', now)).toEqual({ from: new Date(2026, 9, 15), to: new Date(2026, 9, 16) });
    expect(resolveRange('7D', now).from).toEqual(new Date(2026, 9, 9));
    expect(resolveRange('LAST_MONTH', now)).toEqual({ from: new Date(2026, 8, 1), to: new Date(2026, 9, 1) });
  });

  it('custom ranges include the whole end day and accept reversed dates', () => {
    const r = resolveRange('CUSTOM', now, { from: new Date(2026, 9, 20), to: new Date(2026, 9, 10) });
    expect(r).toEqual({ from: new Date(2026, 9, 10), to: new Date(2026, 9, 21) });
    expect(inRange(new Date(2026, 9, 20, 23, 59), r)).toBe(true);
    expect(inRange(new Date(2026, 9, 21, 0, 0), r)).toBe(false);
  });

  it('supports open-ended custom ranges and labels them', () => {
    const r = resolveRange('CUSTOM', now, { from: new Date(2026, 9, 10) });
    expect(r.to).toBeUndefined();
    expect(inRange(new Date(2030, 0, 1), r)).toBe(true);
    expect(describeCustom({ from: new Date(2026, 9, 10), to: new Date(2026, 9, 12) })).toContain('Oct 10, 2026');
  });
});

describe('new transaction notifications', () => {
  // A fixed "now" just after the fixtures, so the test does not depend on today's date.
  const NOW = new Date(2026, 9, 1, 13);
  const memory = () => {
    let state = { initialized: false, ids: [] as string[] };
    return { load: async () => state, save: async (s: typeof state) => { state = s; } };
  };
  const sent: { title: string; body: string; txId?: string }[] = [];
  const notifier = { notify: async (c: { title: string; body: string; txId?: string }) => void sent.push(c) };
  beforeEach(() => (sent.length = 0));

  it('stays silent on the first run, then announces only new items once', async () => {
    const ledger = memory();
    const a = tx({ id: 'a', counterparty: 'Cafe' });
    expect(await notifyNewTransactions([a], ledger, notifier, undefined, NOW)).toEqual([]);
    expect(sent).toHaveLength(0);

    const b = tx({ id: 'b', counterparty: 'Sheger Cafe' });
    expect(await notifyNewTransactions([a, b], ledger, notifier, undefined, NOW)).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: 'Spent 5,000.00 ETB', txId: 'b' });
    expect(sent[0]!.body).toContain('choose a bucket');

    await notifyNewTransactions([a, b], ledger, notifier, undefined, NOW);
    expect(sent).toHaveLength(1);
  });

  it('skips internal transfers and summarises bursts', async () => {
    const ledger = memory();
    await notifyNewTransactions([], ledger, notifier, undefined, NOW);
    await notifyNewTransactions([tx({ isInternal: true })], ledger, notifier, undefined, NOW);
    expect(sent).toHaveLength(0);

    await notifyNewTransactions([tx({}), tx({}), tx({}), tx({ bucket: 'WANTS' })], ledger, notifier, undefined, NOW);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: '4 new transactions', body: '3 need a bucket. Tap to review.' });
  });

  it('mentions the bucket when one was already chosen', () => {
    expect(describeForNotification(tx({ counterparty: 'Tomoca', bucket: 'WANTS' }), 'Wants').body).toBe('To Tomoca · filed under Wants. Tap to change.');
    expect(describeForNotification(tx({ direction: 'CREDIT', counterparty: 'ACME' })).title).toBe('Received 5,000.00 ETB');
  });
});

describe('a transfer to your own account named by an account rule', () => {
  it('also takes the arriving credit out of income, and keeps "moved to savings"', async () => {
    const { detectInternalTransfers } = await import('@/application/transfers/internal-transfer-detector');
    const out = tx({ id: 'o', direction: 'DEBIT', provider: 'CBE', amount: 100_000, isInternal: true, transferKind: 'SAVINGS' });
    const into = tx({ id: 'i', direction: 'CREDIT', provider: 'CBO', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12, 1) });
    const [o, i] = detectInternalTransfers([out, into]);
    expect([o!.isInternal, i!.isInternal]).toEqual([true, true]);
    expect([o!.transferKind, i!.transferKind]).toEqual(['SAVINGS', 'SAVINGS']);
    expect([o!.pairedWith, i!.pairedWith]).toEqual(['i', 'o']);
  });

  it('never pairs a debit the user locked, or one that is already paired', async () => {
    const { detectInternalTransfers } = await import('@/application/transfers/internal-transfer-detector');
    const into = tx({ id: 'i2', direction: 'CREDIT', provider: 'CBO', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12, 1) });
    const locked = tx({ id: 'l', direction: 'DEBIT', provider: 'CBE', amount: 100_000, isInternal: true, internalLocked: true });
    expect(detectInternalTransfers([locked, into]).some((t) => t.id === 'i2' && t.isInternal)).toBe(false);
    const paired = tx({ id: 'p', direction: 'DEBIT', provider: 'CBE', amount: 100_000, isInternal: true, pairedWith: 'x' });
    expect(detectInternalTransfers([paired, into]).some((t) => t.id === 'i2' && t.isInternal)).toBe(false);
  });
});
