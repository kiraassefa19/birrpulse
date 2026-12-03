import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';

/** True when the phone has a fingerprint, face, PIN, pattern or password set, so there is something to unlock with. */
export async function canUseDeviceLock(): Promise<boolean> {
  try {
    return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return false;
  }
}

/** Asks for the phone's own unlock (biometric, with the PIN as a fallback). Resolves true when it succeeds. */
export async function unlockWithDevice(): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock BirrPulse', cancelLabel: 'Cancel' });
    return result.success;
  } catch {
    return false;
  }
}

const KEY = 'birrpulse-private';

/** Blocks screenshots and screen recording, and hides the app's contents in the recent-apps view; or lifts that. */
export async function setScreenshotsBlocked(blocked: boolean): Promise<void> {
  try {
    if (blocked) await ScreenCapture.preventScreenCaptureAsync(KEY);
    else await ScreenCapture.allowScreenCaptureAsync(KEY);
  } catch {
    /* not available in this build; nothing to do */
  }
}
