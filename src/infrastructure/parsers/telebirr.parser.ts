import { SmsParser } from '@/application/parsing/sms-parser';
import { parseEtb } from '@/domain/money';
import { Direction, ParsedTransaction, RawSms, TransactionKind } from '@/domain/transaction';
import { findDate, parseEthDate } from './shared';

const ACTIONS: ReadonlyArray<{
  pattern: RegExp;
  direction: Direction;
  kind: TransactionKind;
}> = [
  { pattern: /You have transferred ETB\s?([\d,]+(?:\.\d{1,2})?)\s+to\s+(.+?)(?:\s*\(|\s+on\s)/i, direction: 'DEBIT', kind: 'TRANSFER' },
  { pattern: /You have paid ETB\s?([\d,]+(?:\.\d{1,2})?)\s+to\s+(.+?)(?:\s*\(|\s+on\s)/i, direction: 'DEBIT', kind: 'PAYMENT' },
  { pattern: /You have (?:bought|recharged) ETB\s?([\d,]+(?:\.\d{1,2})?)\s+(?:of airtime)?\s*(?:for|to)?\s*(.*?)(?:\s*\(|\s+on\s)/i, direction: 'DEBIT', kind: 'AIRTIME' },
  { pattern: /You have received ETB\s?([\d,]+(?:\.\d{1,2})?)\s+from\s+(.+?)(?:\s*\(|\s+on\s)/i, direction: 'CREDIT', kind: 'TRANSFER' },
];

const AMT = String.raw`ETB\s?(\d[\d,]*(?:\.\d{1,2})?)`;

/**
 * Wording seen in real telebirr messages that does not fit the simple "to/from" shapes above:
 *  - "You have received ETB 1,000.00 by transaction number X on 2026-09-30 22:19:58 from Awash International Bank S C to your telebirr Account ..."
 *  - "You have paid ETB 999.98 for Service Fee from ###### - SPA SERVICE ENTERPRISE SPA on 30/09/2026 20:37:00."
 *  - "You have successfully paid a credit amount of ETB 4.44 on ..." (repaying an Endekise loan)
 * Airtime gifts and Endekise "you have used credit" notices move no wallet money, so they are not transactions.
 */
const RECEIVED_BY_NUMBER = new RegExp(String.raw`You have received ${AMT}\s+by transaction number\s+([A-Z0-9]+)\s+on\s+[\d\-/: ]+?\s+from\s+(.+?)\s+to your telebirr`, 'i');
const PAID_FOR = new RegExp(String.raw`You have paid ${AMT}\s+for\s+(?:.+?\s+from\s+)?[#\d*]*\s*-\s*(.+?)\s+on\s+\d`, 'i');
const LOAN_REPAYMENT = new RegExp(String.raw`successfully paid a credit amount of ${AMT}`, 'i');
const AIRTIME_GIFT = /You have received ETB\s?[\d,.]+\s+airtime/i;

const BALANCE = /balance\s+is\s+ETB\s?([\d,]+(?:\.\d{1,2})?)/i;
const TXN_ID = /transaction\s+(?:number|id)\s+is\s+([A-Z0-9]+)/i;
const DATE = /on\s+(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{2}:\d{2}:\d{2}))?/i;

/** Telebirr (Ethio telecom) SMS parser. Official sender is the short code 127. */
export class TelebirrSmsParser implements SmsParser {
  readonly id = 'telebirr';

  canParse(sms: RawSms): boolean {
    return /^(127|telebirr)$/i.test(sms.sender.trim());
  }

  parse(sms: RawSms): ParsedTransaction | null {
    if (AIRTIME_GIFT.test(sms.body)) return null;
    const special = this.parseSpecial(sms);
    if (special) return special;
    for (const action of ACTIONS) {
      const m = action.pattern.exec(sms.body);
      if (!m) continue;
      const date = DATE.exec(sms.body);
      const balance = BALANCE.exec(sms.body);
      return {
        provider: 'TELEBIRR',
        direction: action.direction,
        kind: action.kind,
        amount: parseEtb(m[1]!),
        balanceAfter: balance ? parseEtb(balance[1]!) : undefined,
        counterparty: m[2]?.trim() || undefined,
        reference: TXN_ID.exec(sms.body)?.[1],
        occurredAt: parseEthDate(date?.[1], date?.[2], sms.receivedAt),
        sourceSmsId: sms.id,
      };
    }
    return null;
  }

  private parseSpecial(sms: RawSms): ParsedTransaction | null {
    const body = sms.body;
    const base = { provider: 'TELEBIRR', occurredAt: findDate(body, sms.receivedAt), sourceSmsId: sms.id, balanceAfter: BALANCE.exec(body) ? parseEtb(BALANCE.exec(body)![1]!) : undefined } as const;

    const received = RECEIVED_BY_NUMBER.exec(body);
    if (received) {
      const from = received[3]!.trim();
      // Money from a bank is the bank named, not a person.
      const bank = /\bbank\b/i.test(from);
      return { ...base, direction: 'CREDIT', kind: 'TRANSFER', amount: parseEtb(received[1]!), reference: received[2], counterparty: bank ? undefined : from, counterpartyBank: bank ? from : undefined };
    }

    const paid = PAID_FOR.exec(body);
    if (paid) return { ...base, direction: 'DEBIT', kind: 'PAYMENT', amount: parseEtb(paid[1]!), counterparty: paid[2]!.trim(), reference: TXN_ID.exec(body)?.[1] };

    const repayment = LOAN_REPAYMENT.exec(body);
    if (repayment) return { ...base, direction: 'DEBIT', kind: 'PAYMENT', amount: parseEtb(repayment[1]!), counterparty: 'Endekise loan repayment', loanRepayment: true };

    return null;
  }
}
