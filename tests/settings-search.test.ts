import { searchSettings, SETTINGS_INDEX } from '@/application/settings-search';

describe('settings search', () => {
  it('finds pages by title, best match first', () => {
    expect(searchSettings('bank')[0]).toBe('banks');
    expect(searchSettings('sal')[0]).toBe('salary');
    expect(searchSettings('bill')[0]).toBe('bills');
  });

  it('finds pages by the words people use', () => {
    expect(searchSettings('rent')).toContain('bills');
    expect(searchSettings('dark mode')).toEqual(expect.arrayContaining(['appearance']));
    expect(searchSettings('csv')).toEqual(['data']);
    expect(searchSettings('payday')[0]).toBe('salary');
    expect(searchSettings('notification')).toEqual(['alerts', 'appearance']);
    expect(searchSettings('hide amounts')[0]).toBe('appearance');
  });

  it('needs every word to match', () => {
    expect(searchSettings('bank sms')).toEqual(['banks']);
    expect(searchSettings('bank zzz')).toEqual([]);
  });

  it('returns nothing for an empty search, and covers every page once', () => {
    expect(searchSettings('   ')).toEqual([]);
    expect(new Set(SETTINGS_INDEX.map((e) => e.page)).size).toBe(17);
  });

  it('every page can be found by its own title', () => {
    for (const e of SETTINGS_INDEX) expect(searchSettings(e.title)).toContain(e.page);
  });
});

describe('finding the Equb page', () => {
  it('answers to the ways people spell and describe it', () => {
    for (const q of ['equb', 'ekub', 'ዕቁብ', 'savings group', 'payout']) expect(searchSettings(q)[0]).toBe('equb');
    expect(searchSettings('bank')).not.toContain('equb');
  });
});
