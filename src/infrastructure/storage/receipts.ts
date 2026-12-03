import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { receiptFileName } from '@/application/annotations';

/**
 * Receipt photos attached to a payment. The picture is copied into the app's private folder, so it keeps working if the
 * original is deleted from the gallery, and it never leaves the phone. Android's own photo picker is used, so no
 * storage permission is needed.
 */
const DIR = 'receipts/';

/** Where a saved receipt can be shown from. */
export const receiptUri = (name: string): string => `${FileSystem.documentDirectory}${DIR}${name}`;

/** Lets the user choose a photo for a payment and keeps a copy. Returns the saved file name, or undefined if they cancelled. */
export async function pickReceipt(txId: string): Promise<string | undefined> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.6 });
  const asset = result.canceled ? undefined : result.assets?.[0];
  if (!asset) return undefined;
  await FileSystem.makeDirectoryAsync(`${FileSystem.documentDirectory}${DIR}`, { intermediates: true }).catch(() => {});
  const name = receiptFileName(txId, Date.now(), asset.uri.toLowerCase().endsWith('.png') ? 'png' : 'jpg');
  await FileSystem.copyAsync({ from: asset.uri, to: receiptUri(name) });
  return name;
}

/** Deletes a saved receipt. A missing file is fine. */
export async function removeReceipt(name: string): Promise<void> {
  await FileSystem.deleteAsync(receiptUri(name), { idempotent: true }).catch(() => {});
}
