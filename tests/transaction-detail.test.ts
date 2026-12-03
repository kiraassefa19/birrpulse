import { costBreakdown, payeeHistory, shareText, sourceMessages } from '@/application/transaction-detail';
import { RawSms, Transaction } from '@/domain/transaction';

const tx = (id: string, o: Partial<Transaction> = {}): Transaction => ({ id, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: id.replace('sms-', ''), isInternal: false, counterparty: 'Sheger Cafe', ...o });

describe('payee history', () => {
  it('counts payments to the same payee in the same direction, this one included', () => {
    const t = tx('a', { occurredAt: new Date(2026, 9, 5) });
    const h = payeeHistory(t, [t, tx('b', { occurredAt: new Date(2026, 8, 1), amount: 50_000 }), tx('c', { counterparty: 'SHEGER CAFE ' }), tx('d', { counterparty: 'Other' }), tx('e', { direction: 'CREDIT' })]);
    expect(h).toMatchObject({ count: 3, total: 250_000 });
    expect(h!.first).toEqual(new Date(2026, 8, 1));
    expect(h!.last).toEqual(new Date(2026, 9, 5));
  });

  it('says nothing for a first payment, an unnamed one, or an own-account transfer', () => {
    const t = tx('a');
    expect(payeeHistory(t, [t])).toBeUndefined();
    expect(payeeHistory(tx('n', { counterparty: undefined }), [tx('n', { counterparty: undefined }), tx('m', { counterparty: undefined })])).toBeUndefined();
    expect(payeeHistory(tx('i', { isInternal: true }), [tx('i', { isInternal: true }), tx('j', { isInternal: true })])).toBeUndefined();
  });
});

describe('original messages', () => {
  const msg = (id: string, h: number): RawSms => ({ id, sender: 'CBE', body: `body ${id}`, receivedAt: new Date(2026, 9, 1, h) });
  it('finds the message and any merged duplicates, oldest first', () => {
    const t = tx('sms-1', { alsoIds: ['sms-3'] });
    expect(sourceMessages(t, [msg('3', 14), msg('2', 9), msg('1', 12)]).map((m) => m.id)).toEqual(['1', '3']);
  });
  it('returns nothing when the message is no longer stored', () => {
    expect(sourceMessages(tx('sms-9'), [msg('1', 1)])).toEqual([]);
  });
});

describe('cost breakdown', () => {
  it('shows nothing when the amount is the whole cost', () => {
    expect(costBreakdown(tx('a'))).toEqual([]);
    expect(costBreakdown(tx('a', { direction: 'CREDIT', fee: 100 }))).toEqual([]);
  });
  it('lists the amount, charges and the total', () => {
    expect(costBreakdown(tx('a', { fee: 432 }))).toEqual([
      { label: 'Amount', amount: 100_000 }, { label: 'Bank charges and tax', amount: 432 }, { label: 'Total cost', amount: 100_432, total: true },
    ]);
  });
  it('takes off what others paid back', () => {
    const lines = costBreakdown(tx('a', { fee: 432, repaid: 50_000 }));
    expect(lines.map((l) => l.label)).toEqual(['Amount', 'Bank charges and tax', 'Paid back by others', 'Your share']);
    expect(lines[2]!.amount).toBe(-50_000);
    expect(lines[3]).toMatchObject({ amount: 50_432, total: true });
  });
});

describe('share text', () => {
  it('summarises the payment with its reference', () => {
    const text = shareText(tx('a', { reference: 'FT123' }), 'CBE ••2266');
    expect(text.split('\n')).toEqual([expect.stringContaining('Paid 1,000.00 ETB to Sheger Cafe'), expect.any(String), 'CBE ••2266', 'Reference: FT123']);
  });
  it('says Received for money in, and leaves out what is missing', () => {
    expect(shareText(tx('a', { direction: 'CREDIT', counterparty: undefined }), 'Wallet')).toMatch(/^Received 1,000.00 ETB\n/);
  });
});
