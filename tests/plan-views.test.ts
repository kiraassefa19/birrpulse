import { heroSpoken, heroWording, moreLabel, spentTodayRows, spentTodaySummary, weekLine, weekLineSpoken } from '@/application/plan-views';

describe('plan card views', () => {
  it('words the hero for each view, and for a finished plan', () => {
    expect(heroWording('TODAY', true).label).toBe('Safe to spend today');
    expect(heroWording('WEEK', true).label).toBe('Safe to spend this week');
    expect(heroWording('WEEK', false).label).toBe('Left in this plan');
  });

  it('reads the hero aloud, masking when hidden and never below zero', () => {
    expect(heroSpoken('WEEK', true, 350_000, false)).toBe('Safe to spend this week: 3,500 birr');
    expect(heroSpoken('TODAY', true, 350_000, true)).toBe('Safe to spend today: amount hidden');
    expect(heroSpoken('TODAY', true, -500, false)).toBe('Safe to spend today: 0 birr');
  });

  it('gives the per-day figure for the days left this week', () => {
    expect(weekLine(210_000, 3)).toEqual({ over: false, before: 'About ', amount: 70_000, after: ' a day for 3 days left this week' });
    expect(weekLine(50_000, 1).after).toBe(' a day for 1 day left this week');
    expect(weekLineSpoken(210_000, 3, false)).toBe('About 700 birr a day for 3 days left this week');
    expect(weekLineSpoken(210_000, 3, true)).toBe('About amount hidden a day for 3 days left this week');
  });

  it('shows an overspent week as over', () => {
    expect(weekLine(-30_000, 4)).toEqual({ over: true, before: "Over this week's plan by ", amount: 30_000, after: '' });
    expect(weekLineSpoken(-30_000, 4, false)).toBe("Over this week's plan by 300 birr");
  });

  it('summarises today\'s payments, or nothing', () => {
    expect(spentTodaySummary(0, 0, false)).toBeNull();
    expect(spentTodaySummary(1, 45_000, false)).toEqual({ text: 'Spent today · 1 payment', spoken: 'Spent today, 1 payment, 450 birr' });
    expect(spentTodaySummary(3, 45_000, true)?.spoken).toBe('Spent today, 3 payments, amount hidden');
  });

  it('cuts the list at eight rows', () => {
    expect(spentTodayRows(3)).toEqual({ shown: 3, more: 0 });
    expect(spentTodayRows(8)).toEqual({ shown: 8, more: 0 });
    expect(spentTodayRows(11)).toEqual({ shown: 8, more: 3 });
    expect(moreLabel(3)).toBe('and 3 more');
  });
});
