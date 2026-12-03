import { applyDebtNotes } from '@/application/debt-notes';
import { cleanDebtNote, debtActivityLabel, debtDueLabel, debtSections, debtTone, debtTotals, repaidShare, settledTag } from '@/application/debt-view';
import { billAmountUpdate, billInsightLine } from '@/application/bill-view';
import { equbCostView, equbRoundActions, joinLine, withMissed } from '@/application/equb-view';
import { Debt } from '@/application/debts';
import { formatEtb } from '@/domain/money';

const now = new Date(2026, 10, 9, 12);
const debt = (name: string, principal: number, repaid = 0): Debt => ({ name, principal, repaid, outstanding: Math.max(0, principal - repaid), last: new Date(2026, 10, 3) });
const views = (ds: Debt[], notes = {}) => applyDebtNotes(ds, 'OWE', notes, now);

describe('debt view', () => {
  it('orders open debts overdue first, then soonest due, then biggest, and folds settled ones away', () => {
    const v = views(
      [debt('Big', 900_000), debt('Late', 100_000), debt('Soon', 200_000), debt('Cash', 300_000), debt('Done', 100_000, 100_000)],
      { 'OWE:late': { due: '2026-11-05' }, 'OWE:soon': { due: '2026-11-12' }, 'OWE:cash': { settled: true } },
    );
    const s = debtSections(v);
    expect(s.open.map((d) => d.name)).toEqual(['Late', 'Soon', 'Big']);
    expect(s.settled.map((d) => [d.name, settledTag(d)])).toEqual([['Cash', 'Settled in cash'], ['Done', 'Paid back']]);
  });

  it('totals what is open on each side and counts overdue ones', () => {
    const owe = views([debt('A', 500_000, 100_000), debt('B', 100_000)], { 'OWE:b': { due: '2026-11-01' } });
    const owed = applyDebtNotes([debt('C', 250_000)], 'OWED', {}, now);
    expect(debtTotals(owe, owed)).toEqual({ owe: 500_000, owed: 250_000, overdue: 1 });
  });

  it('words the due day and its tone', () => {
    const one = (due: string) => views([debt('A', 100_000)], { 'OWE:a': { due } })[0]!;
    expect(debtDueLabel(one('2026-11-14'), now)).toBe('Due in 5 days · 14 Nov');
    expect(debtDueLabel(one('2026-11-10'), now)).toBe('Due tomorrow · 10 Nov');
    expect(debtDueLabel(one('2026-11-09'), now)).toBe('Due today · 9 Nov');
    expect(debtDueLabel(one('2026-11-06'), now)).toBe('Overdue by 3 days · 6 Nov');
    expect(debtDueLabel(one('2026-11-08'), now)).toBe('Overdue by 1 day · 8 Nov');
    expect(debtTone(one('2026-11-06'))).toBe('bad');
    expect(debtTone(one('2026-11-10'))).toBe('warn');
    expect(debtTone(one('2026-12-10'))).toBe('ok');
    expect(debtDueLabel(views([debt('A', 100_000)])[0]!, now)).toBeUndefined();
    expect(debtDueLabel(views([debt('A', 100_000)], { 'OWE:a': { due: '2026-11-06', settled: true } })[0]!, now)).toBeUndefined();
  });

  it('measures what is paid back, labels activity and trims the note', () => {
    expect(repaidShare({ principal: 400_000, repaid: 100_000 })).toBe(0.25);
    expect(repaidShare({ principal: 100_000, repaid: 900_000 })).toBe(1);
    expect(repaidShare({ principal: 0, repaid: 0 })).toBe(0);
    expect(debtActivityLabel({ side: 'OWE', last: new Date(2026, 10, 3) }, now)).toBe('Borrowed 3 Nov');
    expect(debtActivityLabel({ side: 'OWED', last: new Date(2026, 10, 3) }, now)).toBe('Lent 3 Nov');
    expect(cleanDebtNote(`  ${'x'.repeat(200)}  `)).toHaveLength(120);
  });
});

describe('equb cost and missed rounds', () => {
  it('lists paid in, to pay and received, and says what the collector keeps only when there is a fee', () => {
    const base = { contributed: 300_000, toPay: 900_000, received: 0, fee: 0 };
    const none = equbCostView(base);
    expect(none.rows.map((r) => r.label)).toEqual(['Paid in so far', 'Still to pay', 'Received']);
    expect(none.notes.map((n) => joinLine(n, formatEtb))).toEqual(['Over a whole equb you pay in about what you take out.']);
    const fee = equbCostView({ ...base, fee: 50_000 });
    expect(joinLine(fee.notes[0]!, (s) => `${s / 100}`)).toBe('The collector keeps 500 over the whole equb.');
    expect(fee.notes).toHaveLength(2);
  });

  it('offers "missed" only on assumed rounds of a cash equb, and undo on missed ones', () => {
    const cash = { equb: { cash: true } } as never;
    const bank = { equb: { cash: false } } as never;
    expect(equbRoundActions(cash, { state: 'PAID', assumed: true })).toEqual(['missed']);
    expect(equbRoundActions(bank, { state: 'PAID', assumed: true })).toEqual([]);
    expect(equbRoundActions(cash, { state: 'LATE', missed: true })).toEqual(['markPaid', 'undoMissed']);
    expect(equbRoundActions(cash, { state: 'DUE' })).toEqual(['markPaid']);
    expect(equbRoundActions(cash, { state: 'PAID', manual: true })).toEqual(['undoManual']);
    expect(equbRoundActions(cash, { state: 'PAID' })).toEqual([]);
  });

  it('adds and removes a missed key without duplicates', () => {
    expect(withMissed(['a:1'], 'a:2', true)).toEqual(['a:1', 'a:2']);
    expect(withMissed(['a:1', 'a:2'], 'a:2', true)).toEqual(['a:1', 'a:2']);
    expect(withMissed(['a:1', 'a:2'], 'a:1', false)).toEqual(['a:2']);
  });
});

describe('bill insight text', () => {
  it('writes the usual amount with its range and the last one', () => {
    expect(billInsightLine({ typical: 110_000, lowest: 90_000, highest: 130_000, last: 150_000 }, formatEtb)).toBe(`Usually about ${formatEtb(110_000)} (between ${formatEtb(90_000)} and ${formatEtb(130_000)}) · last ${formatEtb(150_000)}`);
    expect(billInsightLine({ typical: 100_000, lowest: 100_000, highest: 100_000, last: 100_000 }, formatEtb)).not.toContain('between');
  });

  it('offers a new amount only when it differs by more than 10%', () => {
    expect(billAmountUpdate({ amount: 100_000 }, { typical: 110_400 })).toBeUndefined();
    expect(billAmountUpdate({ amount: 100_000 }, { typical: 125_300 })).toBe(125_000);
    expect(billAmountUpdate({ amount: 100_000 }, { typical: 80_000 })).toBe(80_000);
  });
});
