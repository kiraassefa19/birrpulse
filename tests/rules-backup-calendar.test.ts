import { addTag, annotate, annotationOf, applyAnnotations, receiptFileName, sanitizeAnnotations } from '@/application/annotations';
import { AmountRule, describeRule, ruleFor, sanitizeAmountRules } from '@/application/amount-rules';
import { createBackup, parseBackup, tooBigToShare } from '@/application/backup';
import { billInsight, suggestBillAmounts, updateBillAmount } from '@/application/bill-insight';
import { Bill } from '@/application/bills';
import { assignBucket, EMPTY_RULES, resolveBucket } from '@/application/categorization';
import { fmtDate, getCalendar, setCalendar } from '@/application/dates';
import { daysInEthiopianMonth, formatEthiopian, fromEthiopian, isEthiopianLeap, toEthiopian } from '@/application/ethiopian-calendar';
import { incomeByCategory, isIncome } from '@/application/income';
import { addSavedView, removeSavedView, sanitizeSavedViews } from '@/application/saved-views';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { setSplit } from '@/application/splits';
import { cloneBuckets, DEFAULT_BUCKETS } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({ id: `r${++n}`, provider: 'CBE', direction: 'DEBIT', kind: 'TRANSFER', amount: 100_000, occurredAt: new Date(2026, 9, 1, 12), sourceSmsId: `r${n}`, isInternal: false, ...o });
const at = (y: number, m: number, d: number) => new Date(y, m, d, 12);
const buckets = cloneBuckets(DEFAULT_BUCKETS);

describe('filing a payment by its size', () => {
  const rules: AmountRule[] = [{ id: 'a', min: 500_000, bucket: 'FAMILY' }, { id: 'b', min: 2_000_000, bucket: 'OTHER' }];
  const pay = (birr: number, o: Partial<Transaction> = {}) => ({ direction: 'DEBIT' as const, isInternal: false, amount: birr * 100, ...o });

  it('uses the rule with the biggest minimum that fits, and nothing below the smallest', () => {
    expect(ruleFor(pay(6_000), rules, buckets)).toBe('FAMILY');
    expect(ruleFor(pay(25_000), rules, buckets)).toBe('OTHER');
    expect(ruleFor(pay(100), rules, buckets)).toBeUndefined();
  });

  it('respects an upper limit, skips credits and own transfers, and ignores a bucket that no longer exists', () => {
    expect(ruleFor(pay(4_000), [{ id: 'c', min: 100_000, max: 300_000, bucket: 'FAMILY' }], buckets)).toBeUndefined();
    expect(ruleFor(pay(2_000), [{ id: 'c', min: 100_000, max: 300_000, bucket: 'FAMILY' }], buckets)).toBe('FAMILY');
    expect(ruleFor({ ...pay(6_000), direction: 'CREDIT' }, rules, buckets)).toBeUndefined();
    expect(ruleFor(pay(6_000, { isInternal: true }), rules, buckets)).toBeUndefined();
    expect(ruleFor(pay(6_000), [{ id: 'g', min: 0, bucket: 'GONE' }], buckets)).toBeUndefined();
  });

  it('only decides when nothing better does: a name, a known merchant or the user\'s own choice come first', () => {
    const named = tx({ amount: 800_000, counterparty: 'Tomoca Coffee' });
    expect(resolveBucket(named, EMPTY_RULES, buckets, rules)).toBe('FOOD');
    const person = tx({ amount: 800_000, counterparty: 'Abebe Kebede' });
    expect(resolveBucket(person, EMPTY_RULES, buckets, rules)).toBe('FAMILY');
    expect(resolveBucket(person, assignBucket(EMPTY_RULES, person, 'HEALTH', false), buckets, rules)).toBe('HEALTH');
    expect(resolveBucket(tx({ amount: 5_000, counterparty: 'Abebe Kebede' }), EMPTY_RULES, buckets, rules)).toBeUndefined();
  });

  it('survives a reload, and reads in words', () => {
    expect(sanitizeAmountRules([...rules, { id: 'a', min: 1, bucket: 'X' }, { id: 'bad', min: -5, bucket: 'X' }, { id: 'inv', min: 500, max: 100, bucket: 'X' }, { id: 'nob', min: 1 }])).toEqual(rules);
    expect(sanitizeSettings(JSON.parse(JSON.stringify({ amountRules: rules }))).amountRules).toEqual(rules);
    const money = (s: number) => `${s / 100} ETB`;
    expect(describeRule(rules[0]!, money)).toBe('5000 ETB or more');
    expect(describeRule({ id: 'x', min: 100_000, max: 300_000, bucket: 'F' }, money)).toBe('1000 ETB to 3000 ETB');
  });
});

