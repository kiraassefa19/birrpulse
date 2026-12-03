import { summarizeHealth } from '@/application/bank-health';
import { nameExamples, suggestFullName } from '@/application/name-suggestion';
import { RawSms } from '@/domain/transaction';

const m = (id: string, body: string): RawSms => ({ id, sender: '127', body, receivedAt: new Date(2026, 9, 1) });

describe('suggesting the account holder\'s name', () => {
  const received = (n: number) => m(`r${n}`, `Dear Dawit, You have received ETB 1,000.00 by transaction number DIU${n} on 2026-09-30 22:19:58 from Awash International Bank S C to your telebirr Account ############ - Dawit Alemu Tesfaye. Your current balance is ETB 1,172.58. Thank you`);

  it('finds the name banks print when several messages agree', () => {
    expect(suggestFullName([received(1), received(2), m('x', 'You have paid ETB 5 to Cafe')])).toBe('Dawit Alemu Tesfaye');
  });

  it('also reads the greeting of messages that use the full name', () => {
    const dashen = (n: number) => m(`d${n}`, 'Dear Dawit Alemu Tesfaye Your card-less cash withdrawal of ETB 1000 is ready.');
    expect(suggestFullName([dashen(1), dashen(2)])).toBe('Dawit Alemu Tesfaye');
  });

  it('offers nothing from a single message, or for generic greetings', () => {
    expect(suggestFullName([received(1)])).toBeUndefined();
    expect(suggestFullName([m('a', 'Dear Customer, you have received ETB 5'), m('b', 'Dear Customer, you have received ETB 6')])).toBeUndefined();
    expect(suggestFullName([])).toBeUndefined();
  });

  it('counts different spellings together and offers the longest', () => {
    const short = m('s', 'Dear Dawit Alemu Your balance changed');
    expect(suggestFullName([short, received(1)])).toBe('Dawit Alemu Tesfaye');
  });

  it('shows forms of the name that count as you', () => {
    expect(nameExamples('Selam Tesfaye Kebede')).toEqual(['SELAM TESFAYE KEBEDE', 'SELAM TESFAYE', 'TESFAYE KEBEDE SELAM']);
    expect(nameExamples('Selam Tesfaye')).toEqual(['SELAM TESFAYE', 'TESFAYE SELAM']);
    expect(nameExamples('Selam')).toEqual([]);
  });
});

describe('overall reading accuracy', () => {
  const bank = (providerId: string, understood: number, moneyMessages: number, notices = 0) => ({ providerId, label: providerId, understood, moneyMessages, notices, rate: moneyMessages ? understood / moneyMessages : 1, learned: 0 });
  it('combines the banks and lists the ones below 80%, worst first', () => {
    const s = summarizeHealth([bank('A', 90, 100), bank('B', 5, 10, 2), bank('C', 70, 100)]);
    expect(s).toMatchObject({ moneyMessages: 210, understood: 165, notices: 2 });
    expect(s.rate).toBeCloseTo(165 / 210);
    expect(s.attention.map((b) => b.providerId)).toEqual(['B', 'C']);
  });
  it('is perfect when there is nothing to read', () => {
    expect(summarizeHealth([])).toMatchObject({ rate: 1, attention: [] });
  });
});
