import * as FileSystem from 'expo-file-system/legacy';
import { WidgetData } from '@/application/widget-data';
import { updateWidgets } from '../../../modules/birr-widget';

/** The file the home-screen widgets read (see plugins/balance-widget.js); it lives in the app's private storage. */
export const WIDGET_FILE = 'widget.json';

/**
 * Hands the widgets their data. With the native module the widgets redraw immediately; in a build without it the file
 * is still written, and the widgets pick it up the next time they refresh (unlock, a message arriving, or every 30 minutes).
 */
export async function writeWidgetData(data: WidgetData): Promise<void> {
  const json = JSON.stringify(data);
  if (await updateWidgets(json).catch(() => false)) return;
  await FileSystem.writeAsStringAsync(`${FileSystem.documentDirectory}${WIDGET_FILE}`, json);
}
