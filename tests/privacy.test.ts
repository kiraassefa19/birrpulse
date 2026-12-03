import { GRACE_MS, LOCK_OPTIONS, redactAmounts, redactingNotifier, shouldLock } from '@/application/privacy';
import { runNotifications } from '@/application/run-notifications';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { Transaction } from '@/domain/transaction';

describe('app lock', () => {
  const now = 1_000_000;
  it('never asks when it is off', () => {
    expect(shouldLock('OFF', null, now)).toBe(false);
    expect(shouldLock('OFF', now - 10 * 60_000, now)).toBe(false);
  });

  it('always asks on a fresh start when it is on', () => {
    for (const lock of ['NOW', 'MINUTE', 'FIVE'] as const) expect(shouldLock(lock, null, now)).toBe(true);
  });

  it('lets a short trip to a system screen pass, even for "right away"', () => {
    expect(shouldLock('NOW', now - (GRACE_MS - 1), now)).toBe(false);
    expect(shouldLock('NOW', now - GRACE_MS, now)).toBe(true);
  });

  it('waits the chosen time before asking again', () => {
    expect(shouldLock('MINUTE', now - 59_000, now)).toBe(false);
    expect(shouldLock('MINUTE', now - 60_000, now)).toBe(true);
    expect(shouldLock('FIVE', now - 4 * 60_000, now)).toBe(false);
    expect(shouldLock('FIVE', now - 5 * 60_000, now)).toBe(true);
    expect(LOCK_OPTIONS.map((o) => o.key)).toEqual(['OFF', 'NOW', 'MINUTE', 'FIVE']);
  });
});

describe('hiding amounts in notifications', () => {
  it('replaces money, and only money', () => {
    expect(redactAmounts('Spent 5,000.00 ETB')).toBe('Spent ••••');
    expect(redactAmounts("You've spent 7,250.50 ETB of 15,000.00 ETB.")).toBe("You've spent •••• of ••••.");
    expect(redactAmounts('4 new transactions')).toBe('4 new transactions');
    expect(redactAmounts('Wants: 80% used')).toBe('Wants: 80% used');
    expect(redactAmounts('Rent is due now')).toBe('Rent is due now');
  });

  it('hides amounts in the title and body of what is sent, and keeps the rest', async () => {
    const sent: { title: string; body: string; txId?: string }[] = [];
    await redactingNotifier({ notify: async (c) => void sent.push(c) }).notify({ title: 'Spent 500.00 ETB', body: 'Sheger Cafe · 1,000.00 ETB', txId: 'a' });
    expect(sent).toEqual([{ title: 'Spent ••••', body: 'Sheger Cafe · ••••', txId: 'a' }]);
  });

  it('applies to everything runNotifications sends, only when switched on', async () => {
    const tx = (o: Partial<Transaction>): Transaction => ({ id: `t${Math.random()}`, provider: 'CBE', direction: 'DEBIT', kind: 'PAYMENT', amount: 500_000, occurredAt: new Date(2026, 9, 10, 11), sourceSmsId: 'x', isInternal: false, counterparty: 'Cafe', ...o });
    const run = async (hide: boolean) => {
      let state = { initialized: false, ids: [] as string[] };
      const ledger = { load: async () => state, save: async (s: typeof state) => void (state = s) };
      const sent: string[] = [];
      const notifier = { notify: async (c: { title: string; body: string }) => void sent.push(`${c.title} | ${c.body}`) };
      const settings = { ...cloneDefaults(), hideInNotifications: hide };
      const now = new Date(2026, 9, 10, 12);
      await runNotifications({ txs: [], settings, ledger, notifier, now });
      await runNotifications({ txs: [tx({})], settings, ledger, notifier, now });
      return sent;
    };
    expect((await run(false)).join('\n')).toMatch(/5,000\.00 ETB/);
    const hidden = (await run(true)).join('\n');
    expect(hidden).toMatch(/Spent ••••/);
    expect(hidden).not.toMatch(/\d,\d{3}\.\d{2}/);
  });
});

describe('privacy settings are kept safely', () => {
  it('default to off', () => {
    expect(sanitizeSettings({})).toMatchObject({ appLock: 'OFF', hideInNotifications: false, blockScreenshots: false });
  });
  it('keep known choices and drop anything else', () => {
    expect(sanitizeSettings({ appLock: 'FIVE', hideInNotifications: true, blockScreenshots: true })).toMatchObject({ appLock: 'FIVE', hideInNotifications: true, blockScreenshots: true });
    expect(sanitizeSettings({ appLock: 'sometimes', hideInNotifications: 'yes', blockScreenshots: 1 })).toMatchObject({ appLock: 'OFF', hideInNotifications: false, blockScreenshots: false });
  });
});

describe('privacy settings can be found, and the lock is wired into the app', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const path = require('path');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { searchSettings } = require('@/application/settings-search');

  it('is found by search', () => {
    expect(searchSettings('app lock')).toContain('appearance');
    expect(searchSettings('fingerprint')).toContain('appearance');
    expect(searchSettings('screenshot')).toContain('appearance');
  });

  it('keeps the app mounted under the lock, and applies the screenshot choice', () => {
    const app = fs.readFileSync(path.join(__dirname, '../src/presentation/App.tsx'), 'utf8');
    expect(app).toContain("hidden: { display: 'none' }");
    expect(app).toContain('shouldLock(lock, leftAt.current, Date.now())');
    expect(app).toContain('setScreenshotsBlocked(settings.blockScreenshots)');
    expect(app).toContain('if (!ready) return <LaunchScreen />');
  });
});
