import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BRAND } from '../../app-info';
import { unlockWithDevice } from '@/infrastructure/security/device-lock';
import { BrandMark } from '../components/BrandMark';
import { Palette, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';

/** Shown instead of the app while it is locked. It asks for the phone's unlock straight away, and again on request. */
export function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const { styles } = useThemedStyles(makeStyles);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const asking = useRef(false);

  const unlock = async () => {
    if (asking.current) return;
    asking.current = true;
    setBusy(true);
    const ok = await unlockWithDevice();
    asking.current = false;
    setBusy(false);
    if (ok) onUnlocked();
    else setFailed(true);
  };

  useEffect(() => {
    unlock();
    // Ask once when the lock appears; the button asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.root} accessibilityViewIsModal>
      <BrandMark size={88} />
      <AppText variant="title" align="center" accessibilityRole="header">{BRAND.name} is locked</AppText>
      <AppText variant="body" color="muted" align="center">{failed ? 'That did not work. Try again.' : 'Unlock with your fingerprint, face or phone PIN.'}</AppText>
      <Button title={busy ? 'Waiting…' : 'Unlock'} icon="shield" size="lg" onPress={unlock} loading={busy} />
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg, alignItems: 'stretch', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  });
