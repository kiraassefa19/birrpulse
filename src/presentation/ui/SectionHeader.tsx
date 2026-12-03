import { Pressable, StyleSheet, View } from 'react-native';
import { MIN_TOUCH } from '../layout-rules';
import { Palette, spacing, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { InfoButton, InfoContent } from './InfoButton';

interface Props {
  title: string;
  action?: { label: string; onPress: () => void };
  info?: InfoContent;
}

/** A section title with an optional action link and ⓘ button on the same line. */
export function SectionHeader({ title, action, info }: Props) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <AppText variant="title" numberOfLines={1} accessibilityRole="header" style={styles.title}>{title}</AppText>
      {info && <InfoButton {...info} />}
      {action && (
        <Pressable onPress={action.onPress} accessibilityRole="button" style={({ pressed }) => [styles.action, pressed && styles.pressed]} hitSlop={6}>
          <AppText variant="label" tight color="accent" numberOfLines={1}>{action.label}</AppText>
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: MIN_TOUCH - 4 },
    title: { flexShrink: 1, minWidth: 0 },
    action: { marginLeft: 'auto', minHeight: MIN_TOUCH, justifyContent: 'center', paddingLeft: spacing.sm },
    pressed: { opacity: 0.6 },
  });
