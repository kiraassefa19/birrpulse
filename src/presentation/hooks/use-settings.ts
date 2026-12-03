import { useCallback, useEffect, useState } from 'react';
import { AppSettings, cloneDefaults } from '@/application/settings';
import { AsyncStorageSettingsStore } from '@/infrastructure/storage/async-storage-settings';

const store = new AsyncStorageSettingsStore();

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(cloneDefaults);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    store.load().then((s) => {
      setSettings(s);
      setReady(true);
    });
  }, []);

  const update = useCallback((next: AppSettings) => {
    setSettings(next);
    store.save(next).catch(() => {});
  }, []);

  return { settings, update, ready };
}
