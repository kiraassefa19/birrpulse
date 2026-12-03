import { EMPTY_PAYBACK_RULES, PaybackRules } from '@/application/paybacks';
import { PaybackRulesStore } from '@/application/ports';
import { readJson, writeJson } from './json-store';

const KEY = 'birrpulse.paybackRules.v1';

export class AsyncStoragePaybackRulesStore implements PaybackRulesStore {
  load = (): Promise<PaybackRules> => readJson(KEY, EMPTY_PAYBACK_RULES);
  save = (rules: PaybackRules): Promise<void> => writeJson(KEY, rules);
}
