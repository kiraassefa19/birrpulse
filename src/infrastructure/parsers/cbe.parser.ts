import { ParsedTransaction, RawSms } from '@/domain/transaction';
import { DEFAULT_PROVIDERS, ProviderConfig } from '@/domain/providers';
import { BankAccountSmsParser } from './bank-account.parser';
import { GenericSmsParser } from './generic.parser';

const CBE_DEFAULT = DEFAULT_PROVIDERS.find((p) => p.id === 'CBE')!;

/**
 * Commercial Bank of Ethiopia. Recognised by its sender name or its sign-off line. Besides the
 * "your Account ****1234 has been Credited ..." layout, CBE also sends "You have received ETB ... from account
 * 1**4455 (NAME) to your account 1**8899": the flexible parser reads those.
 */
export class CbeSmsParser extends BankAccountSmsParser {
  private readonly fallback: GenericSmsParser;

  constructor(provider: ProviderConfig = CBE_DEFAULT) {
    super({
      id: 'cbe',
      provider: 'CBE',
      accepts: (sms) => /^cbe/i.test(sms.sender.trim()) || /Banking with CBE/i.test(sms.body),
    });
    this.fallback = new GenericSmsParser({ ...provider, id: 'CBE' });
  }

  override parse(sms: RawSms): ParsedTransaction | null {
    return super.parse(sms) ?? this.fallback.parse(sms);
  }
}
