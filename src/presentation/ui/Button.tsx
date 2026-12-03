import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { IconName } from './icons';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface Props {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  size?: 'md' | 'lg';
}

/** Full-width by default, at least 48dp tall, label always on one line (it shrinks a little rather than overflow). */
export function Button({ title, onPress, variant = 'primary', icon, disabled, loading, size = 'md' }: Props) {
  const { styles, colors, density } = useThemedStyles(makeStyles);
  const fg = variant === 'primary' ? colors.accentText : variant === 'danger' ? colors.expense : colors.text;
  const off = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      android_ripple={{ color: `${fg}22`, borderless: false }}
      style={({ pressed }) => [styles.base, { minHeight: Math.max(44, Math.round((size === 'lg' ? 56 : 48) * density)) }, styles[variant], pressed && styles.pressed, off && styles.off]}
    >
      <View style={styles.content}>
        {loading ? <ActivityIndicator size="small" color={fg} /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
        <AppText variant="subtitle" tight numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} color={fg} style={styles.label}>
          {title}
        </AppText>
      </View>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    base: { minHeight: 48, borderRadius: radius.pill, paddingHorizontal: spacing.xl, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    primary: { backgroundColor: colors.accent },
    secondary: { backgroundColor: colors.surfaceHigh },
    ghost: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.border },
    danger: { backgroundColor: colors.expenseSoft, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: `${colors.expense}44` },
    pressed: { opacity: 0.86, transform: [{ scale: 0.98 }] },
    off: { opacity: 0.5 },
    content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, maxWidth: '100%' },
    label: { flexShrink: 1, fontWeight: '700', letterSpacing: 0.1 },
  });
