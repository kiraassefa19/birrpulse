import { greeting, timeAgo } from '@/application/format';
import { sanitizeSettings } from '@/application/settings';
import { CbeSmsParser } from '@/infrastructure/parsers/cbe.parser';
import { GenericSmsParser } from '@/infrastructure/parsers/generic.parser';
import { extractCounterparty } from '@/infrastructure/parsers/shared';
import { sms } from './fixtures';

const bank = { id: 'CUSTOM_X', label: 'X', senders: ['XBank'], enabled: true, builtin: false };

describe('payee names for other banks', () => {
  const parser = new GenericSmsParser(bank);
  const parse = (body: string) => parser.parse(sms('1', 'XBank', body))!;

  it('finds the "to" name on debits', () => {
    expect(parse('Your account has been debited with ETB 1,250.00 to Landlord Rent on 01/10/2026 10:00:00. Balance: ETB 5.00').counterparty).toBe('Landlord Rent');
    expect(parse('You transferred ETB 500.00 to Abebe Tadesse (0911****44) on 01/10/2026').counterparty).toBe('Abebe Tadesse');
    expect(parse('Card purchase of ETB 300.00 at Shoa Supermarket on 01/10/2026').counterparty).toBe('Shoa Supermarket');
  });

  it('finds the "from" name on credits', () => {
    expect(parse('Your account was credited with ETB 500.00 from Kebede Alemu, on 01/10/2026').counterparty).toBe('Kebede Alemu');
  });

  it('does not mistake "to your account" or masked numbers for a name', () => {
    expect(parse('ETB 100.00 was debited to your account 1000123456 on 01/10/2026').counterparty).toBeUndefined();
    expect(extractCounterparty('debited ETB 5 to 1000123456', 'DEBIT')).toBeUndefined();
  });

  it('also helps the CBE parser when its own pattern misses', () => {
    const t = new CbeSmsParser().parse(sms('2', 'CBE', 'Dear Customer, your Account 1*****1234 has been Debited with ETB 100.00 and paid to Sheger Cafe on 01/10/2026. Your Current Balance is ETB 9.00. Thank you for Banking with CBE'))!;
    expect(t.counterparty).toBe('Sheger Cafe');
  });
});

describe('small touches', () => {
  it('formats relative times', () => {
    const now = new Date(2026, 9, 1, 12);
    expect(timeAgo(new Date(2026, 9, 1, 11, 59, 40), now)).toBe('just now');
    expect(timeAgo(new Date(2026, 9, 1, 11, 55), now)).toBe('5 min ago');
    expect(timeAgo(new Date(2026, 9, 1, 9), now)).toBe('3 h ago');
    expect(timeAgo(new Date(2026, 8, 29, 12), now)).toBe('2 days ago');
  });

  it('greets by time of day', () => {
    expect(greeting(new Date(2026, 9, 1, 8))).toBe('Good morning');
    expect(greeting(new Date(2026, 9, 1, 20))).toBe('Good evening');
  });

  it('validates the new settings', () => {
    expect(sanitizeSettings({ scanDays: 90, hideAmounts: true })).toMatchObject({ scanDays: 90, hideAmounts: true });
    expect(sanitizeSettings({ scanDays: 7 }).scanDays).toBe(60);
    expect(sanitizeSettings({}).hideAmounts).toBe(false);
  });
});
