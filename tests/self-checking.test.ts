import { bankHealth } from '@/application/bank-health';
import { buildWithDiagnostics } from '@/application/build-transactions';
import { discoverSenders } from '@/application/discover-senders';
import { forgetLearning } from '@/application/learning/self-taught';
import { inferOwnTransfers, numbersCompatible } from '@/application/own-inference';
import { reconcileBalances } from '@/application/reconcile-balances';
import { cloneDefaults } from '@/application/settings';
import { DEFAULT_PROVIDERS } from '@/domain/providers';
import { Transaction } from '@/domain/transaction';
import { inventedBank } from './helpers/invented-bank';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 10_000, accountHint: '****1111',
  occurredAt: new Date(2026, 9, 1, 12, n), sourceSmsId: `s${n}`, isInternal: false, ...o,
});

describe('checking each transaction against the balance before it', () => {
  it('counts transactions whose balance moves by exactly the amount', () => {
    const { check } = reconcileBalances([tx({ balanceAfter: 100_000, direction: 'CREDIT' }), tx({ direction: 'CREDIT', balanceAfter: 110_000 }), tx({ balanceAfter: 100_000 })]);
    expect(check).toMatchObject({ checked: 2, matched: 2, corrected: 0 });
  });

  it('flips a direction the wording got wrong, in both directions', () => {
    const first = tx({ balanceAfter: 100_000, direction: 'CREDIT', amount: 5_000 });
    const wrongCredit = tx({ direction: 'CREDIT', amount: 10_000, balanceAfter: 90_000 }); // balance fell: it was money out
    const wrongDebit = tx({ direction: 'DEBIT', amount: 4_000, balanceAfter: 94_000 }); // balance rose: it was money in
    const { txs, check } = reconcileBalances([first, wrongCredit, wrongDebit]);
    expect(txs.map((t) => t.direction)).toEqual(['CREDIT', 'DEBIT', 'CREDIT']);
    expect(txs[1]!.checked).toBe('direction');
    expect(check.corrected).toBe(2);
  });

  it('works out a charge the message never printed', () => {
    const { txs, check } = reconcileBalances([tx({ balanceAfter: 100_000, direction: 'CREDIT' }), tx({ amount: 10_000, balanceAfter: 89_000 })]);
    expect(txs[1]).toMatchObject({ fee: 1_000, checked: 'fee' });
    expect(check.feesInferred).toBe(1);
  });

  it('does not invent a fee for a big gap, which is a missing message', () => {
    const { txs } = reconcileBalances([tx({ balanceAfter: 100_000, direction: 'CREDIT' }), tx({ amount: 10_000, balanceAfter: 50_000 })]);
    expect(txs[1]!.fee).toBeUndefined();
  });

  it('keeps accounts apart and ignores gaps of more than a week', () => {
    const a = tx({ accountHint: '****1111', balanceAfter: 100_000, direction: 'CREDIT' });
    const b = tx({ accountHint: '****2222', balanceAfter: 5_000, direction: 'CREDIT' });
    const a2 = tx({ accountHint: '****1111', direction: 'CREDIT', balanceAfter: 110_000 });
    const late = tx({ accountHint: '****1111', direction: 'CREDIT', balanceAfter: 999_999, occurredAt: new Date(2026, 10, 20) });
    const { check } = reconcileBalances([a, b, a2, late]);
    expect(check).toMatchObject({ checked: 1, matched: 1 });
  });

  it('never changes its input', () => {
    const input = [tx({ balanceAfter: 100_000, direction: 'CREDIT' }), tx({ direction: 'CREDIT', amount: 10_000, balanceAfter: 90_000 })];
    reconcileBalances(input);
    expect(input[1]!.direction).toBe('CREDIT');
  });
});

describe('telling whether two account numbers can be the same account', () => {
  it.each([
    ['5387********011', '5387000000011', true],
    ['****2266', '1000012266', true],
    ['5387********011', '5387********011', true],
    ['5387********011', '****0011', true],
    ['5387********011', '5388000000011', false],
    ['****2266', '****2267', false],
    ['****22', '****22', false],
    ['EBirr wallet', '1000012266', false],
    [undefined, '1000012266', false],
  ])('%s vs %s', (a, b, expected) => expect(numbersCompatible(a, b)).toBe(expected));
});

