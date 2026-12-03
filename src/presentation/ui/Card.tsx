import { ReactNode } from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Palette, radius, spacing, useThemedStyles } from '../theme';

export type CardTone = 'default' | 'accent' | 'warning' | 'danger' | 'inset';

interface Props {
  children: ReactNode;
  tone?: CardTone;
  /** Inner padding; rows that draw their own edge-to-edge dividers use 'none'. */
  padding?: 'none' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  /** Makes the whole card a button, with a ripple and a pressed state. Give it a label that says what happens. */
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

/** The app's surface: large radius, hairline border, and a soft shadow in light mode (dark mode uses tone instead). */
export function Card({ children, tone = 'default', padding = 'lg', style, onPress, accessibilityLabel, accessibilityHint }: Props) {
  const { styles, colors, scheme, density } = useThemedStyles(makeStyles);
  const body = [styles.base, styles[tone], scheme === 'light' && tone === 'default' && styles.shadow, padding === 'lg' && { padding: Math.round((spacing.xl - 4) * density) }, padding === 'md' && { padding: Math.round(spacing.lg * density) }, style];
  if (!onPress) return <View style={body}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      android_ripple={{ color: `${colors.text}14` }}
      style={({ pressed }) => [body, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    base: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth * 2, overflow: 'hidden' },
    default: { backgroundColor: colors.surface, borderColor: colors.border },
    accent: { backgroundColor: colors.accentSoft, borderColor: `${colors.accent}55` },
    warning: { backgroundColor: colors.warningSoft, borderColor: `${colors.warning}55` },
    danger: { backgroundColor: colors.expenseSoft, borderColor: `${colors.expense}55` },
    inset: { backgroundColor: colors.surfaceAlt, borderColor: 'transparent' },
    pressed: { opacity: 0.9, transform: [{ scale: 0.985 }] },
    shadow: { shadowColor: '#0F172A', shadowOpacity: 0.05, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  });
