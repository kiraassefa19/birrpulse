import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';

interface Props {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  /** Buttons on the right, such as ⓘ. */
  right?: ReactNode;
}

/** The title block at the top of a screen. The title shrinks slightly instead of overflowing next to the buttons. */
export function ScreenHeader({ title, subtitle, onBack, right }: Props) {
  return (
    <View style={styles.row}>
      {onBack && <IconButton icon="chevronLeft" label="Back" onPress={onBack} tone="filled" />}
      <View style={styles.text}>
        <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} accessibilityRole="header">{title}</AppText>
        {subtitle && <AppText variant="label" color="muted" numberOfLines={2} style={styles.sub}>{subtitle}</AppText>}
      </View>
      {right && <View style={styles.right}>{right}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  sub: { fontWeight: '500' },
  right: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 0 },
});
