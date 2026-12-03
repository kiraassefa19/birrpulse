import { AccountSummary } from '@/application/accounts';
import { spokenAmount } from '@/application/format';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { nextStep, progress, setupSteps } from '@/application/setup-steps';

const unnamed = (digits: string): AccountSummary => ({ key: `CBE|${digits}`, provider: 'CBE', digits, count: 3, hints: [], kind: 'bank' as const });
const base = { messageCount: 40, settings: cloneDefaults(), accounts: [unnamed('1111')], unsortedCount: 0 };

describe('guided setup', () => {
  it('has nothing left to do for a user with one account, salary marked and everything sorted', () => {
    const steps = setupSteps({ ...base, settings: { ...cloneDefaults(), salarySenders: ['acme'], fullName: 'Selam Tesfaye Kebede' } });
    expect(steps.every((s) => s.done)).toBe(true);
    expect(nextStep(steps)).toBeUndefined();
    expect(progress(steps)).toEqual({ done: 5, total: 5 });
  });

  it('asks for the most useful missing thing first', () => {
    const steps = setupSteps({ ...base, accounts: [unnamed('1111'), unnamed('2222')], unsortedCount: 7 });
    expect(steps.map((s) => [s.id, s.done])).toEqual([['banks', true], ['profile', false], ['accounts', false], ['salary', false], ['unsorted', false]]);
    expect(nextStep(steps)!.id).toBe('profile');
    expect(steps[4]!.hint).toContain('7 payments have');
  });

  it('naming accounts, marking a salary account and sorting complete the steps', () => {
    const settings = { ...cloneDefaults(), fullName: 'Selam Tesfaye', accounts: [{ id: 'A', name: 'Pay', provider: 'CBE', digits: '1111', type: 'SPENDING' as const, aliases: [], isSalary: true }] };
    const steps = setupSteps({ ...base, settings, accounts: [unnamed('2222')], unsortedCount: 1 });
    expect(steps.find((s) => s.id === 'accounts')!.done).toBe(true);
    expect(steps.find((s) => s.id === 'salary')!.done).toBe(true);
    expect(steps.find((s) => s.id === 'unsorted')!.hint).toContain('1 payment has');
  });

  it('asks for the full name until two names are given', () => {
    const done = (fullName: string) => setupSteps({ ...base, settings: { ...cloneDefaults(), fullName } }).find((x) => x.id === 'profile')!.done;
    expect([done(''), done('Selam'), done('Selam Tesfaye')]).toEqual([false, false, true]);
  });

  it('reports a missing bank connection first of all', () => {
    expect(nextStep(setupSteps({ ...base, messageCount: 0 }))!.id).toBe('banks');
  });

  it('remembers when the user dismissed it', () => {
    expect(sanitizeSettings({ setupDismissed: true }).setupDismissed).toBe(true);
    expect(sanitizeSettings({}).setupDismissed).toBe(false);
  });
});

describe('amounts read aloud', () => {
  it('speaks birr and santim naturally', () => {
    expect(spokenAmount(123450)).toBe('1,234 birr and 50 santim');
    expect(spokenAmount(500_000)).toBe('5,000 birr');
    expect(spokenAmount(-25_00)).toBe('minus 25 birr');
    expect(spokenAmount(5)).toBe('0 birr and 5 santim');
  });
});
