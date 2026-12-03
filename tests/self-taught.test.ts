import { learnSender, MIN_MESSAGES } from '@/application/learning/learn';
import { parseWithModel } from '@/application/learning/parse-learned';
import { moneySlots } from '@/application/learning/slots';
import { fixedWords, matchShape, rareRuns, shapeOf, tokenize } from '@/application/learning/skeleton';
import { inventedBank } from './helpers/invented-bank';

describe('finding the money in a message without words', () => {
  const values = (body: string) => moneySlots(body).map((s) => s.value);

  it('reads amounts with decimals, separators or a currency, in any layout', () => {
    expect(values('Credited with ETB  742.00  Ref FT2627AB1CD2 ON 29 SEP 2026 15:51 Balance ETB 55490.54.')).toEqual([74200, 5549054]);
    expect(values('transferred ETB8,000 Charges: ETB19.20 with VAT: ETB3.84 balance ETB7,944.7')).toEqual([800000, 1920, 384, 794470]);
    expect(values('qarshii 1,250.00 galmeeffameera. Haftee 9,000.50')).toEqual([125000, 900050]);
  });

  it('ignores dates, times, percentages, accounts, references and phone numbers', () => {
    expect(values('on 01/10/26 14:28:06 VAT(15%) acct ****2266 ref 2790365944 phone 0911223344 ID FT2627C1D2E3 to 961175 call 8980')).toEqual([]);
  });

  it('keeps a plain number that sits next to a currency', () => {
    expect(values('You have transferred to other bank ETB  225  To 961175')).toEqual([22500]);
  });
});

describe('telling fixed wording from names', () => {
  const { messages } = inventedBank(30);
  const fixed = fixedWords(messages.map((m) => m.body));

  it('treats words that repeat as the format and words that vary as names', () => {
    expect(fixed.has('haftee')).toBe(true);
    expect(fixed.has('galmeeffameera')).toBe(true);
    expect(fixed.has('kebede')).toBe(false);
  });

  it('fits every message of a template to one pattern with a name slot, even for a very common payee', () => {
    const credit = messages.filter((m) => m.body.includes('galmeeffameera'));
    const shapes = credit.map((m) => shapeOf(m.body, fixed));
    // One payee is so common (a quarter of all messages) that his name looks like fixed wording, so shapes differ...
    expect(new Set(shapes.map((s) => s.key)).size).toBeGreaterThan(1);
    // ...but they are one template: every message fits the pattern that has a name slot.
    const pattern = shapes.find((s) => s.key.split(' ').includes('w'))!.key.split(' ');
    for (const shape of shapes) expect(matchShape(pattern, shape.raw)).not.toBeNull();
    const [run] = rareRuns(shapes.find((s) => s.key.split(' ').includes('w'))!);
    expect(run).toBeDefined();
  });

  it('tokenizes Amharic and Latin text alike', () => {
    expect(tokenize('ሂሳብዎ ተቀንሷል ETB 50.00').filter((t) => t.kind === 'word').map((t) => t.text)).toEqual(['ሂሳብዎ', 'ተቀንሷል', 'ETB']);
  });
});

describe('teaching itself an invented bank from balances alone', () => {
  const { messages, truth } = inventedBank(40);
  const model = learnSender('DUKA-BANK', messages)!;

  it('needs a minimum number of messages to learn from', () => {
    expect(learnSender('X', messages.slice(0, MIN_MESSAGES - 1))).toBeUndefined();
    expect(learnSender('X', [])).toBeUndefined();
  });

  it('works out the amount, the balance and the direction of each template', () => {
    expect(model).toBeDefined();
    const credit = model.clusters.find((c) => c.direction === 'CREDIT')!;
    const debit = model.clusters.find((c) => c.direction === 'DEBIT')!;
    expect([credit.amountSlot, credit.balanceSlot]).toEqual([0, 1]);
    expect([debit.amountSlot, debit.balanceSlot]).toEqual([0, 1]);
    expect(credit.support).toBeGreaterThanOrEqual(3);
  });

  it('reads every message correctly: money in or out, amount, balance and who it was with', () => {
    let right = 0;
    for (const t of truth) {
      const sms = messages.find((m) => m.id === t.id)!;
      const parsed = parseWithModel(model, 'DUKA', sms);
      if (parsed && parsed.direction === t.direction && parsed.amount === t.amount && parsed.balanceAfter === t.balance && parsed.counterparty === t.name) right++;
    }
    expect(right).toBeGreaterThanOrEqual(Math.floor(truth.length * 0.95));
  });

  it('does not read messages it knows nothing about', () => {
    const otp = { id: 'o', sender: 'DUKA-BANK', body: 'Koodiin keessan 482913. Nama hin agarsiisiin.', receivedAt: new Date() };
    expect(parseWithModel(model, 'DUKA', otp)).toBeNull();
  });
});

describe('charges printed as separate numbers', () => {
  const { messages, truth } = inventedBank(48, { fees: true, seed: 11 });
  const model = learnSender('DUKA-BANK', messages)!;

  it('finds the amount, adds the charges, and keeps the total out of the amount', () => {
    const debit = model.clusters.find((c) => c.direction === 'DEBIT' && c.feeSlots.length > 0);
    expect(debit).toBeDefined();
    const t = truth.find((x) => x.direction === 'DEBIT')!;
    const parsed = parseWithModel(model, 'DUKA', messages.find((m) => m.id === t.id)!)!;
    expect(parsed.amount).toBe(t.amount);
    expect(parsed.fee).toBe(t.fee);
    expect(parsed.balanceAfter).toBe(t.balance);
  });
});
