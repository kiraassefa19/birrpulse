import { sanitizeAnnotations } from './annotations';
import { BucketRules, EMPTY_RULES } from './categorization';
import { sanitizeSplits } from './splits';

const strings = (x: unknown): Record<string, string> =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([, v]) => typeof v === 'string' && v.length > 0)) as Record<string, string> : {};

/** Rebuilds the saved sorting choices from untrusted JSON: anything damaged is dropped, never a reason to lose the rest. */
export function sanitizeBucketRules(raw: unknown): BucketRules {
  if (!raw || typeof raw !== 'object') return EMPTY_RULES;
  const p = raw as Partial<BucketRules>;
  return {
    byTx: strings(p.byTx),
    byCounterparty: strings(p.byCounterparty),
    income: p.income && typeof p.income === 'object' ? { byTx: strings(p.income.byTx), byCounterparty: strings(p.income.byCounterparty) } : undefined,
    notes: sanitizeAnnotations(p.notes),
    splits: sanitizeSplits(p.splits),
  };
}
