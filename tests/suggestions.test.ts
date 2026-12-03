import { allSuggestions, suggestBanks, suggestSalary } from '@/application/suggestions';
import { sanitizeSettings } from '@/application/settings';
import { Transaction } from '@/domain/transaction';

let n = 0;
const credit = (name: string | undefined, birr: number, month: number, day = 25, o: Partial<Transaction> = {}): Transaction => ({
  id: `t${++n}`, provider: 'CBE', direction: 'CREDIT', kind: 'TRANSFER', amount: birr * 100, counterparty: name,
  occurredAt: new Date(2026, month, day, 10), sourceSmsId: `s${n}`, isInternal: false, ...o,
});
const settings = { salarySenders: [] as string[], dismissed: [] as string[], accounts: [] };

describe('guessing the salary payer', () => {
  it('offers the payer that pays about the same amount each month', () => {
    const s = suggestSalary([credit('ACME PLC', 30_000, 6), credit('ACME PLC', 30_000, 7), credit('ACME PLC', 30_500, 8), credit('A FRIEND', 500, 8, 3)], settings);
    expect(s).toMatchObject({ kind: 'salary', name: 'ACME PLC', count: 3, id: 'salary:acme plc' });
  });

  it('offers the biggest of several regular payers', () => {
    const s = suggestSalary([credit('SIDE JOB', 4_000, 7), credit('SIDE JOB', 4_000, 8), credit('MAIN JOB', 30_000, 7), credit('MAIN JOB', 30_000, 8)], settings);
    expect(s).toMatchObject({ name: 'MAIN JOB' });
  });

  it('ignores one-off, irregular, internal, payback and already-known deposits', () => {
    expect(suggestSalary([credit('ONCE', 9_000, 8)], settings)).toBeUndefined();
    expect(suggestSalary([credit('GIFTS', 100, 7), credit('GIFTS', 5_000, 8)], settings)).toBeUndefined(); // very different amounts
    expect(suggestSalary([credit('WEEKLY', 100, 8, 1), credit('WEEKLY', 100, 8, 8), credit('WEEKLY', 100, 8, 15)], settings)).toBeUndefined(); // not monthly
    expect(suggestSalary([credit('ME', 9_000, 7, 25, { isInternal: true }), credit('ME', 9_000, 8, 25, { isInternal: true })], settings)).toBeUndefined();
    expect(suggestSalary([credit('PAL', 900, 7, 25, { paybackFor: 'x' }), credit('PAL', 900, 8, 25, { paybackFor: 'x' })], settings)).toBeUndefined();
    const known = [credit('ACME', 30_000, 7), credit('ACME', 30_000, 8)];
    expect(suggestSalary(known, { ...settings, salarySenders: ['acme'] })).toBeUndefined();
    expect(suggestSalary(known, { ...settings, dismissed: ['salary:acme'] })).toBeUndefined();
    expect(suggestSalary(known, { ...settings, accounts: [{ id: 'a', name: 'p', provider: 'CBE', digits: '1', type: 'SPENDING', aliases: [], isSalary: true }] })).toBeUndefined();
  });
});

describe('suggesting banks found in the inbox', () => {
  const found = [{ sender: 'ZemenBank', count: 6, sample: 'x' }, { sender: 'OneOff', count: 1, sample: 'y' }, { sender: 'Wegagen', count: 3, sample: 'z' }];

  it('offers senders with a few payment messages, minus the ones turned down', () => {
    const s = suggestBanks(found, { dismissed: ['bank:wegagen'] }, (x) => x);
    expect(s.map((b) => b.id)).toEqual(['bank:zemenbank']);
  });

  it('lists every open notice once, for the Notices sheet', () => {
    const many = suggestBanks([...found, { sender: 'Hibret', count: 4, sample: '' }], { dismissed: [] }, (x) => x);
    expect(allSuggestions([suggestSalary([], settings), ...many, many[0]])).toEqual(many);
  });

  it('remembers what was dismissed, without letting the list grow forever', () => {
    expect(sanitizeSettings({ dismissed: ['a', 'a', 'b'] }).dismissed).toEqual(['a', 'b']);
    expect(sanitizeSettings({ dismissed: Array.from({ length: 300 }, (_, i) => `x${i}`) }).dismissed).toHaveLength(200);
    expect(sanitizeSettings({ dismissed: 'nope' }).dismissed).toEqual([]);
  });
});