describe('a bill that changes every month', () => {
  const eeu: Bill = { id: 'e', name: 'Electricity', amount: 100_000, dayFrom: 10, dayTo: 15, payee: 'EEU' };
  const paid = (birr: number[], payee = 'EEU') => birr.map((b, i) => tx({ amount: b * 100, counterparty: payee, occurredAt: at(2026, 4 + i, 12) }));
  const now = at(2026, 9, 20);

  it('shows what it usually comes to and whether the last one was unusually high', () => {
    const i = billInsight(eeu, paid([950, 1050, 1000, 1600]), now)!;
    expect(i).toMatchObject({ typical: 102_500, last: 160_000, lowest: 95_000, highest: 160_000, count: 4, unusuallyHigh: true });
    expect(billInsight(eeu, paid([950, 1050, 1000, 1100]), now)!.unusuallyHigh).toBe(false);
  });

  it('needs the payee\'s name and at least two payments to say anything', () => {
    expect(billInsight({ ...eeu, payee: undefined }, paid([1, 2, 3]), now)).toBeUndefined();
    expect(billInsight(eeu, paid([1000]), now)).toBeUndefined();
    expect(billInsight(eeu, paid([1000, 1010], 'SOMEONE ELSE'), now)).toBeUndefined();
  });

  it('offers to update the amount once three payments agree it is different, and not for small drift or once declined', () => {
    const [s] = suggestBillAmounts([eeu], paid([1500, 1550, 1450]), [], now);
    expect(s).toMatchObject({ kind: 'billAmount', billId: 'e', from: 100_000, to: 150_000 });
    expect(suggestBillAmounts([eeu], paid([1000, 1020, 980]), [], now)).toEqual([]);
    expect(suggestBillAmounts([eeu], paid([1500, 1550]), [], now)).toEqual([]);
    expect(suggestBillAmounts([eeu], paid([1500, 1550, 1450]), [s!.id], now)).toEqual([]);
    expect(updateBillAmount([eeu], 'e', 150_000)[0]).toMatchObject({ amount: 150_000, approx: true });
  });
});

