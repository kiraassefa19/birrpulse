import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

/**
 * A brief confirmation near the bottom of the screen ("Saved"). Bump `nonce` to show it again; it fades after about a
 * second and a half, never blocks touches, and is announced to screen readers. With animations off it simply appears.
 */
export function Toast({ nonce, message = 'Saved' }: { nonce: number; message?: string }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const opacity = useRef(new Animated.Value(0)).current;
  // Show only for changes made while this is on screen, not for ones from before it appeared.
  const initial = useRef(nonce);

  useEffect(() => {
    if (nonce === initial.current) return;
    let cancelled = false;
    AccessibilityInfo.announceForAccessibility(message);
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (cancelled) return;
      const fade = (to: number, delay = 0) => Animated.timing(opacity, { toValue: to, duration: reduce ? 0 : 180, delay, useNativeDriver: true });
      opacity.stopAnimation();
      Animated.sequence([fade(1), fade(0, 1300)]).start();
    });
    return () => {
      cancelled = true;
    };
  }, [nonce, message, opacity]);

  return (
    <View style={styles.wrap} pointerEvents="none">
      <Animated.View style={[styles.pill, { opacity }]} importantForAccessibility="no-hide-descendants">
        <Icon name="check" size={16} color={colors.accent} strokeWidth={2.6} />
        <AppText variant="label" tight>{message}</AppText>
      </Animated.View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    wrap: { position: 'absolute', left: 0, right: 0, bottom: spacing.xl, alignItems: 'center' },
    pill: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surfaceHigh, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: radius.pill, paddingHorizontal: spacing.lg, minHeight: 44, shadowColor: 'black', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  });
