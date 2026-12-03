import { readFileSync } from 'fs';
import { join } from 'path';
import { allSuggestions, suggestBanks } from '@/application/suggestions';
import { announceSmsArrived, handOffToApp, onSmsArrived } from '@/infrastructure/background/sms-arrivals';

describe('a message arriving while the app is open', () => {
  it('goes to the open app, so the background check stands down and nothing is announced twice', () => {
    const heard: string[] = [];
    const stop = onSmsArrived(() => heard.push('app'));
    expect(handOffToApp(true)).toBe(true);
    expect(heard).toEqual(['app']);
    stop();
  });

  it('is left to the background check when the app is closed or not listening', () => {
    const heard: string[] = [];
    const stop = onSmsArrived(() => heard.push('app'));
    expect(handOffToApp(false)).toBe(false); // app in the background: its timers may be paused
    stop();
    expect(handOffToApp(true)).toBe(false); // nobody listening any more
    expect(heard).toEqual([]);
  });

  it('reaches every listener even if one fails', () => {
    const heard: string[] = [];
    const a = onSmsArrived(() => { throw new Error('boom'); });
    const b = onSmsArrived(() => heard.push('b'));
    expect(announceSmsArrived()).toBe(true);
    expect(heard).toEqual(['b']);
    a();
    b();
  });
});

describe('notices behind the bell', () => {
  it('keeps every open notice, once each', () => {
    const banks = suggestBanks([{ sender: 'ZemenBank', count: 3, sample: '' }, { sender: 'Hibret', count: 4, sample: '' }, { sender: 'Wegagen', count: 5, sample: '' }], { dismissed: [] }, (x) => x);
    expect(allSuggestions([undefined, ...banks, banks[1]])).toEqual(banks);
  });

  it('no longer fill Home with cards; Home shows a bell with a count instead', () => {
    const home = readFileSync(join(__dirname, '..', 'src', 'presentation', 'screens', 'DashboardScreen.tsx'), 'utf8');
    expect(home).not.toMatch(/<SuggestionCard\b/);
    expect(home).toMatch(/icon="bell".*badge=\{notices\.length\}/);
  });
});
