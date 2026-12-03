import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { bankImageName } from '@/domain/providers';

/** Where a saved bank picture can be shown from. */
export const bankImageUri = (name: string): string => `${FileSystem.documentDirectory}${name}`;

/**
 * Lets the user choose a picture from their gallery for a bank, crops it square, and keeps a copy in the app's private
 * folder (so it keeps working if the original is deleted, and the widget can read it). Returns the saved file name, or
 * undefined if they cancelled. Android's own photo picker is used, so no storage permission is needed.
 */
export async function pickBankImage(providerId: string): Promise<string | undefined> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
  const asset = result.canceled ? undefined : result.assets?.[0];
  if (!asset) return undefined;
  const name = bankImageName(providerId, Date.now(), asset.uri.toLowerCase().endsWith('.png') ? 'png' : 'jpg');
  await FileSystem.copyAsync({ from: asset.uri, to: bankImageUri(name) });
  return name;
}

/** Deletes a saved picture. A missing file is fine. */
export async function removeBankImage(name: string): Promise<void> {
  await FileSystem.deleteAsync(bankImageUri(name), { idempotent: true }).catch(() => {});
}
