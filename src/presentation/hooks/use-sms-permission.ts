import { useCallback, useEffect, useState } from 'react';
import { AndroidSmsReader } from '@/infrastructure/sms/android-sms-reader';

/** 'unasked' is a fresh install that has not seen the prompt yet; 'denied' means the user said no. */
export type PermissionState = 'checking' | 'unasked' | 'granted' | 'denied';

const reader = new AndroidSmsReader();

export function useSmsPermission() {
  const [state, setState] = useState<PermissionState>('checking');

  useEffect(() => {
    reader.hasPermission().then((ok) => setState(ok ? 'granted' : 'unasked')).catch(() => setState('unasked'));
  }, []);

  /** Shows the prompt and resolves to whether access was given. */
  const request = useCallback(async (): Promise<boolean> => {
    const ok = await reader.requestPermission().catch(() => false);
    setState(ok ? 'granted' : 'denied');
    return ok;
  }, []);

  return { state, request, reader };
}
