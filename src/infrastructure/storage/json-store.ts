import AsyncStorage from '@react-native-async-storage/async-storage';

/** Reads a JSON value, returning the fallback when missing, corrupt or storage is unavailable. */
export async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}

export const writeJson = (key: string, value: unknown): Promise<void> => AsyncStorage.setItem(key, JSON.stringify(value));
