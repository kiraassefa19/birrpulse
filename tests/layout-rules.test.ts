import { BREAKPOINTS, columnWidth, layoutRules, MIN_TOUCH } from '@/presentation/layout-rules';
import { initials } from '@/presentation/ui/initials';

describe('responsive layout rules', () => {
  it.each([
    [320, { compact: true, isWide: false, columns: 1, gutter: 12 }],
    [360, { compact: false, isWide: false, columns: 1, gutter: 16 }],
    [411, { compact: false, isWide: false, columns: 1, gutter: 16 }],
    [600, { compact: false, isWide: true, columns: 2, gutter: 24 }],
    [1024, { compact: false, isWide: true, columns: 2, gutter: 24 }],
  ])('at %i dp', (width, expected) => expect(layoutRules(width)).toMatchObject(expected));

  it('caps how wide content can grow so lines stay readable', () => {
    expect(layoutRules(700).maxContent).toBe(720);
    expect(layoutRules(1200).maxContent).toBe(880);
  });

  it('switches to two columns exactly at the tablet breakpoint', () => {
    expect(layoutRules(BREAKPOINTS.wide - 1).columns).toBe(1);
    expect(layoutRules(BREAKPOINTS.wide).columns).toBe(2);
  });

  it('never makes a column wider than the screen allows, so cards cannot overflow or overlap', () => {
    for (let width = 280; width <= 1400; width += 10) {
      const rules = layoutRules(width);
      const col = columnWidth(width);
      expect(col).toBeGreaterThan(0);
      const used = rules.columns * col + (rules.columns - 1) * rules.gutter + rules.gutter * 2;
      expect(used).toBeLessThanOrEqual(Math.min(width, rules.maxContent));
    }
  });

  it('leaves room for readable cards even on the smallest phones', () => {
    expect(columnWidth(320)).toBeGreaterThanOrEqual(280);
    expect(columnWidth(600)).toBeGreaterThanOrEqual(260);
  });

  it('asks for touch targets of at least 44dp', () => {
    expect(MIN_TOUCH).toBeGreaterThanOrEqual(44);
  });
});

describe('avatar initials', () => {
  it('uses up to two letters and copes with empty names', () => {
    expect(initials('Selam Tesfaye Kebede')).toBe('ST');
    expect(initials('  selam ')).toBe('S');
    expect(initials('')).toBe('');
    expect(initials(undefined)).toBe('');
  });
});

import { dayLabel, FILTERS, matchesFilter } from '@/application/activity-filter';
import { Transaction } from '@/domain/transaction';

describe('activity filters', () => {
  const base: Transaction = { id: 'a', provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 100, occurredAt: new Date(2026, 9, 1), sourceSmsId: 's', isInternal: false };

  it('offers every filter the screen shows', () => {
    expect(FILTERS.map((f) => f.key)).toEqual(['ALL', 'INCOME', 'SPENT', 'SAVED', 'SALARY', 'UNSORTED', 'INTERNAL', 'SPLITS']);
  });

  it('sorts spending, income, transfers and salary apart', () => {
    const credit = { ...base, direction: 'CREDIT' as const };
    expect(matchesFilter(base, 'SPENT')).toBe(true);
    expect(matchesFilter(credit, 'SPENT')).toBe(false);
    expect(matchesFilter(credit, 'INCOME')).toBe(true);
    expect(matchesFilter({ ...credit, paybackApplied: 100 }, 'INCOME')).toBe(false); // fully a payback, not income
    expect(matchesFilter({ ...base, isInternal: true }, 'SPENT')).toBe(false);
    expect(matchesFilter({ ...base, isInternal: true }, 'INTERNAL')).toBe(true);
    expect(matchesFilter({ ...credit, isSalary: true }, 'SALARY')).toBe(true);
    expect(matchesFilter(base, 'UNSORTED')).toBe(true);
    expect(matchesFilter({ ...base, bucket: 'WANTS' }, 'UNSORTED')).toBe(false);
    expect(matchesFilter({ ...base, repaid: 50 }, 'SPLITS')).toBe(true);
  });

  it('labels days naturally', () => {
    const now = new Date(2026, 9, 10, 15);
    expect(dayLabel(new Date(2026, 9, 10, 8), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 9, 9, 23), now)).toBe('Yesterday');
    expect(dayLabel(new Date(2026, 8, 1), now)).toMatch(/Sep/);
    expect(dayLabel(new Date(2025, 8, 1), now)).toMatch(/2025/);
  });
});

import { MIN_NAME_TEXT, nameTextWidth } from '@/presentation/screens/settings/bucket-row-layout';

describe('bucket card name field', () => {
  it('always has room to show the bucket name, from the smallest phone to a tablet', () => {
    for (let width = 320; width <= 1200; width += 20) {
      expect(nameTextWidth(width)).toBeGreaterThanOrEqual(MIN_NAME_TEXT);
    }
  });

  it('would have been squeezed to almost nothing in the old one-row layout', () => {
    // swatch + name + 76dp share + % sign + delete in one row, on a 360dp phone
    const old = 360 - 16 * 2 - 16 * 2 - 44 - 76 - 16 - 44 - 8 * 4 - 16 * 2;
    expect(old).toBeLessThan(MIN_NAME_TEXT / 2);
  });
});
