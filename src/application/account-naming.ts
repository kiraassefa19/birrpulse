import { AccountConfig, newAccountId } from '@/domain/accounts';
import { AccountSummary } from './accounts';

/**
 * Turns accounts found in the messages into named accounts in one go, using the name the app already shows for each.
 * The Coop EBirr wallet gets the aliases other banks use when sending money into it. Existing ids are never reused.
 */
export function nameDetectedAccounts(found: readonly AccountSummary[], existing: readonly AccountConfig[], describe: (a: AccountSummary) => string): AccountConfig[] {
  const made: AccountConfig[] = [];
  for (const a of found) {
    const coopWallet = a.provider === 'CBO' && a.digits === '' && a.kind === 'wallet';
    const name = coopWallet ? 'Coop EBirr wallet' : describe(a);
    made.push({
      id: newAccountId(name, [...existing, ...made]),
      name,
      provider: a.provider,
      digits: a.digits,
      type: 'SPENDING',
      aliases: coopWallet ? ['COOPay Deposit', 'COOPay'] : [],
    });
  }
  return made;
}
