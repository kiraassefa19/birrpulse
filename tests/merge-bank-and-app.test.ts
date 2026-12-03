import { mergeDuplicates } from '@/application/merge-duplicates';
import { Transaction } from '@/domain/transaction';

let n = 0;
const at = (h: number, m: number, s = 0) => new Date(2026, 8, 29, h, m, s);
const tx = (o: Partial<Transaction>): Transaction => ({ id: `d${++n}`, provider: 'DASHEN', direction: 'DEBIT', kind: 'TRANSFER', amount: 99_999, occurredAt: at(16, 54, 10), sourceSmsId: `d${n}`, isInternal: false, ...o });

/** Dashen's own message: "debited with ETB 1,004.31 including charges", so 999.99 plus 4.32 of charges. */
const bank = (o: Partial<Transaction> = {}) => tx({ via: 'DashenBank', amount: 99_999, fee: 432, balanceAfter: 4_676, accountHint: "5123**456", ...o });
/** The Super App's report of the same payment: a round 1,000.00, naming who it went to, with less detail. */
const app = (o: Partial<Transaction> = {}) => tx({ via: 'DB SuperApp', amount: 100_000, counterparty: 'Abel Kebede', occurredAt: at(16, 54, 40), ...o });

describe('one payment reported by the bank and by its app', () => {
  it('is one payment when the app rounds the amount and leaves out the balance and the account', () => {
    const { txs, merged } = mergeDuplicates([bank(), app()]);
    expect(txs).toHaveLength(1);
    expect(merged).toBe(1);
    // The bank's figures win (they add up to what left the account), and the app adds who it went to.
    expect(txs[0]).toMatchObject({ amount: 99_999, fee: 432, balanceAfter: 4_676, accountHint: '5123**456', counterparty: 'Abel Kebede', duplicateCount: 2 });
  });

  it('is one payment whichever message arrives first, and the earlier one keeps its id so an alert is not repeated', () => {
    const first = app({ occurredAt: at(16, 54, 5) });
    const { txs } = mergeDuplicates([bank(), first]);
    expect(txs).toHaveLength(1);
    expect(txs[0]!.id).toBe(first.id);
    expect(txs[0]).toMatchObject({ amount: 99_999, fee: 432, counterparty: 'Abel Kebede' });
    expect(txs[0]!.alsoIds).toHaveLength(1);
  });

  it('is one payment when the app splits the charges differently, or the clocks differ by a couple of minutes', () => {
    expect(mergeDuplicates([bank(), app({ fee: 431, balanceAfter: 4_676, accountHint: undefined })]).txs).toHaveLength(1);
    expect(mergeDuplicates([bank(), app({ occurredAt: at(16, 56, 30) })]).txs).toHaveLength(1);
  });

  it('is one money-in when both report a deposit', () => {
    const credit = (o: Partial<Transaction>) => tx({ direction: 'CREDIT', amount: 100_000, ...o });
    const { txs } = mergeDuplicates([credit({ via: 'DashenBank', balanceAfter: 105_097, accountHint: '5123**456', counterpartyBank: 'Awash Bank', occurredAt: at(16, 52, 40) }), credit({ via: 'DB SuperApp', counterparty: 'Dawit', occurredAt: at(16, 53, 5) })]);
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ counterparty: 'Dawit', counterpartyBank: 'Awash Bank', balanceAfter: 105_097 });
  });

  it('keeps two real payments of the same amount apart, each reported by both senders', () => {
    const { txs } = mergeDuplicates([
      bank({ balanceAfter: 9_000, occurredAt: at(16, 54, 0) }), app({ occurredAt: at(16, 54, 10) }),
      bank({ balanceAfter: 4_676, occurredAt: at(16, 55, 30) }), app({ occurredAt: at(16, 55, 40) }),
    ]);
    expect(txs).toHaveLength(2);
    expect(txs.map((t) => t.balanceAfter)).toEqual([9_000, 4_676]);
  });

  it('keeps a payment the app reports alone, and two of the bank\'s own that are far apart, as they are', () => {
    expect(mergeDuplicates([app()]).txs).toHaveLength(1);
    expect(mergeDuplicates([bank({ balanceAfter: 9_000, occurredAt: at(10, 0) }), bank({ occurredAt: at(10, 40) })]).txs).toHaveLength(2);
  });
});

