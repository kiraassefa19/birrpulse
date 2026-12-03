import { ParserRegistry, SmsParser } from '@/application/parsing/sms-parser';
import { ProviderConfig } from '@/domain/providers';
import { CbeSmsParser } from './cbe.parser';
import { CboSmsParser } from './cbo.parser';
import { GenericSmsParser } from './generic.parser';
import { TelebirrSmsParser } from './telebirr.parser';

/** Builds the parser chain from the user's enabled banks. Built-ins use exact parsers, custom banks the generic one. */
export function buildRegistry(providers: readonly ProviderConfig[]): ParserRegistry {
  const parsers: SmsParser[] = providers
    .filter((p) => p.enabled)
    .map((p) => {
      if (p.builtin && p.id === 'CBE') return new CbeSmsParser(p);
      if (p.builtin && p.id === 'TELEBIRR') return new TelebirrSmsParser();
      if (p.builtin && p.id === 'CBO') return new CboSmsParser(p);
      return new GenericSmsParser(p);
    });
  return new ParserRegistry(parsers);
}
