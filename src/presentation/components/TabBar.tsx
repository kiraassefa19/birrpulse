import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '../haptics';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';

export type TabKey = 'home' | 'activity' | 'insights' | 'settings';
const TABS: ReadonlyArray<{ key: TabKey; label: string; icon: IconName }> = [
  { key: 'home', label: 'Home', icon: 'home' },
  { key: 'activity', label: 'Activity', icon: 'activity' },
  { key: 'insights', label: 'Insights', icon: 'insights' },
  { key: 'settings', label: 'Settings', icon: 'settings' },
];

/**
 * Rounded bottom navigation. It sits in the layout under the content (never over it), clears the system gesture
 * bar, and each tab is at least 56dp tall with its label always visible.
 */
export function TabBar({ active, onChange }: { active: TabKey; onChange: (t: TabKey) => void }) {
  const { styles, colors, scheme } = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, spacing.md), paddingHorizontal: spacing.md }]}>
      <View style={[styles.bar, scheme === 'light' && styles.shadow]} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t.key === active;
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                if (!on) haptic.select();
                onChange(t.key);
              }}
              accessibilityRole="tab"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: on }}
              android_ripple={{ color: `${colors.accent}22`, borderless: false }}
              style={({ pressed }) => [styles.tab, on && styles.tabOn, pressed && !on && styles.tabPressed]}
            >
              <Icon name={t.icon} size={22} color={on ? colors.accent : colors.muted} strokeWidth={on ? 2.2 : 1.9} />
              <AppText variant="caption" tight numberOfLines={1} color={on ? 'accent' : 'muted'} style={on && styles.labelOn}>{t.label}</AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    wrap: { paddingTop: spacing.sm, backgroundColor: colors.bg },
    bar: { flexDirection: 'row', gap: spacing.xs, padding: spacing.xs + 2, backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border, width: '100%', maxWidth: 560, alignSelf: 'center' },
    shadow: { shadowColor: '#0F172A', shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
    tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: radius.lg, paddingHorizontal: spacing.xs, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: 'transparent' },
    tabOn: { backgroundColor: colors.accentSoft, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: `${colors.accent}55` },
    tabPressed: { backgroundColor: colors.surfaceAlt },
    labelOn: { fontWeight: '800' },
  });
