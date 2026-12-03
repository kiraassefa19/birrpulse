import { ParsedTransaction, RawSms } from '@/domain/transaction';
import { ProviderConfig, senderMatches } from '@/domain/providers';
import { BankAccountSmsParser } from './bank-account.parser';
import { GenericSmsParser } from './generic.parser';

/** Account tag for the CoopPay EBirr wallet, whose messages show no account number. */
export const EBIRR_WALLET = 'EBirr wallet';
const EBIRR = /e-?birr|coopay/i;

/**
 * Cooperative Bank of Oromia. It sends the same "Dear Customer your Account ****1234 has been Credited ..."
 * layout as the account-style parser reads. If a message uses other wording, the flexible parser tries it
 * so a new template still produces a transaction instead of being dropped.
 */
export class CboSmsParser extends BankAccountSmsParser {
  private readonly fallback: GenericSmsParser;

  constructor(provider: ProviderConfig) {
    super({ id: 'cbo', provider: provider.id, accepts: (sms) => senderMatches(sms.sender, provider.senders) });
    this.fallback = new GenericSmsParser(provider);
  }

  override parse(sms: RawSms): ParsedTransaction | null {
    const bank = super.parse(sms);
    if (bank) return bank;
    const wallet = this.fallback.parse(sms);
    // CoopPay EBirr messages come from the Coop wallet, a separate account from the bank account: tag them so the
    // two are never confused and transfers between them are recognised.
    return wallet && EBIRR.test(`${sms.sender} ${sms.body}`) ? { ...wallet, accountHint: EBIRR_WALLET } : wallet;
  }
}
