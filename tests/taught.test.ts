import { checkSample, guessSample, locateName, modelFromSamples, previewSample, readWithTaught, sameTemplate, TaughtSample } from '@/application/learning/taught';
import { RawSms } from '@/domain/transaction';

// An invented bank, so nothing here depends on a real bank's wording.
const OUT = 'ZEMEN: ETB 2,500.00 sent to ABEL DAWIT on 02/10/2026 14:05. Charge ETB 5.00, VAT ETB 0.75. Your balance is ETB 10,200.50. Thank you';
const IN = 'ZEMEN: ETB 1,000.00 received from MARTHA HAILE on 03/10/2026 09:30. Your balance is ETB 11,200.50. Thank you';

const sms = (id: string, body: string, sender = 'ZEMEN'): RawSms => ({ id, sender, body, receivedAt: new Date(2026, 9, 3, 10) });
const sample = (o: Partial<TaughtSample> & { body: string }): TaughtSample => ({ id: 's1', provider: 'ZEMEN', direction: 'DEBIT', amountSlot: 0, feeSlots: [], taughtAt: 1, ...o });

describe('guessing what a message says', () => {
  it('finds the amount, charges, balance, direction and name of a payment', () => {
    expect(guessSample(OUT)).toEqual({ amountSlot: 0, balanceSlot: 3, feeSlots: [1, 2], direction: 'DEBIT', name: 'ABEL DAWIT' });
  });

  it('reads money coming in', () => {
    expect(guessSample(IN)).toEqual({ amountSlot: 0, balanceSlot: 1, feeSlots: [], direction: 'CREDIT', name: 'MARTHA HAILE' });
  });

  it('does not guess a direction it cannot see, and never invents a name', () => {
    const g = guessSample('Zemen: ETB 50.00 Your balance is ETB 70.00');
    expect(g.direction).toBeUndefined();
    expect(g.name).toBeUndefined();
    expect(g.balanceSlot).toBe(1);
  });
});

describe('checking what the person picked', () => {
  const ok = { body: OUT, direction: 'DEBIT' as const, amountSlot: 0, balanceSlot: 3, feeSlots: [1, 2], name: 'ABEL DAWIT' };
  it('accepts a sensible choice', () => {
    expect(checkSample(ok)).toBeNull();
    expect(checkSample({ ...ok, balanceSlot: undefined, feeSlots: [], name: undefined })).toBeNull();
  });
  it('says what is wrong in plain words', () => {
    expect(checkSample({ ...ok, amountSlot: 9 })).toMatch(/not in the message/);
    expect(checkSample({ ...ok, balanceSlot: 0 })).toMatch(/only be one thing/);
    expect(checkSample({ ...ok, name: 'NOBODY HERE' })).toMatch(/not in the message/);
    expect(checkSample({ ...ok, body: 'Hello there' })).toMatch(/No amount/);
  });
  it('finds a typed name whatever its capitals', () => {
    expect(locateName(OUT, 'abel dawit')).toEqual({ from: 6, to: 7 });
    expect(locateName(OUT, 'Somebody')).toBeNull();
  });
});

