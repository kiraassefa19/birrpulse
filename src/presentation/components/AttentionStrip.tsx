import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AttentionItem, AttentionTarget } from '@/application/home-summary';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';

/**
 * The few things on Home worth a tap right now (an unpaid bill, a bucket over its limit, payments with no bucket) as
 * pills that jump straight to where they can be fixed. Draws nothing when all is well.
 */
export function AttentionStrip({ items, onPress }: { items: readonly AttentionItem[]; onPress: (target: AttentionTarget) => void }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  if (items.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
      {items.map((item) => {
        const tint = item.tone === 'bad' ? colors.expense : colors.warning;
        return (
          <Pressable
            key={item.id}
            onPress={() => onPress(item.target)}
            accessibilityRole="button"
            accessibilityLabel={item.text}
            accessibilityHint="Opens where you can fix it"
            android_ripple={{ color: `${colors.text}14` }}
            style={({ pressed }) => [styles.pill, { backgroundColor: item.tone === 'bad' ? colors.expenseSoft : colors.warningSoft }, pressed && styles.pressed]}
          >
            <Icon name={item.icon} size={16} color={tint} strokeWidth={2.2} />
            <AppText variant="label" tight numberOfLines={1} style={styles.text}>{item.text}</AppText>
            <Icon name="chevronRight" size={14} color={tint} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    scroll: { flexGrow: 0, flexShrink: 0, marginHorizontal: -spacing.xs },
    row: { gap: spacing.sm, paddingHorizontal: spacing.xs },
    pill: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill },
    pressed: { opacity: 0.85 },
    text: { flexShrink: 1 },
  });
