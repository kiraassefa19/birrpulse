import { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

interface Props {
  title: string;
  /** One short line. */
  subtitle?: string;
  selected?: boolean;
  onPress: () => void;
  /** Left of the title: a colour dot, an icon tile, a checkbox. */
  leading?: ReactNode;
  /** Value on the right, e.g. an amount. Shown before the check mark. */
  trailing?: ReactNode;
  /** Colour of the selected outline and check mark. */
  tint?: string;
  /** 'check' draws a check mark when selected; 'box' draws an empty box that fills (multi-select). */
  mark?: 'check' | 'box' | 'none';
}

/** A selectable row for sheets: at least 56dp, text wraps instead of overlapping the check mark or value. */
export function OptionRow({ title, subtitle, selected, onPress, leading, trailing, tint, mark = 'check' }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const accent = tint ?? colors.accent;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
      android_ripple={{ color: `${colors.text}14` }}
      style={({ pressed }) => [styles.row, selected && { borderColor: accent, backgroundColor: colors.surfaceHigh }, pressed && styles.pressed]}
    >
      {mark === 'box' && (
        <View style={[styles.box, selected && { backgroundColor: accent, borderColor: accent }]}>
          {selected && <Icon name="check" size={16} color={colors.accentText} strokeWidth={2.6} />}
        </View>
      )}
      {leading}
      <View style={styles.text}>
        <AppText variant="subtitle" numberOfLines={2}>{title}</AppText>
        {subtitle && <AppText variant="caption" color="muted" numberOfLines={2}>{subtitle}</AppText>}
      </View>
      {trailing && <View style={styles.trailing}>{trailing}</View>}
      {mark === 'check' && selected && <Icon name="check" size={20} color={accent} strokeWidth={2.4} />}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.lg, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surfaceAlt },
    pressed: { opacity: 0.9 },
    box: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    text: { flex: 1, minWidth: 0, gap: 2 },
    trailing: { flexShrink: 0, maxWidth: '40%', alignItems: 'flex-end' },
  });