describe('a backup you can keep', () => {
  const settings = sanitizeSettings({
    ...cloneDefaults(),
    fullName: 'Kebede Alemu',
    equbs: [{ id: 'eq', name: 'Office equb', amount: 500_000, frequency: 'MONTHLY', members: 12, start: '2026-10-01', payee: 'Selam Equb' }],
    goals: [{ id: 'g', name: 'Fees', kind: 'YEARLY', target: 1_200_000, due: '2027-10-01', saved: 0, since: '2026-10-01' }],
    calendar: 'ETHIOPIAN',
  });
  const parts = [{ bucket: 'GROCERIES', amount: 60_000 }, { bucket: 'SHOPPING', amount: 40_000 }];
  const t1 = tx({});
  const bucketRules = addTag(setSplit({ ...EMPTY_RULES, byCounterparty: { abebe: 'FAMILY' } }, t1, parts), t1, 'gift');
  const transferRules = { byTx: { a: 'SAVINGS' as const }, byCounterparty: {} };
  const paybackRules = { byCredit: { c1: 'e1' } };
  const messages = [{ id: 'm1', sender: 'CBE', body: 'Dear Customer...', receivedAt: at(2026, 9, 5) }, { id: 'm2', sender: '127', body: 'You have paid...', receivedAt: at(2026, 9, 6) }];

  it('keeps everything the user set up and chose, and the messages when asked', () => {
    const parsed = parseBackup(createBackup({ settings, bucketRules, transferRules, paybackRules, messages }, at(2026, 9, 17)));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.contents.settings).toEqual(settings);
    expect(parsed.contents.settings.calendar).toBe('ETHIOPIAN');
    expect(parsed.contents.bucketRules.byCounterparty).toEqual({ abebe: 'FAMILY' });
    expect(parsed.contents.bucketRules.splits?.[t1.id]).toEqual(parts);
    expect(annotationOf(parsed.contents.bucketRules, t1)).toEqual({ tags: ['gift'] });
    expect(parsed.contents.transferRules).toEqual(transferRules);
    expect(parsed.contents.paybackRules).toEqual(paybackRules);
    expect(parsed.contents.messages).toEqual(messages);
    expect(parsed.summary).toMatchObject({ equbs: 1, goals: 1, messages: 2, buckets: 11 });
    expect(parsed.summary.choices).toBe(1 + 1 + 1 + 1 + 1); // a name rule, a tag, a split, a transfer choice, a payback
    expect(parsed.summary.createdAt?.getTime()).toBe(at(2026, 9, 17).getTime());
  });

  it('leaves the messages out unless asked, since they are read again from the phone', () => {
    const parsed = parseBackup(createBackup({ settings, bucketRules, transferRules, paybackRules }));
    expect(parsed.ok && parsed.contents.messages).toEqual([]);
  });

  it('accepts the text as pasted, even with a code fence or stray spaces around it', () => {
    const text = createBackup({ settings, bucketRules, transferRules, paybackRules });
    expect(parseBackup(`  \n${text}\n  `).ok).toBe(true);
    expect(parseBackup('```json\n' + text + '\n```').ok).toBe(true);
  });

  it('refuses anything that is not a whole BirrPulse backup, and says why', () => {
    const bad = (t: string) => { const p = parseBackup(t); return p.ok ? 'ok' : p.error; };
    expect(bad('')).toMatch(/Paste/);
    expect(bad('hello')).toMatch(/not a BirrPulse backup/);
    expect(bad('{"app":"other","version":1,"settings":{}}')).toMatch(/not a BirrPulse backup/);
    expect(bad('{"app":"birrpulse","version":99,"settings":{}}')).toMatch(/newer version/);
    expect(bad('{"app":"birrpulse","version":1}')).toMatch(/no settings/);
    expect(bad(createBackup({ settings, bucketRules, transferRules, paybackRules }).slice(0, 200))).toMatch(/not a BirrPulse backup/); // cut short
  });

  it('drops damaged parts without throwing the rest away', () => {
    const text = JSON.stringify({ app: 'birrpulse', version: 1, settings: { buckets: 'nope', fullName: 'Kebede' }, transferRules: { byTx: { a: 'NONSENSE', b: 'OWN' }, byCounterparty: {} }, messages: [{ id: 'x', sender: 'CBE', body: 'ok', receivedAt: '2026-10-01T00:00:00Z' }, { id: 'y', sender: 'CBE', body: 'bad date', receivedAt: 'never' }, 5] });
    const p = parseBackup(text);
    if (!p.ok) throw new Error(p.error);
    expect(p.contents.settings.fullName).toBe('Kebede');
    expect(p.contents.settings.buckets.length).toBeGreaterThan(0); // fell back to the defaults
    expect(p.contents.transferRules.byTx).toEqual({ b: 'OWN' });
    expect(p.contents.messages.map((m) => m.id)).toEqual(['x']);
  });

  it('warns when the text is too long to share', () => {
    expect(tooBigToShare('x'.repeat(400_001))).toBe(true);
    expect(tooBigToShare(createBackup({ settings, bucketRules, transferRules, paybackRules }))).toBe(false);
  });
});

