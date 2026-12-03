import { Commitment } from '@/application/commitments';
import { Forecast, ForecastEvent } from '@/application/forecast';
import { comingUpRows, dayLabel, fixedCostsLine, goalDueLabel, goalTag, outlook, trendBars } from '@/application/home-extras';

const NOW = new Date(2026, 10, 6, 10); // Fri 6 Nov
const ev = (o: Partial<ForecastEvent>): ForecastEvent => ({ id: 'e', at: new Date(2026, 10, 7), kind: 'BILL', name: 'Water', amount: -10_000, certain: true, ...o });
const day = (n: number, balance: number) => ({ date: new Date(2026, 10, 6 + n), balance, events: [] });
const fc = (o: Partial<Forecast> = {}): Forecast => ({ start: 100, days: [day(0, 100)], events: [], highlights: [], dailySpend: 0, lowest: { date: new Date(2026, 10, 9), balance: 5_000 }, horizon: 14, ...o });
const com = (o: Partial<Commitment>): Commitment => ({ id: 'c', kind: 'BILL', name: 'Water', amount: 100, paid: 0, state: 'DUE', ...o });

describe('dayLabel', () => {
  it('says Today, Tomorrow, then weekday and date', () => {
    expect(dayLabel(new Date(2026, 10, 6, 23), NOW)).toBe('Today');
    expect(dayLabel(new Date(2026, 10, 7), NOW)).toBe('Tomorrow');
    expect(dayLabel(new Date(2026, 10, 14), NOW)).toBe('Sat 14 Nov');
  });
});

describe('comingUpRows', () => {
  it('limits rows, labels salary and counts daily equb days', () => {
    const rows = comingUpRows(fc({ highlights: [ev({ id: 'a', kind: 'SALARY', name: 'Salary', amount: 5_000_000, certain: false }), ev({ id: 'b', kind: 'EQUB', name: 'Market equb', count: 9 }), ev({ id: 'c' }), ev({ id: 'd' }), ev({ id: 'e' }), ev({ id: 'f' })] }), NOW);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ name: 'Salary expected', income: true, expected: true });
    expect(rows[1]?.name).toBe('Market equb · 9 days');
    expect(rows[2]).toMatchObject({ name: 'Water', income: false, expected: false, when: 'Tomorrow' });
  });
});

describe('outlook', () => {
  it('warns when short, otherwise reports the lowest point', () => {
    expect(outlook(fc({ shortOn: new Date(2026, 10, 13) }), NOW)).toMatchObject({ short: true, text: 'You may run short on Fri 13 Nov' });
    expect(outlook(fc(), NOW)).toMatchObject({ short: false, lowest: { when: 'Mon 9 Nov', balance: 5_000 } });
  });
});

describe('trendBars', () => {
  it('scales between lowest and highest and flags negatives', () => {
    const bars = trendBars([day(0, -100), day(1, 100), day(2, 300)]);
    expect(bars.map((b) => b.negative)).toEqual([true, false, false]);
    expect(bars[0]?.height).toBeCloseTo(0.12);
    expect(bars[2]?.height).toBe(1);
  });
  it('copes with a flat or empty forecast', () => {
    expect(trendBars([])).toEqual([]);
    expect(trendBars([day(0, 5), day(1, 5)]).every((b) => b.height > 0)).toBe(true);
  });
});

describe('fixedCostsLine', () => {
  it('shows the most pressing three with their state', () => {
    const line = fixedCostsLine([
      com({ id: '1', name: 'Rent', state: 'DUE' }),
      com({ id: '2', name: 'Water', state: 'UPCOMING', due: new Date(2026, 10, 20) }),
      com({ id: '3', name: 'Gym', state: 'PAID', paid: 100 }),
      com({ id: '4', name: 'Late fee', state: 'LATE' }),
      com({ id: '5', name: 'Equb', state: 'PART' }),
      com({ id: '6', name: 'Net', state: 'UPCOMING' }),
    ]);
    expect(line).toBe('Late fee late · Rent to pay · Equb part paid · +2 more');
  });
  it('reads All paid, and nothing for no items', () => {
    expect(fixedCostsLine([com({ state: 'PAID', paid: 100 })])).toBe('All paid this period');
    expect(fixedCostsLine([])).toBe('');
    expect(fixedCostsLine([com({ name: 'Water', state: 'UPCOMING', due: new Date(2026, 10, 20) })])).toBe('Water due 20 Nov');
  });
});

describe('goal labels', () => {
  it('words the due date', () => {
    expect(goalDueLabel(-3)).toBe('Overdue by 3 days');
    expect(goalDueLabel(0)).toBe('Due today');
    expect(goalDueLabel(1)).toBe('Due tomorrow');
    expect(goalDueLabel(12)).toBe('Due in 12 days');
    expect(goalDueLabel(152)).toBe('Due in 5 months');
  });
  it('tags states', () => {
    expect(goalTag('BEHIND').tone).toBe('warning');
    expect(goalTag('FUNDED').tone).toBe('accent');
    expect(goalTag('OVERDUE').tone).toBe('danger');
  });
});
