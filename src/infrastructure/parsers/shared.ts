import { parseEtb, Santim } from '@/domain/money';
import { Direction } from '@/domain/transaction';

/** Parses "dd/mm/yyyy" with optional "hh:mm:ss" as local time; returns fallback if absent. */
export function parseEthDate(date: string | undefined, time: string | undefined, fallback: Date): Date {
  if (!date) return fallback;
  const [d, m, y] = date.split('/').map(Number);
  const [hh = 0, mm = 0, ss = 0] = (time ?? '').split(':').map(Number);
  if (!d || !m || !y) return fallback;
  return new Date(y, m - 1, d, hh, mm, ss);
}

// Bank layout "sent ETB 100 To (1000123456) - ABEBE KEBEDE by Transaction ...": the name follows the account in brackets.
const TO_ACCOUNT_NAME = /\bto\s*\(\s*[\dXx*]+\s*\)\s*-\s*([A-Za-z][A-Za-z .'-]*?)(?=\s+(?:by|on|from|transaction|txn|charge|vat|ref)\b|\s*[.,;]|\s*$)/i;

const STOP =
  "(?=\\s+-\\s|\\s+(?:on|at|by|with|ref(?:erence)?|txn|trx|via|using|from|to|balance|bal|your|date|dated|for|thank|thanks|transaction)\\b|\\s*[.,;:(\\[]|\\s*$)";

/** Words that follow "to"/"by" but are not a payee: currencies, channels and generic phrases. */
const NOT_A_NAME = new Set([
  'etb', 'birr', 'br', 'usd', 'your', 'my', 'the', 'a', 'an', 'you', 'me', 'us', 'account', 'acct', 'a/c',
  'transaction', 'transfer', 'atm', 'pos', 'mobile', 'ussd', 'internet', 'online', 'branch', 'agent', 'cheque', 'check', 'card', 'system', 'app',
]);

/** Marker words in priority order. "by" names the sender on credits ("deposited by ABEBE"); on debits it names the channel, so it is not used. */
const MARKERS: Record<Direction, readonly string[]> = {
  DEBIT: ['to', 'at'],
  CREDIT: ['from', 'by'],
};

/**
 * Best-effort payee name from marker words: "... to Landlord Rent on ..." and "... at Shoa Supermarket ..." for debits,
 * "... from ACME PLC, ..." and "... deposited by ABEBE KEBEDE ..." for credits. Skips phrases that aren't people or
 * shops ("to your account", "by Transaction", "debited by ETB 100") and masked account numbers.
 */
export function extractCounterparty(body: string, direction: Direction): string | undefined {
  if (direction === 'DEBIT') {
    // "transferred ETB 1,300.00 ... to SAMSON TADESSE BEKELE's phone number +251**789"
    const possessive = /\bto\s+([A-Za-z][A-Za-z .-]{1,60}?)['’]s\s+(?:phone|mobile|account|wallet)\b/i.exec(body)?.[1]?.trim().replace(/\s+/g, ' ');
    if (possessive && !NOT_A_NAME.has(possessive.split(' ')[0]!.toLowerCase())) return possessive;
    const named = TO_ACCOUNT_NAME.exec(body)?.[1]?.trim().replace(/\s+/g, ' ');
    if (named) return named;
  }
  for (const marker of MARKERS[direction]) {
    const pattern = new RegExp(`\\b${marker}\\s+([A-Za-z][\\w&'./ -]{1,60}?)${STOP}`, 'gi');
    for (const m of body.matchAll(pattern)) {
      const name = (m[1] ?? '').trim().replace(/\s+/g, ' ');
      if (!name || NOT_A_NAME.has(name.split(' ')[0]!.toLowerCase())) continue;
      if (/\d{4,}/.test(name) && !/[a-z]{3}/i.test(name)) continue;
      return name;
    }
  }
  return undefined;
}


/** Banks that may be named in a message as the other side of a transfer. */
const KNOWN_BANKS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: 'Awash Bank', re: /\bawash(?:\s+international)?(?:\s+bank)?\b/i },
  { label: 'Dashen Bank', re: /\bdashen(?:\s+bank)?\b/i },
  { label: 'Bank of Abyssinia', re: /\b(?:bank\s+of\s+abyssinia|abyssinia|boa)\b/i },
  { label: 'Coop Bank of Oromia', re: /\b(?:coop(?:erative)?(?:\s+bank)?(?:\s+of\s+oromia)?|cbo)\b/i },
  { label: 'CBE', re: /\b(?:commercial\s+bank(?:\s+of\s+ethiopia)?|cbe)\b/i },
  { label: 'Zemen Bank', re: /\bzemen(?:\s+bank)?\b/i },
  { label: 'Wegagen Bank', re: /\bwegagen(?:\s+bank)?\b/i },
  { label: 'Hibret Bank', re: /\bhibret(?:\s+bank)?\b/i },
  { label: 'Nib Bank', re: /\bnib(?:\s+international)?(?:\s+bank)?\b/i },
  { label: 'Amhara Bank', re: /\bamhara(?:\s+bank)?\b/i },
  { label: 'Bunna Bank', re: /\bbunna(?:\s+bank)?\b/i },
  { label: 'Enat Bank', re: /\benat(?:\s+bank)?\b/i },
  { label: 'Berhan Bank', re: /\bberhan(?:\s+bank)?\b/i },
  { label: 'telebirr', re: /\btele\s?birr\b/i },
  { label: 'M-Pesa', re: /\bm-?pesa\b/i },
];

const BANK_ALTERNATION = KNOWN_BANKS.map((b) => b.re.source.replace(/\\b/g, '')).join('|');
const ACCT = String.raw`([\dXx*]{4,}[\dXx*\-]*)`;
const NAME = String.raw`([A-Za-z][A-Za-z .'/\-]{1,60}?)`;
const AFTER_NAME = String.raw`(?=\s*\)|\s+(?:by|on|from|at|via|with|ref(?:erence)?|txn|trx|transaction|charge|vat|date|dated|balance|bal|thank|thanks)\b|\s*[.,;:\[]|\s*$)`;
const ACCOUNT_WORD = String.raw`(?:(?:bank\s+)?(?:account|a\/c|acct|acc)\s*(?:no\.?|number|#)?\s*[:.]?\s*)?`;
const BANK_PREFIX = String.raw`(?:(?:${BANK_ALTERNATION})\s*[-,]?\s*)?`;

/**
 * Layouts for "who the money went to / came from", tried in order. Each captures the account number and
 * the name; the order of the groups differs between layouts, hence the `groups` maps.
 */
const RECIPIENT_LAYOUTS: ReadonlyArray<{ re: (marker: string) => RegExp; groups: { account: number; name?: number } }> = [
  // to (1000123456) - ABEBE KEBEDE
  { re: (m) => new RegExp(String.raw`\b${m}\s*\(\s*${ACCT}\s*\)\s*[-–:]?\s*${NAME}${AFTER_NAME}`, 'i'), groups: { account: 1, name: 2 } },
  // to 1000123456 (ETHIO. WOMEN'S FEDER.A.A) — a bracketed name runs to the closing bracket, dots included
  { re: (m) => new RegExp(String.raw`\b${m}\s+${BANK_PREFIX}${ACCOUNT_WORD}${ACCT}\s*\(\s*([A-Za-z][A-Za-z .'/&\-]{1,60}?)\s*\)`, 'i'), groups: { account: 1, name: 2 } },
  // to account 1000123456 (ABEBE KEBEDE) | to Awash Bank 0132... - ABEBE | to A/C 1000123456 ABEBE KEBEDE
  { re: (m) => new RegExp(String.raw`\b${m}\s+${BANK_PREFIX}${ACCOUNT_WORD}${ACCT}\s*[-–:]?\s*\(?\s*${NAME}${AFTER_NAME}`, 'i'), groups: { account: 1, name: 2 } },
  // to ABEBE KEBEDE (1000123456)
  { re: (m) => new RegExp(String.raw`\b${m}\s+${NAME}\s*\(\s*${ACCT}\s*\)`, 'i'), groups: { name: 1, account: 2 } },
  // to ABEBE KEBEDE account 1000123456 | to ABEBE KEBEDE - 1000123456
  { re: (m) => new RegExp(String.raw`\b${m}\s+${NAME}\s*[-–]?\s*(?:(?:account|a\/c|acct|acc)\s*(?:no\.?|number|#)?\s*[:.]?\s*)${ACCT}`, 'i'), groups: { name: 1, account: 2 } },
  { re: (m) => new RegExp(String.raw`\b${m}\s+${NAME}\s+[-–]\s*${ACCT}`, 'i'), groups: { name: 1, account: 2 } },
  // to account 1000123456 (no name given)
  { re: (m) => new RegExp(String.raw`\b${m}\s+${BANK_PREFIX}(?:bank\s+)?(?:account|a\/c|acct|acc)\s*(?:no\.?|number|#)?\s*[:.]?\s*${ACCT}`, 'i'), groups: { account: 1 } },
];

export interface Recipient {
  name?: string;
  /** Account number, possibly masked ("1000****3456"). */
  account?: string;
  /** Bank named next to it, when the message says which bank. */
  bank?: string;
}

const looksLikeAccount = (text: string): boolean => (text.match(/\d/g)?.length ?? 0) >= 3;

const cleanName = (raw: string | undefined): string | undefined => {
  const name = raw?.trim().replace(/\s+/g, ' ').replace(/[-–:]+$/, '').trim();
  if (!name || name.length < 2) return undefined;
  if (NOT_A_NAME.has(name.split(' ')[0]!.toLowerCase())) return undefined;
  if (KNOWN_BANKS.some((b) => new RegExp(`^(?:${b.re.source.replace(/\\b/g, '')})$`, 'i').test(name))) return undefined;
  if (/\d{4,}/.test(name) && !/[a-z]{3}/i.test(name)) return undefined;
  return name;
};

/** The bank named inside or right after the recipient phrase, ignoring sign-off lines like "Banking with CBE". */
function bankNear(body: string, start: number, end: number): string | undefined {
  const segment = body.slice(start, Math.min(body.length, end + 40)).replace(/banking\s+with\s+\w+/gi, '');
  return KNOWN_BANKS.find((b) => b.re.test(segment))?.label;
}

/**
 * Who the money went to (debits, after "to") or came from (credits, after "from"): the name, the account
 * number and the bank, in whichever layout the message uses. Falls back to the plain name finder when the
 * message shows no account number.
 */
export function extractRecipient(body: string, direction: Direction): Recipient {
  const markers = direction === 'DEBIT' ? ['to'] : ['from'];
  for (const marker of markers) {
    for (const layout of RECIPIENT_LAYOUTS) {
      const m = layout.re(marker).exec(body);
      if (!m) continue;
      const account = m[layout.groups.account];
      if (!account || !looksLikeAccount(account)) continue;
      const rawName = layout.groups.name ? m[layout.groups.name] : undefined;
      // "to your account 1000..." is the user's own account, not a recipient: the "name" is a filler word.
      if (rawName && NOT_A_NAME.has(rawName.trim().split(/\s+/)[0]!.toLowerCase())) continue;
      const name = cleanName(rawName);
      return { name, account: account.trim(), bank: bankNear(body, m.index, m.index + m[0].length) };
    }
  }
  return { name: extractCounterparty(body, direction) };
}

/** The destination account number in messages like "sent ETB 100 To (1000123456) - NAME". */
export function extractCounterpartyAccount(body: string): string | undefined {
  return extractRecipient(body, 'DEBIT').account;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const TIME = /(\d{1,2}):(\d{2})(?::(\d{2}))?/;

/** Finds a date in the common bank formats: 01/10/2026, 01/10/26, 2026-10-01, 01-10-2026, 01-Oct-2026. Falls back when none is found. */
export function findDate(body: string, fallback: Date): Date {
  let y: number, m: number, d: number;
  let hit: RegExpExecArray | null;
  // Only a numeric date with the day and month both 12 or less can be read either way round.
  let ambiguous = false;
  if ((hit = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(body))) [y, m, d] = [+hit[1]!, +hit[2]!, +hit[3]!];
  else if ((hit = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(body))) {
    [d, m, y] = [+hit[1]!, +hit[2]!, +hit[3]!];
    ambiguous = true;
  } else if ((hit = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2})\b(?!\d)/.exec(body))) {
    [d, m, y] = [+hit[1]!, +hit[2]!, 2000 + +hit[3]!];
    ambiguous = true;
  }
  else if ((hit = /\b(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ,]+(\d{4})\b/.exec(body))) {
    [d, y] = [+hit[1]!, +hit[3]!];
    m = MONTHS.indexOf(hit[2]!.toLowerCase()) + 1;
  } else return fallback;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return fallback;
  // Banks differ on which comes first. A message reaches the phone within minutes of the payment, so when the date read
  // day-first is far from when it arrived and the other reading is right beside it, the other reading is the true one.
  if (ambiguous && d <= 12 && m <= 12 && d !== m) {
    const arrived = new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate()).getTime();
    const near = (day: number, month: number) => Math.abs(new Date(y, month - 1, day).getTime() - arrived) <= 3 * 24 * 60 * 60 * 1000;
    if (!near(d, m) && near(m, d)) [d, m] = [m, d];
  }
  const after = body.slice(hit.index + hit[0].length);
  const t = TIME.exec(after.slice(0, 20)) ?? TIME.exec(body.slice(Math.max(0, hit.index - 12), hit.index));
  let hour = t ? +t[1]! : 0;
  // "04:52:40 PM" is 16:52; 12 AM is midnight.
  const meridiem = t && /^\s*([ap])\.?m\b/i.exec(after.slice(after.indexOf(t[0]) + t[0].length, after.indexOf(t[0]) + t[0].length + 5))?.[1]?.toLowerCase();
  if (meridiem === 'p' && hour < 12) hour += 12;
  if (meridiem === 'a' && hour === 12) hour = 0;
  const minute = t ? +t[2]! : 0;
  const second = t ? +(t[3] ?? 0) : 0;
  const written = new Date(y, m - 1, d, hour, minute, second);
  // "03:17:20" with no AM or PM may be a 12-hour clock with the suffix left off. The message arrived moments after the
  // payment, so when the other half of the day sits much closer to its arrival (and within hours of it), that is the time.
  if (t && !meridiem && hour >= 1 && hour <= 12) {
    const other = new Date(y, m - 1, d, hour === 12 ? 0 : hour + 12, minute, second);
    const off = (x: Date) => Math.abs(x.getTime() - fallback.getTime());
    if (off(other) < off(written) && off(other) <= 6 * 60 * 60 * 1000) return other;
  }
  return written;
}

const FEE_NUMBER = String.raw`(?:of|:|-|=)?\s*(?:ETB\s*)?(\d[\d,]*(?:\.\d{1,2})?|\.\d{1,2})`;
const FEE_PATTERNS: readonly RegExp[] = [
  new RegExp(String.raw`\b(?:service\s+)?(?:charges?|fees?|commission)\s*${FEE_NUMBER}`, 'i'),
  new RegExp(String.raw`\bVAT\s*(?:\([^)]*\))?\s*${FEE_NUMBER}`, 'i'),
  new RegExp(String.raw`\bE?DRRF(?:\s+fee)?\s*${FEE_NUMBER}`, 'i'),
];

/**
 * The bank's own charges on a payment: service charge, VAT and levies such as EDRRF, added together
 * ("charge of 1.35 VAT: 0.21 EDRRF 0.07" is 1.63 ETB). Returns 0 when none are shown.
 */
export function extractFees(body: string): Santim {
  let total = 0;
  for (const pattern of FEE_PATTERNS) {
    const value = pattern.exec(body)?.[1];
    if (!value) continue;
    try {
      total += parseEtb(value.startsWith(".") ? `0${value}` : value);
    } catch {
      /* not a plain amount; ignore this part */
    }
  }
  return total;
}