describe('the Ethiopian calendar', () => {
  const show = (y: number, m: number, d: number) => { const e = toEthiopian(new Date(y, m - 1, d)); return `${e.year}-${e.month}-${e.day}`; };
  afterEach(() => setCalendar('GREGORIAN'));

  it('agrees with dates everyone knows', () => {
    expect(show(2026, 9, 11)).toBe('2019-1-1'); // new year
    expect(show(2026, 9, 10)).toBe('2018-13-5'); // the last day of Pagume
    expect(show(2026, 10, 17)).toBe('2019-2-7');
    expect(show(2024, 1, 1)).toBe('2016-4-22');
    expect(show(2000, 1, 1)).toBe('1992-4-22');
    expect(show(2023, 9, 11)).toBe('2015-13-6'); // a leap year has a sixth day
    expect(show(2023, 9, 12)).toBe('2016-1-1');
    expect(show(2027, 9, 11)).toBe('2019-13-6');
    expect(show(2027, 9, 12)).toBe('2020-1-1');
  });

  it('turns back into the same day, every day for three years', () => {
    for (let i = 0; i < 1100; i++) {
      const d = new Date(2026, 0, 1 + i);
      const e = toEthiopian(d);
      expect(fromEthiopian(e.year, e.month, e.day).getTime()).toBe(d.getTime());
    }
  });

  it('knows the short month and the leap year', () => {
    expect(isEthiopianLeap(2019)).toBe(true);
    expect(isEthiopianLeap(2018)).toBe(false);
    expect([daysInEthiopianMonth(2018, 13), daysInEthiopianMonth(2019, 13), daysInEthiopianMonth(2019, 5)]).toEqual([5, 6, 30]);
  });

  it('writes dates like toLocaleDateString does, in either set of month names', () => {
    const d = new Date(2026, 9, 17); // a Saturday
    expect(formatEthiopian(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })).toBe('Sat, 7 Tik 2019');
    expect(formatEthiopian(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })).toBe('Saturday, 7 Tikimt 2019');
    expect(formatEthiopian(d, { day: 'numeric', month: 'long' })).toBe('7 Tikimt');
    expect(formatEthiopian(d, { month: 'long', year: 'numeric' })).toBe('Tikimt 2019');
    expect(formatEthiopian(d, { day: 'numeric', month: 'numeric', year: 'numeric' })).toBe('7 2 2019');
    expect(formatEthiopian(d)).toBe('7/2/2019');
    expect(formatEthiopian(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, true)).toBe('ቅዳሜ, 7 ጥቅምት 2019');
    expect(formatEthiopian(new Date(2026, 8, 10), { day: 'numeric', month: 'long' }, true)).toBe('5 ጳጉሜ');
  });

  it('changes every date at once when the calendar is switched, and goes back', () => {
    const d = new Date(2026, 9, 17);
    const parts = { day: 'numeric', month: 'short', year: 'numeric' } as const;
    expect(getCalendar()).toBe('GREGORIAN');
    expect(fmtDate(d, parts)).toBe(d.toLocaleDateString([], parts));
    setCalendar('ETHIOPIAN');
    expect(fmtDate(d, parts)).toBe('7 Tik 2019');
    setCalendar('ETHIOPIAN_AM');
    expect(fmtDate(d, parts)).toBe('7 ጥቅምት 2019');
    setCalendar('GREGORIAN');
    expect(fmtDate(d, parts)).toBe(d.toLocaleDateString([], parts));
  });

  it('is a saved setting, Gregorian unless chosen', () => {
    expect(sanitizeSettings({}).calendar).toBe('GREGORIAN');
    expect(sanitizeSettings({ calendar: 'ETHIOPIAN_AM' }).calendar).toBe('ETHIOPIAN_AM');
    expect(sanitizeSettings({ calendar: 'MAYAN' }).calendar).toBe('GREGORIAN');
  });
});

