import * as Haptics from 'expo-haptics';

/** Tiny tactile feedback. Never throws: devices without a vibration motor simply skip it. */
export const haptic = {
  select: () => void Haptics.selectionAsync().catch(() => {}),
  tap: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  success: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
};