describe('what must never be merged', () => {
  it('a different amount, direction or person', () => {
    expect(mergeDuplicates([bank(), app({ amount: 70_000 })]).txs).toHaveLength(2);
    expect(mergeDuplicates([bank(), app({ direction: 'CREDIT' })]).txs).toHaveLength(2);
    expect(mergeDuplicates([bank({ counterparty: 'Sara Tadesse' }), app()]).txs).toHaveLength(2);
  });

  it('a payment the app reports long after, another account, or a conflicting reference or balance', () => {
    expect(mergeDuplicates([bank(), app({ occurredAt: at(17, 10) })]).txs).toHaveLength(2);
    expect(mergeDuplicates([bank(), app({ accountHint: "9999**222" })]).txs).toHaveLength(2);
    expect(mergeDuplicates([bank({ reference: 'FT111' }), app({ reference: 'FT222' })]).txs).toHaveLength(2);
    expect(mergeDuplicates([bank(), app({ balanceAfter: 123_456 })]).txs).toHaveLength(2);
  });

  it('two senders of different banks, which are different payments', () => {
    expect(mergeDuplicates([bank(), app({ provider: 'AWASH' })]).txs).toHaveLength(2);
  });

  it('two payments of the same amount from one sender with no details, a minute or more apart (could be two coffees)', () => {
    expect(mergeDuplicates([app({ via: 'DB SuperApp', occurredAt: at(16, 0, 0) }), app({ via: 'DB SuperApp', occurredAt: at(16, 2, 30) })]).txs).toHaveLength(2);
  });
});

describe('through the whole pipeline, from the messages themselves', () => {
  // The first is Dashen's real wording. The second is an invented Super App report of the same payment.
  const BANK = "Dear Customer, your account '5123**456' is debited with ETB 1,004.31.Including Service charge of ETB 3.60 ,VAT(15%) of ETB .54 and DRRF fee of ETB .18 on 29/09/2026 at 04:54:10 PM. Your current balance is ETB 46.76. Dashen Bank - Always one step ahead!";
  const APP = 'Dear Dawit, you have transferred ETB 1,000.00 to Abel Kebede on 29/09/2026 at 04:54:40 PM. Ref No: FT26272ABCD. Your balance is ETB 46.76.';
  const sms = (id: string, sender: string, body: string, minute = 54, second = 12) => ({ id, sender, body, receivedAt: new Date(2026, 8, 29, 16, minute, second) });

  it('counts one payment when both senders report it', async () => {
    const { buildWithDiagnostics } = await import('@/application/build-transactions');
    const r = buildWithDiagnostics([sms('b', 'DashenBank', BANK), sms('a', 'DB SuperApp', APP, 54, 42)]);
    expect(r.transactions).toHaveLength(1);
    expect(r.diagnostics.duplicatesMerged).toBe(1);
    expect(r.transactions[0]).toMatchObject({ provider: 'DASHEN', direction: 'DEBIT', amount: 99_999, fee: 432, balanceAfter: 4_676, accountHint: '5123**456', counterparty: 'Abel Kebede', reference: 'FT26272ABCD', via: 'DashenBank' });
  });

  it('still counts two payments when they really are two, whichever order the messages arrive in', async () => {
    const { buildWithDiagnostics } = await import('@/application/build-transactions');
    const second = BANK.replace('04:54:10 PM', '04:55:10 PM').replace('46.76', '34.00');
    const secondApp = APP.replace('04:54:40 PM', '04:55:40 PM').replace('46.76', '34.00');
    const r = buildWithDiagnostics([sms('a2', 'DB SuperApp', secondApp, 55, 42), sms('b1', 'DashenBank', BANK), sms('a1', 'DB SuperApp', APP, 54, 42), sms('b2', 'DashenBank', second, 55, 12)]);
    expect(r.transactions).toHaveLength(2);
    expect(r.transactions.map((t) => t.balanceAfter).sort()).toEqual([3_400, 4_676]);
  });
});
