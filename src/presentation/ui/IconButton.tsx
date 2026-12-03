import { Pressable, StyleSheet, View } from 'react-native';
import { MIN_TOUCH } from '../layout-rules';
import { Palette, radius, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { IconName } from './icons';

interface Props {
  icon: IconName;
  /** Read by screen readers; icon buttons have no visible text. */
  label: string;
  onPress: () => void;
  /** 'filled' draws a soft circle behind the icon. */
  tone?: 'plain' | 'filled' | 'accent';
  size?: number;
  disabled?: boolean;
  /** A small count in the corner, such as unread notices. Hidden at 0; shows 9+ above nine. */
  badge?: number;
}

/** A tappable icon with a 44dp hit area, however small the icon itself is. */
export function IconButton({ icon, label, onPress, tone = 'plain', size = 22, disabled, badge = 0 }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      android_ripple={{ color: `${colors.text}22`, borderless: true, radius: MIN_TOUCH / 2 }}
      style={({ pressed }) => [styles.base, tone === 'filled' && styles.filled, tone === 'accent' && styles.accent, pressed && styles.pressed, disabled && styles.off]}
    >
      <Icon name={icon} size={size} color={tone === 'accent' ? colors.accentText : tone === 'filled' ? colors.text : colors.muted} />
      {badge > 0 && (
        <View style={styles.badge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AppText variant="caption" tight style={styles.badgeText}>{badge > 9 ? '9+' : String(badge)}</AppText>
        </View>
      )}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    base: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
    filled: { backgroundColor: colors.surfaceAlt, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border },
    accent: { backgroundColor: colors.accent },
    pressed: { opacity: 0.7 },
    off: { opacity: 0.4 },
    badge: { position: 'absolute', top: 2, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
    badgeText: { color: colors.accentText, fontSize: 10, lineHeight: 12, fontWeight: '800' },
  });
