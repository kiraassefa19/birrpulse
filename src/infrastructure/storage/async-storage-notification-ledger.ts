import { NotificationLedgerStore } from '@/application/ports';
import { readJson, writeJson } from './json-store';

const KEY = 'birrpulse.notificationLedger.v1';

export class AsyncStorageNotificationLedger implements NotificationLedgerStore {
  load = () => readJson<{ initialized: boolean; ids: string[] }>(KEY, { initialized: false, ids: [] });
  save = (state: { initialized: boolean; ids: string[] }) => writeJson(KEY, state);
}
