import { DEFAULT_QUIET, digestHint, hourWords, largePaymentText, parseLargePayment, stepHour, withQuietHour } from '@/application/alerts-form';
import { canAddRule, ruleMoney, fieldsOf, newRuleId, parseRuleFields, saveRule, sortRules } from '@/application/amount-rule-form';
import { MAX_AMOUNT_RULES, AmountRule, describeRule } from '@/application/amount-rules';
import { madeOn, summaryLines } from '@/application/backup-form';
import { sampleDate, todayLine } from '@/application/calendar-sample';
import { describeQuiet } from '@/application/quiet-hours';

describe('alerts form', () => {
  it('words hours', () => {
    expect([0, 7, 12, 13, 20, 23].map(hourWords)).toEqual(['12 am', '7 am', '12 pm', '1 pm', '8 pm', '11 pm']);
    expect(describeQuiet(DEFAULT_QUIET)).toBe('10 pm to 7 am');
  });
  it('steps round the clock', () => {
    expect(stepHour(23, 1)).toBe(0);
    expect(stepHour(0, -1)).toBe(23);
  });
  it('never lets quiet hours start and end together', () => {
    expect(withQuietHour({ from: 22, to: 7 }, 'to', 22)).toEqual({ from: 21, to: 22 });
    expect(withQuietHour({ from: 22, to: 7 }, 'from', 7)).toEqual({ from: 7, to: 8 });
    expect(withQuietHour({ from: 22, to: 7 }, 'from', 23)).toEqual({ from: 23, to: 7 });
  });
  it('describes the summary time', () => {
    expect(digestHint('OFF', 20)).toBe('');
    expect(digestHint('DAILY', 20)).toBe('Sent after 8 pm');
    expect(digestHint('WEEKLY', 18)).toBe('Sent on Sunday after 6 pm');
  });
  it('parses the large-payment amount', () => {
    expect(parseLargePayment('5,000')).toEqual({ ok: true, value: 500_000 });
    expect(parseLargePayment('')).toMatchObject({ ok: false });
    expect(parseLargePayment('0')).toMatchObject({ ok: false });
    expect(parseLargePayment('abc')).toMatchObject({ ok: false });
    expect(largePaymentText(500_000)).toBe('5000');
    expect(largePaymentText(0)).toBe('');
  });
});

describe('calendar sample', () => {
  const d = new Date(2026, 9, 17);
  it('writes a date in each calendar', () => {
    expect(sampleDate(d, 'GREGORIAN')).toContain('2026');
    expect(todayLine(d, 'ETHIOPIAN')).toBe('Today is Saturday, 7 Tikimt 2019');
    expect(todayLine(d, 'ETHIOPIAN_AM')).toContain('ጥቅምት');
  });
});

describe('backup form', () => {
  it('lists what a backup holds', () => {
    const lines = summaryLines({ buckets: 6, bills: 1, equbs: 0, goals: 0, banks: 2, choices: 0, messages: 0 });
    expect(lines).toEqual(['6 buckets', '1 bill', '2 banks', 'No saved messages (they are read again from your inbox)']);
    expect(summaryLines({ buckets: 1, bills: 0, equbs: 0, goals: 0, banks: 0, choices: 3, messages: 1 })).toEqual(['1 bucket', '3 choices you made by hand', '1 saved message']);
  });
  it('says when it was made', () => {
    expect(madeOn({ buckets: 0, bills: 0, equbs: 0, goals: 0, banks: 0, choices: 0, messages: 0 }, String)).toBe('');
    expect(madeOn({ buckets: 0, bills: 0, equbs: 0, goals: 0, banks: 0, choices: 0, messages: 0, createdAt: new Date(2026, 0, 1) }, () => 'x')).toBe('Made on x');
  });
});

describe('amount rule form', () => {
  it('validates', () => {
    expect(parseRuleFields({ from: '5000', to: '', bucket: 'family' }, 'r1')).toEqual({ ok: true, rule: { id: 'r1', min: 500_000, bucket: 'family' } });
    expect(parseRuleFields({ from: '1,000', to: '5000', bucket: 'a' }, 'r1')).toEqual({ ok: true, rule: { id: 'r1', min: 100_000, max: 500_000, bucket: 'a' } });
    expect(parseRuleFields({ from: 'x', to: '', bucket: 'a' }, 'r')).toMatchObject({ ok: false });
    expect(parseRuleFields({ from: '10', to: 'y', bucket: 'a' }, 'r')).toMatchObject({ ok: false });
    expect(parseRuleFields({ from: '10', to: '5', bucket: 'a' }, 'r')).toMatchObject({ ok: false });
    expect(parseRuleFields({ from: '10', to: '', bucket: null }, 'r')).toMatchObject({ ok: false });
    expect(parseRuleFields({ from: '10', to: '10', bucket: 'a' }, 'r')).toMatchObject({ ok: true });
  });
  it('adds, edits, sorts and caps', () => {
    const a: AmountRule = { id: 'rule-1', min: 900, bucket: 'a' };
    const b: AmountRule = { id: 'rule-2', min: 100, max: 500, bucket: 'b' };
    expect(newRuleId([a, b])).toBe('rule-3');
    expect(newRuleId([{ ...a, id: 'rule-2' }])).toBe('rule-3');
    expect(saveRule([a], b)).toEqual([a, b]);
    expect(saveRule([a, b], { ...b, bucket: 'c' })[1]!.bucket).toBe('c');
    expect(sortRules([a, b]).map((r) => r.id)).toEqual(['rule-2', 'rule-1']);
    expect(fieldsOf(b)).toEqual({ from: '1', to: '5', bucket: 'b' });
    expect(canAddRule(Array.from({ length: MAX_AMOUNT_RULES }, (_, i) => ({ ...a, id: `r${i}` })))).toBe(false);
    expect(canAddRule([a])).toBe(true);
    expect(describeRule({ id: 'x', min: 500_000, bucket: 'a' }, ruleMoney)).toBe('5,000 ETB or more');
    expect(describeRule({ id: 'x', min: 100_050, max: 500_000, bucket: 'a' }, ruleMoney)).toBe('1,000.50 ETB to 5,000 ETB');
  });
});
