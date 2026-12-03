import { RawSms } from '@/domain/transaction';
import { cleanFullName, isOwnName } from './own-name';

/** Where banks print the account holder's full name: "to your telebirr Account ### - Dawit Alemu Tesfaye." or "Dear Dawit Alemu Tesfaye Your ...". */
const PATTERNS: readonly RegExp[] = [
  /\bAccount\s+[#\d*Xx]+\s*-\s*([A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*){1,3}?)\s*(?:\.|,|\s+Your\b|\s+Thank\b|$)/,
  /\bDear,?\s+([A-Z][A-Za-z'’-]+(?:\s+[A-Z][A-Za-z'’-]+){1,2})\s+(?:Your|You|your|you)\b/,
];

/** Words that appear where a name would, but are not one. */
const NOT_NAMES = new Set(['customer', 'client', 'sir', 'madam', 'bank', 'account', 'transaction', 'balance', 'ethio', 'telecom', 'telebirr']);

const isPlausibleName = (name: string): boolean => {
  const words = name.toLowerCase().split(/\s+/);
  return words.length >= 2 && words.length <= 4 && words.every((w) => w.length >= 2 && !NOT_NAMES.has(w));
};

/**
 * The account holder's full name as banks print it, if several messages agree on one (at least 2). Different spellings
 * of the same name count together and the longest is offered. Undefined when nothing repeats, so a one-off match in a
 * payee's name is never taken for the user.
 */
export function suggestFullName(messages: readonly RawSms[]): string | undefined {
  const counts: { name: string; count: number }[] = [];
  for (const m of messages) {
    for (const pattern of PATTERNS) {
      const raw = pattern.exec(m.body)?.[1];
      if (!raw) continue;
      const name = cleanFullName(raw.replace(/[.,]+$/, ''));
      if (!isPlausibleName(name)) continue;
      const hit = counts.find((c) => isOwnName(c.name, name));
      if (hit) {
        hit.count++;
        if (name.split(' ').length > hit.name.split(' ').length) hit.name = name;
      } else counts.push({ name, count: 1 });
      break;
    }
  }
  const best = counts.sort((a, b) => b.count - a.count)[0];
  return best && best.count >= 2 ? best.name : undefined;
}

/** A few forms of a name that count as the user, so the Profile page can show what "matches" means. */
export function nameExamples(fullName: string): string[] {
  const tokens = cleanFullName(fullName).split(' ').filter(Boolean);
  if (tokens.length < 2) return [];
  const forms = [tokens.join(' ')];
  if (tokens.length > 2) forms.push(tokens.slice(0, 2).join(' '));
  forms.push([...tokens.slice(1), tokens[0]!].join(' '));
  return [...new Set(forms.map((f) => f.toUpperCase()))];
}
