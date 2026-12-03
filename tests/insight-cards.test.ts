import { insightCards } from '@/application/analytics/insight-cards';
import { computeInsights, monthRange } from '@/application/analytics/insights';
import { Transaction } from '@/domain/transaction';

let n = 0;
const base = { provider: 'CBE', kind: 'TRANSFER' as const, isInternal: false, sourceSmsId: 'x' };
const tx = (direction: 'DEBIT' | 'CREDIT', birr: number, d: number, o: Partial<Transaction> = {}): Transaction => ({ ...base, id: `t${++n}`, direction, amount: birr * 100, occurredAt: new Date(2026, 9, d, 12), counterparty: 'X', ...o });

describe('insight cards', () => {
  const now = new Date(2026, 9, 28);
  const txs = [
    tx('CREDIT', 20_000, 1, { isSalary: true, counterparty: 'ACME' }),
    tx('DEBIT', 1_000, 3, { equb: 'eq', bucket: 'SAVINGS', counterparty: 'Equb' }),
    tx('DEBIT', 3_000, 5, { bucket: 'FOOD', counterparty: 'Market' }),
  ];
  const cards = insightCards(computeInsights(txs, monthRange(new Date(2026, 9, 15)), undefined, now));

  it('calls an equb contribution saving, and does not count it as spending', () => {
    const saved = cards.find((c) => c.id === 'saved');
    expect(saved?.tone).toBe('good');
    expect(saved?.title).toMatch(/1,000/);
    expect(cards.find((c) => c.id === 'overspent')).toBeUndefined();
  });

  it('never returns more cards than asked for', () => {
    expect(insightCards(computeInsights(txs, monthRange(new Date(2026, 9, 15)), undefined, now), 1)).toHaveLength(1);
  });

  it('says nothing for an empty month', () => {
    expect(insightCards(computeInsights([], monthRange(new Date(2026, 9, 15)), undefined, now))).toEqual([]);
  });
});
