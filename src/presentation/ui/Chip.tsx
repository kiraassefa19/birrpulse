import { Pressable, StyleSheet } from 'react-native';
import { MIN_TOUCH } from '../layout-rules';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { IconName } from './icons';

interface Props {
  label: string;
  selected?: boolean;
  onPress: () => void;
  icon?: IconName;
  /** Short text read before the label, e.g. "Filter". */
  accessibilityPrefix?: string;
}

/** A pill for filters and quick choices. At least 40dp tall with 44dp of hit area; the label never wraps. */
export function Chip({ label, selected, onPress, icon, accessibilityPrefix }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const fg = selected ? colors.accentText : colors.text;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 2, bottom: 2 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityPrefix ? `${accessibilityPrefix}: ${label}` : label}
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [styles.base, selected && styles.selected, pressed && styles.pressed]}
    >
      {icon && <Icon name={icon} size={16} color={fg} />}
      <AppText variant="label" tight numberOfLines={1} color={fg} style={styles.label}>{label}</AppText>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    base: { minHeight: MIN_TOUCH - 4, flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border, flexShrink: 0 },
    selected: { backgroundColor: colors.accent, borderColor: colors.accent },
    pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
    label: { flexShrink: 1 },
  });
