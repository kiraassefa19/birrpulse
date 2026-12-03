import { SmsParser } from '@/application/parsing/sms-parser';
import { parseEtb } from '@/domain/money';
import { ProviderConfig, senderMatches } from '@/domain/providers';
import { Direction, ParsedTransaction, RawSms } from '@/domain/transaction';
import { digitsMatch, accountDigits } from '@/domain/accounts';
import { isNonPayment } from '@/application/notices';
import { extractFees, extractRecipient, findDate } from './shared';

const DEBIT = /\b(debited|debit|withdrawn|withdrawal|withdraw|paid|payment|purchase|purchased|sent|transferred|transfer of|transfer(?:red)? to|cash out|charged)\b/i;
const CREDIT = /\b(credited|credit|received|deposited|deposit|cash in|salary)\b/i;
// A number starts with a digit (or ".54"), so the comma in "Dear Customer, ETB 2,000" is never taken for an amount.
const NUM = String.raw`(\d[\d,]*(?:\.\d{1,2})?|\.\d{1,2})`;
// The currency after the number is only looked ahead at, never consumed: in "Ref No:2915541002 ETB200" the ETB belongs to
// the 200, and eating it for the reference number would lose the real amount.
const AMOUNT = new RegExp(String.raw`(?:ETB|Birr|Br\.?|ብር)\s*${NUM}|${NUM}(?=\s*(?:ETB|Birr|Br\b|ብር))`, 'gi');
/** What comes right before a number that is an identifier, not money: "Ref No:", "Txn ID", "Receipt #". */
const ID_LABEL = /\b(?:ref(?:erence)?|txn|trx|transaction|receipt|id|no|number|#)\.?\s*[:#.-]?\s*$/i;
/** Account and reference numbers are long runs of digits; no amount a person pays is written as nine or more plain digits. */
const LOOKS_LIKE_ID = /^\d{9,}$/;
/** A currency word followed straight away by a digit: it is the front of the next amount, not the end of the last number. */
const CURRENCY_THEN_NUMBER = /^\s*(?:ETB|Birr|Br|ብር)\.?\s*[\d.]/i;
/** Some banks print the amount with no currency: "Transfer of 9,225.00 to Ac ...". */
const BARE_AMOUNT = /\b(?:of|with)\s+(\d[\d,]*\.\d{2})\b/i;
const BALANCE = new RegExp(String.raw`\bbal(?:ance)?\b[^\d.]{0,30}?${NUM}`, 'i');
/** The agent who handled a cash transfer: "at agent: MEKETAYE GIRMA GEBREWOLDAgent Code: 123". */
const AGENT = /\bat agent\s*:\s*(.+?)(?=\s*Agent\s*Code|\s*Transaction|\.|$)/i;
const TO_AC = /\bto\s+Ac\s*:\s*([\d#Xx*]*\d[\d#Xx*]*)/i;
/** The user's own account in "... from 01335269171500/BANK, Reason- Transfer". */
const FROM_BANK_ACCOUNT = /\bfrom\s+(\d[\dXx*]{5,})\s*\/\s*BANK\b/i;
/** A bill paid through the bank: "you have made Addis Ababa Water Bill Payment of ETB 104.14". */
const BILL_PAYMENT = /\byou have made\s+(.+?)\s+payment\s+of\b/i;
/** "from Other Bank (Awash Bank)" names a bank, not a person. */
const OTHER_BANK = /\bfrom\s+Other\s+Bank\s*\(([^)]+)\)/i;
// The code must contain a digit, or "transaction reference: 444TVPC..." would give the word "reference" as the reference.
const REF = /(?:ref(?:erence)?|txn|trx|transaction|transfer|receipt)\s*(?:no|id|number)?[:.#\s]*(?=[A-Z0-9]*\d)([A-Z0-9]{6,})/i;
const ACCOUNT = /(?:a\/c|acct|account)\s*(?:no\.?|number)?[:.]?\s*['\"‘]?([\dXx*]{4,})/i;
/** "... from account 1**4455 (NAME) to your account 1**8899": the account after "your" is the user's, the first is the sender's. */
const YOUR_ACCOUNT = /\byour\s+(?:a\/c|acct|account)\s*(?:no\.?|number)?[:.]?\s*['\"‘]?([\dXx*]{4,})/i;

/**
 * Best-effort parser for banks without a dedicated parser. It needs a debit/credit word and a money
 * amount (ETB, Birr or Br) that isn't the balance. Wording varies a lot between banks, so check Activity
 * after adding one, and use "Share samples" in Settings if a bank is not read correctly.
 */
export class GenericSmsParser implements SmsParser {
  readonly id: string;

  constructor(private readonly provider: ProviderConfig) {
    this.id = provider.id;
  }

  canParse(sms: RawSms): boolean {
    return senderMatches(sms.sender, this.provider.senders);
  }

  parse(sms: RawSms): ParsedTransaction | null {
    const body = sms.body;
    if (isNonPayment(body)) return null;
    const direction = directionOf(body);
    if (!direction) return null;

    let amount: string | undefined;
    for (const m of body.matchAll(AMOUNT)) {
      const before = body.slice(Math.max(0, (m.index ?? 0) - 24), m.index ?? 0);
      if (/\bbal(?:ance)?\b/i.test(before)) continue;
      const candidate = m[1] ?? m[2];
      // "...Ref No:2915541002 ETB200": the long number is the reference, the amount is the 200 after it.
      if (m[2] && (LOOKS_LIKE_ID.test(candidate!) || ID_LABEL.test(before))) continue;
      // "566625 ETB36.00": a currency straight in front of a number belongs to that number, so the one before it is not the amount.
      if (m[2] && CURRENCY_THEN_NUMBER.test(body.slice((m.index ?? 0) + m[0].length))) continue;
      amount = candidate;
      break;
    }
    amount ??= BARE_AMOUNT.exec(body)?.[1];
    if (!amount) return null;

    const balance = BALANCE.exec(body);
    let recipient = extractRecipient(body, direction);
    const agent = AGENT.exec(body)?.[1]?.trim();
    const toAc = TO_AC.exec(body)?.[1];
    if (agent) recipient = { name: agent, account: toAc, bank: recipient.bank };
    const biller = BILL_PAYMENT.exec(body)?.[1]?.trim();
    if (biller && !recipient.name) recipient = { ...recipient, name: biller };
    const otherBank = OTHER_BANK.exec(body)?.[1]?.trim();
    if (otherBank) recipient = { name: undefined, account: recipient.account, bank: otherBank };
    const fee = direction === 'DEBIT' ? extractFees(body) : 0;
    // "debited with ETB 1,004.31 Including Service charge ..." already contains the charges, so the payment itself is less.
    const includesFees = fee > 0 && /\bincluding\s+(?:service|charge|vat|fee)/i.test(body);
    // "to bank account No: 0133..." names the recipient's account, never the user's own.
    const own = YOUR_ACCOUNT.exec(body)?.[1] ?? ACCOUNT.exec(body)?.[1] ?? FROM_BANK_ACCOUNT.exec(body)?.[1];
    const ownHint = own && recipient.account && digitsMatch(accountDigits(own), accountDigits(recipient.account)) ? undefined : own;
    return {
      provider: this.provider.id,
      direction,
      kind: 'TRANSFER',
      amount: includesFees && parseEtb(amount) > fee ? parseEtb(amount) - fee : parseEtb(amount),
      balanceAfter: balance ? parseEtb(balance[1]!) : undefined,
      counterparty: recipient.name,
      counterpartyAccount: recipient.account,
      counterpartyBank: recipient.bank,
      reference: REF.exec(body)?.[1],
      accountHint: ownHint,
      fee: fee > 0 ? fee : undefined,
      occurredAt: findDate(body, sms.receivedAt),
      sourceSmsId: sms.id,
    };
  }
}

function directionOf(body: string): Direction | null {
  const d = DEBIT.exec(body)?.index;
  const c = CREDIT.exec(body)?.index;
  if (d === undefined && c === undefined) return null;
  if (c === undefined) return 'DEBIT';
  if (d === undefined) return 'CREDIT';
  return d < c ? 'DEBIT' : 'CREDIT';
}
