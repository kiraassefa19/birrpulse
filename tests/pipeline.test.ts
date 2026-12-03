import { CLASSIC_BUCKETS } from '@/domain/budget';
import { ParserRegistry } from '@/application/parsing/sms-parser';
import { detectInternalTransfers } from '@/application/transfers/internal-transfer-detector';
import { summarizePeriod } from '@/application/analytics/analytics-service';
import { CbeSmsParser } from '@/infrastructure/parsers/cbe.parser';
import { TelebirrSmsParser } from '@/infrastructure/parsers/telebirr.parser';
import { formatEtb, parseEtb } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { CBE_CREDIT, CBE_DEBIT, OTP, TELEBIRR_PAID, TELEBIRR_RECEIVED, sms } from './fixtures';

const registry = new ParserRegistry([new CbeSmsParser(), new TelebirrSmsParser()]);

const toTx = (raw: Parameters<typeof registry.parse>[0], bucket?: Transaction['bucket']): Transaction => ({
  ...registry.parse(raw)!,
  id: `sms-${raw.id}`,
  isInternal: false,
  bucket,
});

describe('money', () => {
  it('round-trips ETB amounts in santim', () => {
    expect(parseEtb('1,234.5')).toBe(123450);
    expect(formatEtb(123450)).toBe('1,234.50 ETB');
  });
  it('rejects garbage', () => expect(() => parseEtb('abc')).toThrow());
});

describe('parsers', () => {
  it('parses CBE debit with fallback timestamp', () => {
    const t = registry.parse(CBE_DEBIT)!;
    expect(t).toMatchObject({ provider: 'CBE', direction: 'DEBIT', amount: 100000, balanceAfter: 923450 });
    expect(t.occurredAt).toEqual(CBE_DEBIT.receivedAt);
  });

  it('parses CBE credit with counterparty, ref and date', () => {
    const t = registry.parse(CBE_CREDIT)!;
    expect(t).toMatchObject({ direction: 'CREDIT', amount: 1500000, counterparty: 'ACME PLC', reference: 'FT26274ABCD' });
    expect(t.occurredAt).toEqual(new Date(2026, 9, 1, 9, 15, 0));
  });

  it('parses Telebirr received and paid', () => {
    expect(registry.parse(TELEBIRR_RECEIVED)).toMatchObject({ provider: 'TELEBIRR', direction: 'CREDIT', amount: 100000, reference: 'CJ12ABC345' });
    expect(registry.parse(TELEBIRR_PAID)).toMatchObject({ direction: 'DEBIT', kind: 'PAYMENT', counterparty: 'Sheger Cafe', amount: 25000 });
  });

  it('ignores OTPs and unknown senders', () => {
    expect(registry.parse(OTP)).toBeNull();
    expect(registry.parse(sms('9', 'Promo', 'Win big'))).toBeNull();
  });
});

describe('internal transfer detection', () => {
  it('pairs CBE debit with Telebirr credit of same amount', () => {
    const out = detectInternalTransfers([toTx(CBE_DEBIT), toTx(TELEBIRR_RECEIVED), toTx(TELEBIRR_PAID)]);
    const [a, b, c] = out;
    expect(a!.isInternal && b!.isInternal).toBe(true);
    expect(a!.pairedWith).toBe(b!.id);
    expect(c!.isInternal).toBe(false);
  });

  it('does not pair when outside the window', () => {
    const late = { ...toTx(TELEBIRR_RECEIVED), occurredAt: new Date(2026, 9, 1, 15, 0, 0) };
    expect(detectInternalTransfers([toTx(CBE_DEBIT), late]).some((t) => t.isInternal)).toBe(false);
  });
});

describe('analytics', () => {
  it('excludes internal transfers and allocates buckets', () => {
    const txs = detectInternalTransfers([
      toTx(CBE_CREDIT),
      toTx(CBE_DEBIT),
      toTx(TELEBIRR_RECEIVED),
      toTx(TELEBIRR_PAID, 'WANTS'),
    ]);
    const s = summarizePeriod(txs, new Date(2026, 9, 1), new Date(2026, 10, 1), CLASSIC_BUCKETS);
    expect(s.income).toBe(1500000);
    expect(s.expenses).toBe(25000);
    expect(s.internalVolume).toBe(100000);
    expect(s.buckets.find((b) => b.id === 'NEEDS')!.allocated).toBe(750000);
    expect(s.buckets.find((b) => b.id === 'WANTS')!.spent).toBe(25000);
  });
});
