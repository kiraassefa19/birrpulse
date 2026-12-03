/**
 * Messages banks send that mention money or accounts but are not a payment: one-time codes, security warnings, loan
 * notices, activations and promotions. Knowing these lets the app skip them on purpose, and keeps them from being
 * counted as "payments it failed to read".
 */

/** Wording that, on its own, means "this is not a payment that happened". */
const NON_PAYMENT: readonly RegExp[] = [
  /\bwithdrawal code\b/i, // cardless cash withdrawal ready: money has not left yet
  /\baccess code\b/i,
  /\bverification code\b/i,
  /\b(?:one[- ]time|OTP)\s+(?:password|code|pin)?\s*(?:is|:)\s*\S/i,
  /\battempt has been made\b|\bwrong pin\b|\bincorrect pin\b/i,
  /\byou have used ETB\s*[\d,.]+\s*credit amount\b/i, // telebirr Endekise: a loan was drawn, no wallet money moved
  /\bsuccessfully (?:de)?activated\b/i,
  /\bairtime\s+from\b/i, // a gifted airtime top-up, not wallet money
];

export const isNonPayment = (body: string): boolean => NON_PAYMENT.some((p) => p.test(body));

const ETHIOPIC = /[ሀ-፿]/g;
const LETTER = /\p{L}/gu;

/** Mostly Amharic text: in practice promotions, holiday wishes and policy notices. Banks send payment alerts in English. */
export function mostlyEthiopic(body: string): boolean {
  const letters = body.match(LETTER)?.length ?? 0;
  return letters > 0 && (body.match(ETHIOPIC)?.length ?? 0) / letters > 0.4;
}

/** True when the message is clearly not a payment alert, so it should not count as one that went unread. */
export const isNotice = (body: string): boolean => isNonPayment(body) || mostlyEthiopic(body);
