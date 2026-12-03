import { applyPaybacks } from '@/application/paybacks';
import { suggestPaybacks } from '@/application/payback-suggestions';
import { paybackSuggestionCards } from '@/application/suggestions';
import { Transaction } from '@/domain/transaction';

const NOW = new Date(2026, 9, 3, 12);
const at = (m: number, d: number, h = 12) => new Date(2026, m, d, h);
const base = { provider: 'TELEBIRR', kind: 'TRANSFER' as const, isInternal: false, sourceSmsId: 'x' };
const debit = (id: string, amount: number, when: Date, counterparty = 'Sheger Cafe'): Transaction => ({ ...base, id, direction: 'DEBIT', amount, occurredAt: when, counterparty });
const credit = (id: string, amount: number, when: Date, counterparty: string, o: Partial<Transaction> = {}): Transaction => ({ ...base, id, direction: 'CREDIT', amount, occurredAt: when, counterparty, ...o });
const run = (txs: Transaction[], dismissed: string[] = [], salarySenders: string[] = []) => suggestPaybacks(txs, { dismissed, salarySenders, now: NOW });

describe('payback suggestions', () => {
  const lunch = debit('lunch', 100_000, at(9, 30));

  it('offers an even share that arrives right after the expense', () => {
    const out = run([lunch, credit('a', 25_000, at(9, 30, 18), 'ABEL')]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'payback:lunch', total: 25_000 });
    expect(out[0]!.credits.map((c) => c.id)).toEqual(['a']);
  });

  it('groups several friends for the same expense', () => {
    const out = run([lunch, credit('a', 25_000, at(9, 30, 18), 'ABEL'), credit('b', 25_000, at(10, 1), 'MARTHA'), credit('c', 25_000, at(10, 2), 'YONAS')]);
    expect(out).toHaveLength(1);
    expect(out[0]!.credits).toHaveLength(3);
    expect(out[0]!.total).toBe(75_000);
    expect(paybackSuggestionCards(out)[0]).toMatchObject({ kind: 'payback', expenseName: 'Sheger Cafe', names: ['ABEL', 'MARTHA', 'YONAS'], total: 75_000 });
  });

  it('finds money sent before the expense', () => {
    const out = run([credit('early', 25_000, at(9, 29, 20), 'ABEL'), lunch]);
    expect(out[0]!.credits.map((c) => c.id)).toEqual(['early']);
  });

  it('does not offer an odd amount from a stranger, however close in time', () => {
    expect(run([lunch, credit('a', 31_700, at(9, 30, 13), 'STRANGER')])).toEqual([]);
  });

  it('does not offer an even-looking amount that is days away from the expense', () => {
    expect(run([debit('old', 100_000, at(9, 15)), credit('a', 25_000, at(9, 30), 'ABEL')])).toEqual([]);
  });

  it('offers any amount from someone who has paid you back before, if it is close in time', () => {
    const history = [debit('earlier', 60_000, at(8, 1), 'Taxi'), credit('h', 20_000, at(8, 2), 'ABEL', { paybackFor: 'earlier', paybackApplied: 20_000 })];
    expect(run([...history, lunch, credit('a', 31_700, at(9, 30, 13), 'ABEL')]).map((s) => s.id)).toEqual(['payback:lunch']);
    expect(run([...history, lunch, credit('a', 31_700, at(9, 30, 13), 'SOMEONE ELSE')])).toEqual([]);
  });

  it('never offers salary, own transfers, linked deposits, or ones bigger than the expense', () => {
    expect(run([lunch, credit('s', 25_000, at(9, 30, 14), 'ACME', { isSalary: true })])).toEqual([]);
    expect(run([lunch, credit('s', 25_000, at(9, 30, 14), 'ACME')], [], ['acme'])).toEqual([]);
    expect(run([lunch, credit('o', 25_000, at(9, 30, 14), 'ME', { isInternal: true })])).toEqual([]);
    expect(run([lunch, credit('l', 25_000, at(9, 30, 14), 'ABEL', { paybackFor: 'other' })])).toEqual([]);
    expect(run([lunch, credit('big', 500_000, at(9, 30, 14), 'ABEL')])).toEqual([]);
  });

  it('stops at what the expense can still absorb', () => {
    const out = run([debit('taxi', 60_000, at(9, 30)), credit('a', 20_000, at(9, 30, 15), 'ABEL'), credit('b', 20_000, at(9, 30, 16), 'MARTHA'), credit('c', 20_000, at(9, 30, 17), 'YONAS'), credit('d', 20_000, at(9, 30, 18), 'HIWOT')]);
    expect(out[0]!.credits).toHaveLength(3);
  });

  it('remembers a No for that expense', () => {
    expect(run([lunch, credit('a', 25_000, at(9, 30, 18), 'ABEL')], ['payback:lunch'])).toEqual([]);
  });

  it('ignores old deposits, and stops offering once linked', () => {
    expect(run([debit('x', 100_000, at(7, 1)), credit('a', 25_000, at(7, 1, 15), 'ABEL')])).toEqual([]);
    const linked = applyPaybacks([lunch, credit('a', 25_000, at(9, 30, 18), 'ABEL')], { byCredit: { a: 'lunch' } });
    expect(run(linked)).toEqual([]);
  });

  it('prefers the expense that fits the share and is closest in time', () => {
    const out = run([debit('coffee', 8_000, at(9, 30, 11), 'Tomoca'), lunch, credit('a', 25_000, at(9, 30, 18), 'ABEL')]);
    expect(out[0]!.expense.id).toBe('lunch');
  });
});

describe('suggestion cards carry their evidence', () => {
  it('lists each payment with how many days from the expense it came', () => {
    const lunch = debit('lunch', 100_000, at(9, 30));
    const [card] = paybackSuggestionCards(run([credit('early', 25_000, at(9, 29, 14), 'ABEL'), lunch, credit('late', 25_000, at(10, 1, 12), 'MARTHA')]));
    expect(card).toMatchObject({ kind: 'payback', total: 50_000 });
    expect(card!.kind === 'payback' && card!.payments).toEqual([{ name: 'ABEL', amount: 25_000, days: -1 }, { name: 'MARTHA', amount: 25_000, days: 2 }]);
  });
});
