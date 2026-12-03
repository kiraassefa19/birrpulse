import AsyncStorage from '@react-native-async-storage/async-storage';
import { EMPTY_RULES, BucketRules } from '@/application/categorization';
import { sanitizeBucketRules } from '@/application/bucket-rules-sanitize';
import { BucketRulesStore } from '@/application/ports';

const KEY = 'birrpulse.bucketRules.v1';

export class AsyncStorageBucketRulesStore implements BucketRulesStore {
  async load(): Promise<BucketRules> {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      return raw ? sanitizeBucketRules(JSON.parse(raw)) : EMPTY_RULES;
    } catch {
      return EMPTY_RULES; // corrupt or unavailable storage must not block the app
    }
  }

  async save(rules: BucketRules): Promise<void> {
    await AsyncStorage.setItem(KEY, JSON.stringify(rules));
  }
}
