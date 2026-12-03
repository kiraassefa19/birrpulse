/**
 * Tells the open app that a text message just arrived. The native SMS receiver starts the headless task in the same
 * JavaScript runtime when the app is running, so the app can read the message itself straight away (and send the alert
 * from there) instead of waiting for its next periodic check, and the two never race to announce the same payment.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

/** Called by the app while it is open; returns the function that stops listening. */
export function onSmsArrived(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True when an open app took the message, so the background check can stand down. */
export function announceSmsArrived(): boolean {
  if (listeners.size === 0) return false;
  for (const l of listeners) {
    try {
      l();
    } catch {
      // One faulty listener must not stop the others.
    }
  }
  return true;
}

/** The headless task's first step: hand the message to the app when it is in front and listening. */
export const handOffToApp = (appActive: boolean): boolean => appActive && announceSmsArrived();