describe('teaching with one message', () => {
  const taught = sample({ body: OUT, balanceSlot: 3, feeSlots: [1, 2], name: 'ABEL DAWIT' });

  it('reads the same message back the way it was explained', () => {
    expect(previewSample(taught)).toMatchObject({ direction: 'DEBIT', amount: 250_000, fee: 575, balanceAfter: 1_020_050, counterparty: 'ABEL DAWIT' });
  });

  it('reads other messages with the same layout, whoever they are to', () => {
    const next = 'ZEMEN: ETB 300.00 sent to SELAM TESFAYE on 05/10/2026 08:00. Charge ETB 3.00, VAT ETB 0.45. Your balance is ETB 9,900.50. Thank you';
    const { parsed, providers } = readWithTaught([sms('n1', next)], [taught], () => 'ZEMEN');
    expect(parsed.get('n1')).toMatchObject({ direction: 'DEBIT', amount: 30_000, fee: 345, balanceAfter: 990_050, counterparty: 'SELAM TESFAYE', source: 'taught', provider: 'ZEMEN' });
    expect(providers).toEqual(['ZEMEN']);
  });

  it('leaves alone a message with another layout, and other banks, and when nothing was taught', () => {
    const other = sms('o1', IN);
    expect(readWithTaught([other], [taught], () => 'ZEMEN').parsed.size).toBe(0);
    expect(readWithTaught([sms('o2', OUT, 'AWASH')], [taught], () => 'AWASH').parsed.size).toBe(0);
    expect(readWithTaught([sms('o3', OUT)], [], () => 'ZEMEN').parsed.size).toBe(0);
    expect(readWithTaught([sms('o4', OUT, '999')], [taught], () => undefined).parsed.size).toBe(0);
  });

  it('adds up: a second layout is taught alongside the first', () => {
    const second = sample({ id: 's2', body: IN, direction: 'CREDIT', balanceSlot: 1, name: 'MARTHA HAILE' });
    const model = modelFromSamples('ZEMEN', [taught, second])!;
    expect(model.clusters).toHaveLength(2);
    const next = 'ZEMEN: ETB 75.00 received from YONAS BEKELE on 06/10/2026 11:11. Your balance is ETB 9,975.50. Thank you';
    const { parsed } = readWithTaught([sms('i1', next)], [taught, second], () => 'ZEMEN');
    expect(parsed.get('i1')).toMatchObject({ direction: 'CREDIT', amount: 7_500, balanceAfter: 997_550, counterparty: 'YONAS BEKELE' });
  });

  it('handles a message with no balance and no name', () => {
    const plain = sample({ id: 'p', body: 'ZEMEN: Airtime top-up of ETB 20.00 done', amountSlot: 0 });
    const read = previewSample(plain)!;
    expect(read).toMatchObject({ direction: 'DEBIT', amount: 2_000 });
    expect(read.balanceAfter).toBeUndefined();
    expect(read.counterparty).toBeUndefined();
  });

  it('recognises a template it has already been taught', () => {
    const again = sample({ id: 's9', body: 'ZEMEN: ETB 10.00 sent to SOMEONE ELSE on 09/10/2026 10:00. Charge ETB 1.00, VAT ETB 0.15. Your balance is ETB 5.00. Thank you', balanceSlot: 3, feeSlots: [1, 2], name: 'SOMEONE ELSE' });
    expect(sameTemplate(taught, again)).toBe(true);
    expect(sameTemplate(taught, sample({ id: 'x', body: IN, direction: 'CREDIT' }))).toBe(false);
    expect(sameTemplate(taught, { ...again, provider: 'OTHER' })).toBe(false);
  });
});

describe('teaching changes what the app reads', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { buildWithDiagnostics } = require('@/application/build-transactions');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { cloneDefaults, sanitizeSettings } = require('@/application/settings');
  const withBank = () => {
    const s = cloneDefaults();
    s.providers = [...s.providers, { id: 'ZEMEN', label: 'Zemen Bank', senders: ['ZEMEN'], enabled: true, builtin: false }];
    return s;
  };
  // Afan Oromo-style wording with no currency or money words, which no built-in reader understands.
  const OROMO = 'ZEMEN: Qarshii 2,500.00 ABEL DAWIT dhaaf ergame. Hafe 10,200.50. Galatoomaa';
  const m1 = sms('m1', OROMO);
  const m2 = sms('m2', 'ZEMEN: Qarshii 300.00 SELAM TESFAYE dhaaf ergame. Hafe 9,900.50. Galatoomaa');
  const taught = [sample({ body: OROMO, direction: 'DEBIT', amountSlot: 0, balanceSlot: 1, name: 'ABEL DAWIT' })];

  it('does not read an unknown layout until it is taught, then reads every message that fits', () => {
    const before = buildWithDiagnostics([m1, m2], undefined, undefined, withBank());
    expect(before.transactions).toHaveLength(0);
    expect(before.diagnostics.unreadPayments.sort()).toEqual(['m1', 'm2']);

    const after = buildWithDiagnostics([m1, m2], undefined, undefined, { ...withBank(), taught });
    expect(after.transactions).toHaveLength(2);
    expect(after.transactions.map((t: { counterparty: string }) => t.counterparty).sort()).toEqual(['ABEL DAWIT', 'SELAM TESFAYE']);
    expect(after.transactions.every((t: { source: string; provider: string }) => t.source === 'taught' && t.provider === 'ZEMEN')).toBe(true);
    expect(after.diagnostics.taughtRead).toBe(2);
    expect(after.diagnostics.unreadPayments).toEqual([]);
    expect(after.diagnostics.banks.find((b: { providerId: string }) => b.providerId === 'ZEMEN')).toMatchObject({ rate: 1 });
  });

  it('checks the balances of what it read, like any other message', () => {
    const after = buildWithDiagnostics([m1, m2], undefined, undefined, { ...withBank(), taught });
    expect(after.diagnostics.balance.checked).toBeGreaterThan(0);
    expect(after.diagnostics.balance.corrected).toBe(0);
  });

  it('is kept in the settings, and damaged entries are dropped', () => {
    expect(sanitizeSettings({ taught }).taught).toEqual(taught);
    expect(sanitizeSettings({ taught: [{ id: 1 }, null, { ...taught[0], direction: 'SIDEWAYS' }, { ...taught[0], feeSlots: 'x' }, { ...taught[0], body: 'x'.repeat(3000) }] }).taught).toEqual([]);
    expect(sanitizeSettings({}).taught).toEqual([]);
  });
});
