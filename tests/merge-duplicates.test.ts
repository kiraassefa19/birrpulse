import { isDuplicate, mergeDuplicates } from '@/application/merge-duplicates';
import { idsOf, Transaction } from '@/domain/transaction';

const at = (min: number) => new Date(Date.UTC(2026, 8, 5, 9, min));
const tx = (o: Partial<Transaction> & { id: string }): Transaction => ({
  provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 50_000, occurredAt: at(0), sourceSmsId: o.id, isInternal: false, ...o,
});

describe('mergeDuplicates', () => {
  it('merges a message and its receipt that share a reference', () => {
    const { txs, merged } = mergeDuplicates([
      tx({ id: 'a', reference: 'FT123', occurredAt: at(0) }),
      tx({ id: 'b', reference: 'FT123', occurredAt: at(3), counterparty: 'ABEL', balanceAfter: 90_000 }),
    ]);
    expect(merged).toBe(1);
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ id: 'a', duplicateCount: 2, counterparty: 'ABEL', balanceAfter: 90_000 });
    expect(idsOf(txs[0]!)).toEqual(['a', 'b']);
  });

  it('keeps two payments of the same amount that have different references', () => {
    const { txs } = mergeDuplicates([tx({ id: 'a', reference: 'FT1' }), tx({ id: 'b', reference: 'FT2', occurredAt: at(1) })]);
    expect(txs).toHaveLength(2);
  });

  it('keeps same-amount payments whose balances differ', () => {
    const { txs } = mergeDuplicates([tx({ id: 'a', balanceAfter: 100_000 }), tx({ id: 'b', balanceAfter: 50_000, occurredAt: at(1) })]);
    expect(txs).toHaveLength(2);
  });

  it('merges identical messages with the same balance', () => {
    const { txs } = mergeDuplicates([tx({ id: 'a', balanceAfter: 100_000 }), tx({ id: 'b', balanceAfter: 100_000, occurredAt: at(1) })]);
    expect(txs).toHaveLength(1);
  });

  it('never merges across banks, directions or amounts', () => {
    const a = tx({ id: 'a', reference: 'X' });
    expect(isDuplicate(a, tx({ id: 'b', reference: 'X', provider: 'TELEBIRR' }))).toBe(false);
    expect(isDuplicate(a, tx({ id: 'b', reference: 'X', direction: 'CREDIT' }))).toBe(false);
    expect(isDuplicate(a, tx({ id: 'b', reference: 'X', amount: 1 }))).toBe(false);
  });

  it('does not merge bare same-amount messages minutes apart (could be two coffees)', () => {
    expect(mergeDuplicates([tx({ id: 'a' }), tx({ id: 'b', occurredAt: at(5) })]).txs).toHaveLength(2);
  });

  it('merges three copies into one', () => {
    const { txs } = mergeDuplicates([tx({ id: 'a', reference: 'R' }), tx({ id: 'b', reference: 'R' }), tx({ id: 'c', reference: 'R' })]);
    expect(txs[0]).toMatchObject({ duplicateCount: 3 });
    expect(idsOf(txs[0]!)).toEqual(['a', 'b', 'c']);
  });
});
