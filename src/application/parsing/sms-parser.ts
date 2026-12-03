import { ParsedTransaction, RawSms } from '@/domain/transaction';

/** Port implemented by each provider-specific parser. */
export interface SmsParser {
  readonly id: string;
  canParse(sms: RawSms): boolean;
  /** Returns null for non-transactional messages (OTPs, promos). */
  parse(sms: RawSms): ParsedTransaction | null;
}

/**
 * The most one payment can plausibly be: 1,000,000,000 ETB, in santim. Anything above it is a misread (a reference
 * number taken for an amount), so it is left unread, where the user can teach the app that message, instead of
 * becoming a payment of billions that wrecks every total.
 */
export const MAX_PLAUSIBLE_AMOUNT = 100_000_000_000;

export class ParserRegistry {
  constructor(private readonly parsers: readonly SmsParser[]) {}

  parse(sms: RawSms): ParsedTransaction | null {
    const parser = this.parsers.find((p) => p.canParse(sms));
    if (!parser) return null;
    try {
      const parsed = parser.parse(sms);
      return parsed && Number.isSafeInteger(parsed.amount) && parsed.amount <= MAX_PLAUSIBLE_AMOUNT ? parsed : null;
    } catch {
      // A malformed message must never crash the ingestion pipeline.
      return null;
    }
  }
}
