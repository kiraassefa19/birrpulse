import AsyncStorage from '@react-native-async-storage/async-storage';
import { SettingsStore } from '@/application/ports';
import { AppSettings, cloneDefaults, sanitizeSettings } from '@/application/settings';

const KEY = 'birrpulse.settings.v1';

export class AsyncStorageSettingsStore implements SettingsStore {
  async load(): Promise<AppSettings> {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      return raw ? sanitizeSettings(JSON.parse(raw)) : cloneDefaults();
    } catch {
      return cloneDefaults();
    }
  }

  async save(settings: AppSettings): Promise<void> {
    await AsyncStorage.setItem(KEY, JSON.stringify(settings));
  }
}
