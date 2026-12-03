import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { Notifier } from '@/application/ports';

// A new channel id: Android keeps a channel's importance once created, and the old one was a quiet default.
const CHANNEL_ID = 'payments';

// Show the banner even while the app is open, so new transactions are noticed.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function ensureNotificationSetup(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'New payments and alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export class ExpoNotifier implements Notifier {
  async notify({ title, body, txId, at }: { title: string; body: string; txId?: string; at?: Date }): Promise<void> {
    // Held until the end of quiet hours when asked, otherwise shown straight away.
    const later = at && at.getTime() > Date.now() + 1000;
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: txId ? { txId } : {} },
      trigger: later ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID } : Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
  }
}
