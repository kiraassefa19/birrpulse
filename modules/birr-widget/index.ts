import { requireOptionalNativeModule } from 'expo';

interface BirrWidgetNative {
  /** Saves the widgets' data and redraws every BirrPulse widget now. */
  update(json: string): Promise<void>;
}

// Missing in a build made before the widgets were added (and in Expo Go), so everything here is optional.
const native = requireOptionalNativeModule<BirrWidgetNative>('BirrWidget');

/** True when the app was built with the widget module, so widgets can be refreshed straight away. */
export const hasWidgetModule = native !== null;

/** Saves the data and redraws the widgets. Returns false when the module is not in this build. */
export async function updateWidgets(json: string): Promise<boolean> {
  if (!native) return false;
  await native.update(json);
  return true;
}