describe('noticing the user\'s own accounts and name without being told', () => {
  const ctx = { providers: DEFAULT_PROVIDERS, accounts: [], fullName: '' };
  const dashen = tx({ id: 'd', provider: 'DASHEN', accountHint: '5387********011', direction: 'CREDIT', balanceAfter: 1 });
  const awash = tx({ id: 'a', provider: 'AWASH', accountHint: '0132****8901' });

  it('a transfer to a number seen on the user\'s own messages is a move between their accounts', () => {
    const sent = tx({ id: 's', provider: 'CBE', accountHint: '****2266', counterpartyAccount: '5387000000011', counterpartyBank: 'Dashen Bank', counterparty: 'SELAM TESFAYE KEBEDE' });
    const r = inferOwnTransfers([dashen, awash, sent], ctx);
    expect(r.find((t) => t.id === 's')).toMatchObject({ isInternal: true, transferKind: 'OWN', inferredOwn: true });
  });

  it('but not when the message names a different bank for that number', () => {
    const sent = tx({ id: 's', provider: 'CBE', accountHint: '****2266', counterpartyAccount: '5387000000011', counterpartyBank: 'Awash Bank', counterparty: 'SOMEONE ELSE' });
    expect(inferOwnTransfers([dashen, sent], ctx).find((t) => t.id === 's')!.isInternal).toBe(false);
  });

  it('never treats an account\'s own number as a transfer to itself', () => {
    const self = tx({ id: 'x', provider: 'DASHEN', accountHint: '5387********011', counterpartyAccount: '5387000000011' });
    expect(inferOwnTransfers([self], ctx)[0]!.isInternal).toBe(false);
  });

  it('learns the user\'s name from a transfer to their own account, then catches every payment in that name', () => {
    const confirmed = tx({ id: 'c', provider: 'CBE', counterpartyAccount: '5387000000011', counterpartyBank: 'Dashen Bank', counterparty: 'SELAM TESFAYE KEBEDE' });
    const unknownAccount = tx({ id: 'u', provider: 'CBE', counterparty: 'Selam Tesfaye Kebede', counterpartyAccount: '9999000099', amount: 77_000 });
    const friend = tx({ id: 'f', provider: 'CBE', counterparty: 'ABEL TESFAYE KEBEDE' });
    const r = inferOwnTransfers([dashen, confirmed, unknownAccount, friend], ctx);
    expect(r.find((t) => t.id === 'u')).toMatchObject({ isInternal: true, inferredOwn: true });
    expect(r.find((t) => t.id === 'f')!.isInternal).toBe(false); // a sibling is someone else
  });

  it('learns a name from both legs of a pair, but one leg alone needs two pairs', () => {
    const pair = (name1: string | undefined, name2: string | undefined, a: string, b: string): Transaction[] => [
      tx({ id: a, direction: 'DEBIT', isInternal: true, pairedWith: b, counterparty: name1 }),
      tx({ id: b, direction: 'CREDIT', isInternal: true, pairedWith: a, counterparty: name2, provider: 'TELEBIRR' }),
    ];
    const later = tx({ id: 'later', counterparty: 'KIDUS ALEMU BEKELE' });
    const bothLegs = inferOwnTransfers([...pair('Kidus Alemu Bekele', 'KIDUS ALEMU BEKELE', 'p1', 'p2'), later], ctx);
    expect(bothLegs.find((t) => t.id === 'later')!.isInternal).toBe(true);

    const oneLeg = inferOwnTransfers([...pair('KIDUS ALEMU BEKELE', undefined, 'q1', 'q2'), later], ctx);
    expect(oneLeg.find((t) => t.id === 'later')!.isInternal).toBe(false);
    const twoPairs = inferOwnTransfers([...pair('KIDUS ALEMU BEKELE', undefined, 'q1', 'q2'), ...pair('KIDUS ALEMU BEKELE', undefined, 'r1', 'r2'), later], ctx);
    expect(twoPairs.find((t) => t.id === 'later')!.isInternal).toBe(true);
  });

  it('uses the name the user gave, and leaves decisions the user made alone', () => {
    const named = inferOwnTransfers([tx({ id: 'm', counterparty: 'SELAM TESFAYE' })], { ...ctx, fullName: 'Selam Tesfaye Kebede' });
    expect(named[0]!.inferredOwn).toBe(true);
    const locked = inferOwnTransfers([tx({ id: 'm', counterparty: 'SELAM TESFAYE', internalLocked: true })], { ...ctx, fullName: 'Selam Tesfaye Kebede' });
    expect(locked[0]!.isInternal).toBe(false);
  });
});

describe('a bank in a language the app has no words for, end to end', () => {
  beforeEach(() => forgetLearning());
  const settings = () => ({ ...cloneDefaults(), providers: [...cloneDefaults().providers, { id: 'CUSTOM_DUKA', label: 'Duka Bank', senders: ['duka'], enabled: true, builtin: false }] });
  const { messages, truth } = inventedBank(48);

  it('teaches itself the bank and turns every message into a correct transaction', () => {
    const { transactions, diagnostics } = buildWithDiagnostics(messages, undefined, undefined, settings());
    expect(transactions).toHaveLength(truth.length);
    expect(transactions.every((t) => t.provider === 'CUSTOM_DUKA' && t.source === 'learned')).toBe(true);
    expect(diagnostics.learnedSenders).toEqual(['DUKA-BANK']);
    const byId = new Map(transactions.map((t) => [t.sourceSmsId, t]));
    const right = truth.filter((t) => {
      const got = byId.get(t.id)!;
      return got.direction === t.direction && got.amount === t.amount && got.balanceAfter === t.balance;
    }).length;
    expect(right).toBe(truth.length);
  });

  it('reports the balance chain as consistent and the bank as fully understood', () => {
    const { diagnostics } = buildWithDiagnostics(messages, undefined, undefined, settings());
    expect(diagnostics.balance.corrected).toBe(0);
    expect(diagnostics.balance.matched).toBe(diagnostics.balance.checked);
    expect(diagnostics.banks).toEqual([expect.objectContaining({ providerId: 'CUSTOM_DUKA', rate: 1, learned: truth.length })]);
  });

  it('does nothing for a bank that is switched off, and not enough messages is not enough to learn', () => {
    const off = { ...settings(), providers: settings().providers.map((p) => (p.id === 'CUSTOM_DUKA' ? { ...p, enabled: false } : p)) };
    expect(buildWithDiagnostics(messages, undefined, undefined, off).transactions).toHaveLength(0);
    expect(buildWithDiagnostics(messages.slice(0, 5), undefined, undefined, settings()).transactions).toHaveLength(0);
  });

  it('lists the unknown sender when scanning for banks, even without any English', () => {
    expect(discoverSenders(messages, cloneDefaults().providers).map((s) => s.sender)).toEqual(['DUKA-BANK']);
  });

  it('measures how much of a bank is understood', () => {
    const only = bankHealth(messages, new Set(), [], settings().providers);
    expect(only).toEqual([expect.objectContaining({ providerId: 'CUSTOM_DUKA', moneyMessages: truth.length, understood: 0, rate: 0 })]);
  });
});
