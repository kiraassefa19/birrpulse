import { SmsParser } from '@/application/parsing/sms-parser';
import { parseEtb } from '@/domain/money';
import { ParsedTransaction, RawSms } from '@/domain/transaction';
import { extractRecipient, findDate } from './shared';

// Amounts: the bank sometimes writes "ETB  742.00" (two spaces) and sometimes "ETB18000.00" (none).
const NUMBER = String.raw`([\d,]+(?:\.\d{1,2})?)`;
const MOVEMENT = new RegExp(String.raw`(debited|credited)\s+with\s+ETB\s*${NUMBER}`, 'i');
const BALANCE = new RegExp(String.raw`balance\s+is\s+ETB\s*${NUMBER}`, 'i');
const SERVICE_CHARGE = new RegExp(String.raw`Service\s+Charge\s+of\s+(?:ETB\s*)?${NUMBER}`, 'i');
const VAT = new RegExp(String.raw`VAT\s*(?:\([^)]*\))?\s*of\s+(?:ETB\s*)?${NUMBER}`, 'i');
const ACCOUNT = /Account\s+([\dXx*]+)/i;
// "Ref: FT2627AB1CD2" and the older "Ref No FT26274ABCD".
const REF = /\bRef(?:erence)?\.?\s*(?:No\.?)?\s*[:.]?\s*([A-Z0-9]{6,})/i;
// No "Ref:" at all, only the receipt link: "https://apps.cbe.com.et:100/?id=FT2426ABCDEF11112222" is the
// reference FT2426ABCDEF followed by the account's last digits.
const LINK_REF = /[?&]id=(FT[A-Z0-9]{10})/i;
const FROM = /from\s+(.+?)(?:,|\s+on\s)/i;
const TO = new RegExp(String.raw`Debited with ETB\s*[\d,]+(?:\.\d{1,2})?\s+(?:to|for)\s+(.+?)(?:\.\s|\.$|,|\s+on\s)`, 'i');

export interface BankAccountParserOptions {
  id: string;
  /** Provider id stamped on every parsed transaction, e.g. 'CBE'. */
  provider: string;
  accepts: (sms: RawSms) => boolean;
}

/**
 * Parser for the "Dear Customer your Account ****1234 has been Credited/Debited with ETB ..." layout
 * used by CBE and Cooperative Bank of Oromia. Wording lives here once so both banks share fixes.
 */
export class BankAccountSmsParser implements SmsParser {
  readonly id: string;

  constructor(private readonly options: BankAccountParserOptions) {
    this.id = options.id;
  }

  canParse(sms: RawSms): boolean {
    return this.options.accepts(sms);
  }

  parse(sms: RawSms): ParsedTransaction | null {
    const body = sms.body;
    const move = MOVEMENT.exec(body);
    if (!move) return null;

    const direction = move[1]!.toLowerCase() === 'debited' ? 'DEBIT' : 'CREDIT';
    const balance = BALANCE.exec(body);
    const charge = SERVICE_CHARGE.exec(body);
    const vat = VAT.exec(body);
    const fee = (charge ? parseEtb(charge[1]!) : 0) + (vat ? parseEtb(vat[1]!) : 0);
    const recipient = extractRecipient(body, direction);

    return {
      provider: this.options.provider,
      direction,
      kind: 'TRANSFER',
      amount: parseEtb(move[2]!),
      fee: direction === 'DEBIT' && fee > 0 ? fee : undefined,
      balanceAfter: balance ? parseEtb(balance[1]!) : undefined,
      counterparty: (direction === 'CREDIT' ? FROM : TO).exec(body)?.[1]?.trim() ?? recipient.name,
      counterpartyAccount: recipient.account,
      counterpartyBank: recipient.bank,
      reference: REF.exec(body)?.[1] ?? LINK_REF.exec(body)?.[1]?.toUpperCase(),
      accountHint: ACCOUNT.exec(body)?.[1],
      occurredAt: findDate(body, sms.receivedAt),
      sourceSmsId: sms.id,
    };
  }
}
