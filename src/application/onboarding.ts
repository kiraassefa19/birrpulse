import { RawSms, Transaction } from '@/domain/transaction';
import { buildTransactions } from './build-transactions';

/** A made-up telebirr payment message, used to show on the first screen what the app does with real ones. */
export const SAMPLE_MESSAGE: RawSms = {
  id: 'sample',
  sender: '127',
  body: 'Dear Abebe You have paid ETB 150.00 to Sheger Cafe on 02/10/2026 13:05:00. Your transaction number is DIU2BCDEFG. Your current balance is ETB 2,300.00. Thank you for using telebirr Ethio telecom',
  receivedAt: new Date(2026, 9, 2, 13, 5),
};

/** The transaction the app reads out of the sample message, so the explanation is always what really happens. */
export function sampleTransaction(): Transaction | undefined {
  return buildTransactions([SAMPLE_MESSAGE])[0];
}

export const ONBOARDING_STEPS = 4;
/** Where each step sits. Asking for SMS access is always last, since the flow ends on its button. */
export const STEP = { WELCOME: 0, EXAMPLE: 1, BUDGET: 2, ACCESS: 3 } as const;
