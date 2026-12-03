import { TransferRulesStore } from '@/application/ports';
import { EMPTY_TRANSFER_RULES, TransferRules } from '@/application/transfer-rules';
import { readJson, writeJson } from './json-store';

const KEY = 'birrpulse.transferRules.v1';

export class AsyncStorageTransferRulesStore implements TransferRulesStore {
  load = (): Promise<TransferRules> => readJson(KEY, EMPTY_TRANSFER_RULES);
  save = (rules: TransferRules): Promise<void> => writeJson(KEY, rules);
}