describe('saved views of Activity', () => {
  const view = { id: 'v', name: '  Eating out, last month ', filter: 'BUCKET:FOOD', range: 'LAST_MONTH', query: '', min: 200_000 };

  it('keeps well-formed views, trimmed, and drops the rest', () => {
    const out = sanitizeSavedViews([view, { ...view, id: 'v' }, { ...view, id: 'x', filter: 'EVERYTHING' }, { ...view, id: 'y', range: 'FOREVER' }, { ...view, id: 'z', name: '  ' }, { ...view, id: 'c', range: 'CUSTOM', from: '2026-10-01', to: 'later' }, { ...view, id: 'm', min: 500, max: 100 }]);
    expect(out.map((v) => v.id)).toEqual(['v', 'c', 'm']);
    expect(out[0]).toMatchObject({ name: 'Eating out, last month', min: 200_000 });
    expect(out[1]).toMatchObject({ from: '2026-10-01', to: undefined });
    expect(out[2]!.max).toBeUndefined(); // a maximum below the minimum is dropped
    expect(sanitizeSavedViews('nope')).toEqual([]);
  });

  it('adds a view once, replaces one with the same id, and removes it', () => {
    const a = sanitizeSavedViews([view])[0]!;
    expect(addSavedView(addSavedView([], a), { ...a, name: 'Renamed' })).toEqual([{ ...a, name: 'Renamed' }]);
    expect(removeSavedView([a], 'v')).toEqual([]);
    expect(sanitizeSettings(JSON.parse(JSON.stringify({ savedViews: [a] }))).savedViews).toEqual([a]);
  });
});

describe('a receipt photo', () => {
  const t = tx({});

  it('is kept with the payment and put onto it, and removed with null', () => {
    const rules = annotate(EMPTY_RULES, t, { photo: 'r1-1700000000.jpg' });
    expect(applyAnnotations([t], rules)[0]!.photo).toBe('r1-1700000000.jpg');
    expect(annotationOf(annotate(rules, t, { photo: null }), t)).toBeUndefined();
    expect(annotationOf(annotate(rules, t, { note: 'lunch' }), t)).toEqual({ photo: 'r1-1700000000.jpg', note: 'lunch' });
  });

  it('only ever names a file this app could have saved: no folders, no tricks', () => {
    for (const bad of ['../secret.jpg', '/etc/passwd', 'a/b.jpg', 'a b.jpg', '', 'x'.repeat(130)]) expect(annotationOf(annotate(EMPTY_RULES, t, { photo: bad }), t)).toBeUndefined();
    expect(sanitizeAnnotations({ a: { photo: '../x.jpg' }, b: { photo: 'ok-1.png' } })).toEqual({ b: { photo: 'ok-1.png' } });
  });

  it('is saved under a safe name made from the payment', () => {
    expect(receiptFileName('sms-1/../2 x', 1700000000000, 'jpg')).toBe('sms-1-2-x-1700000000000.jpg'); // slashes, dots and spaces all gone
    expect(receiptFileName('a'.repeat(100), 1, 'png')).toHaveLength(60 + '-1.png'.length);
  });
});

describe('an equb payout is not income to sort', () => {
  it('is left out of income types, which were showing it as "not sorted yet"', () => {
    const salary = tx({ direction: 'CREDIT', amount: 3_000_000, isSalary: true, income: 'SALARY' });
    const payout = tx({ direction: 'CREDIT', amount: 6_000_000, equbPayout: true });
    expect(isIncome(payout)).toBe(false);
    expect(isIncome(salary)).toBe(true);
    expect(incomeByCategory([salary, payout])).toEqual([{ category: 'SALARY', total: 3_000_000, count: 1 }]);
  });
});
