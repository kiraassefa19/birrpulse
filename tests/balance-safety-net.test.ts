import { reconcileBalances } from '@/application/reconcile-balances';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({ id: `z${++n}`, provider: 'CBO', direction: 'DEBIT', kind: 'TRANSFER', amount: 10_000, occurredAt: new Date(2026, 10, 9, 9), sourceSmsId: `z${n}`, isInternal: false, accountHint: 'EBirr wallet', ...o });
const hour = (h: number) => new Date(2026, 10, 10, h);

describe('when the amount is absurd next to what the balance did', () => {
  const before = tx({ direction: 'CREDIT', amount: 50_000, balanceAfter: 40_374, occurredAt: hour(7) });

  it('believes the balance: 2.9 billion against a balance that moved by 200 birr is 200 birr', () => {
    const bad = tx({ amount: 291_554_100_200, balanceAfter: 20_374, occurredAt: hour(8) });
    const { txs, check } = reconcileBalances([before, bad]);
    expect(txs[1]).toMatchObject({ amount: 20_000, checked: 'amount' });
    expect(check).toMatchObject({ amountsFixed: 1, matched: 1 });
  });

  it('takes a charge off the balance\'s figure, and repairs a credit the same way', () => {
    const charged = tx({ amount: 291_554_100_200, fee: 250, balanceAfter: 20_374, occurredAt: hour(8) });
    expect(reconcileBalances([before, charged]).txs[1]!.amount).toBe(19_750);
    const credit = tx({ direction: 'CREDIT', amount: 500_000_000_000, balanceAfter: 140_374, occurredAt: hour(8) });
    expect(reconcileBalances([before, credit]).txs[1]!.amount).toBe(100_000);
  });

  it('leaves a real large payment alone, even one that empties the account', () => {
    const rich = tx({ direction: 'CREDIT', amount: 300_000_000, balanceAfter: 300_040_374, occurredAt: hour(6) });
    const car = tx({ amount: 300_000_000, balanceAfter: 40_374, occurredAt: hour(8) });
    const { txs, check } = reconcileBalances([rich, car]);
    expect(txs[1]!.amount).toBe(300_000_000);
    expect(check.amountsFixed).toBe(0);
  });

  it('leaves ordinary mismatches alone: a message the phone never received can make the balance move differently', () => {
    const odd = tx({ amount: 50_000, balanceAfter: 35_374, occurredAt: hour(8) }); // balance moved 5,000, amount says 50,000
    expect(reconcileBalances([before, odd]).txs[1]!.amount).toBe(50_000);
    // 15,000 birr against a balance of 403 that moved by 200: unlikely, but only a thousand times off is called absurd.
    const unlikely = tx({ amount: 1_500_000, balanceAfter: 20_374, occurredAt: hour(8) });
    expect(reconcileBalances([before, unlikely]).txs[1]!.amount).toBe(1_500_000);
  });

  it('does nothing when the balance moved the wrong way for the payment, or the chain is too old to trust', () => {
    const wrongWay = tx({ amount: 291_554_100_200, balanceAfter: 90_374, occurredAt: hour(8) }); // a debit, but the balance went up
    expect(reconcileBalances([before, wrongWay]).txs[1]!.amount).toBe(291_554_100_200);
    const old = tx({ direction: 'CREDIT', amount: 50_000, balanceAfter: 40_374, occurredAt: new Date(2026, 9, 1, 7) });
    const late = tx({ amount: 291_554_100_200, balanceAfter: 20_374, occurredAt: hour(8) });
    expect(reconcileBalances([old, late]).txs[1]!.amount).toBe(291_554_100_200);
  });

  it('counts what it fixed, and still checks everything else as before', () => {
    const fine = tx({ amount: 10_000, balanceAfter: 30_374, occurredAt: hour(8) });
    const bad = tx({ amount: 291_554_100_200, balanceAfter: 10_374, occurredAt: hour(9) });
    const { check } = reconcileBalances([before, fine, bad]);
    expect(check).toEqual({ checked: 2, matched: 2, corrected: 0, feesInferred: 0, amountsFixed: 1 });
  });
});
