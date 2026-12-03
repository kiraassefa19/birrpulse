import { formatEtb, parseBirrInput } from '@/domain/money';
import { AmountRule, MAX_AMOUNT_RULES } from './amount-rules';

export interface RuleFields {
  /** Birr as typed. */
  from: string;
  /** Birr as typed; empty means no upper limit. */
  to: string;
  bucket: string | null;
}

export const EMPTY_RULE_FIELDS: RuleFields = { from: '', to: '', bucket: null };

export const canAddRule = (rules: readonly AmountRule[]): boolean => rules.length < MAX_AMOUNT_RULES;

export const fieldsOf = (r: AmountRule): RuleFields => ({ from: String(r.min / 100), to: r.max === undefined ? '' : String(r.max / 100), bucket: r.bucket });

/** The rule the fields describe, or what is wrong. `id` is kept when editing. */
export function parseRuleFields(f: RuleFields, id: string): { ok: true; rule: AmountRule } | { ok: false; error: string } {
  const min = parseBirrInput(f.from);
  if (min === null) return { ok: false, error: 'Enter the smallest amount like 5000 or 5000.50.' };
  const hasMax = f.to.trim() !== '';
  const max = hasMax ? parseBirrInput(f.to) : undefined;
  if (max === null) return { ok: false, error: 'Enter the largest amount like 20000, or leave it empty.' };
  if (max !== undefined && max < min) return { ok: false, error: 'The largest amount must not be less than the smallest.' };
  if (!f.bucket) return { ok: false, error: 'Choose a bucket.' };
  return { ok: true, rule: { id, min, ...(max !== undefined ? { max } : {}), bucket: f.bucket } };
}

/** A fresh id that no rule uses. */
export function newRuleId(rules: readonly AmountRule[]): string {
  let n = rules.length + 1;
  while (rules.some((r) => r.id === `rule-${n}`)) n += 1;
  return `rule-${n}`;
}

/** Adds a new rule, or replaces the one with the same id. */
export const saveRule = (rules: readonly AmountRule[], rule: AmountRule): AmountRule[] =>
  rules.some((r) => r.id === rule.id) ? rules.map((r) => (r.id === rule.id ? rule : r)) : [...rules, rule];

/** Smallest first, so the list reads the way the rules are applied. */
export const sortRules = (rules: readonly AmountRule[]): AmountRule[] => [...rules].sort((a, b) => a.min - b.min);

/** An amount for a rule row: "5,000 ETB" rather than "5,000.00 ETB", keeping the santim when there are any. */
export const ruleMoney = (s: number): string => formatEtb(s).replace(/\.00 ETB$/, ' ETB');
