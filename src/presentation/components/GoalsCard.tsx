import { Pressable, StyleSheet, View } from 'react-native';
import { spokenAmount } from '@/application/format';
import { goalDueLabel, goalTag } from '@/application/home-extras';
import { GOAL_KINDS, GoalStatus } from '@/application/goals';
import { useConfig } from '../config-context';
import { MIN_TOUCH } from '../layout-rules';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { SectionHeader } from '../ui/SectionHeader';
import { Amount } from './Amount';

const SHOWN = 3;

interface Props {
  goals: readonly GoalStatus[];
  /** What saving goals need each month beyond the Savings share; above zero shows a warning. */
  short?: number;
  /** Opens Settings → Goals & yearly costs. */
  onOpen?: () => void;
}

/** The most urgent open goals with progress and what to put aside each month. Draws nothing without goals. */
export function GoalsCard({ goals, short = 0, onOpen }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  if (goals.length === 0) return null;
  const shown = goals.slice(0, SHOWN);
  const spoken = (s: number) => (hideAmounts ? 'amount hidden' : spokenAmount(s));
  const kindLabel = (g: GoalStatus) => GOAL_KINDS.find((k) => k.key === g.goal.kind)?.label ?? 'Goal';
  const tone = { warning: colors.warning, danger: colors.expense, accent: colors.accent, muted: colors.muted };
  const soft = { warning: colors.warningSoft, danger: colors.expenseSoft, accent: colors.accentSoft, muted: colors.surfaceAlt };

  return (
    <View style={styles.section}>
      <SectionHeader title="Goals" action={onOpen ? { label: 'Manage', onPress: onOpen } : undefined} />
      {short > 0 && (
        <View style={styles.warn}>
          <Icon name="alert" size={18} color={colors.warning} />
          <AppText variant="label" numberOfLines={3} style={styles.flex}>Your saving goals need more each month than your Savings share gives.</AppText>
        </View>
      )}
      <Card padding="none">
        {shown.map((g, i) => {
          const tag = goalTag(g.state);
          const due = goalDueLabel(g.daysLeft);
          const label = [g.goal.name, kindLabel(g), tag.label, `${spoken(g.funded)} of ${spoken(g.goal.target)}`, g.monthly > 0 ? `put aside ${spoken(g.monthly)} a month` : '', due].filter(Boolean).join('. ');
          return (
            <Pressable
              key={g.goal.id}
              onPress={onOpen}
              disabled={!onOpen}
              accessibilityRole={onOpen ? 'button' : undefined}
              accessibilityLabel={label}
              accessibilityHint={onOpen ? 'Opens your goals in Settings' : undefined}
              android_ripple={{ color: `${colors.text}14` }}
              style={({ pressed }) => [styles.row, i > 0 && styles.sep, pressed && styles.pressed]}
            >
              <View style={styles.head}>
                <View style={styles.flex}>
                  <AppText variant="subtitle" numberOfLines={1}>{g.goal.name}</AppText>
                  <AppText variant="caption" color="muted" numberOfLines={1}>{kindLabel(g)}</AppText>
                </View>
                <View style={[styles.tag, { backgroundColor: soft[tag.tone] }]}>
                  <AppText variant="caption" tight numberOfLines={1} style={[styles.tagText, { color: tone[tag.tone] }]}>{tag.label}</AppText>
                </View>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${g.progress * 100}%`, backgroundColor: g.state === 'BEHIND' ? colors.warning : g.state === 'OVERDUE' ? colors.expense : colors.accent }]} />
              </View>
              <AppText variant="caption" color="muted" numberOfLines={2}>
                <Amount value={g.funded} size={12} cents={false} color={colors.text} /> of <Amount value={g.goal.target} size={12} cents={false} color={colors.muted} />
              </AppText>
              <AppText variant="caption" color="muted" numberOfLines={2}>
                {g.monthly > 0 && <>Put aside <Amount value={g.monthly} size={12} cents={false} color={colors.text} /> a month · </>}{due}
              </AppText>
            </Pressable>
          );
        })}
        {goals.length > SHOWN && onOpen && (
          <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`See all ${goals.length} goals`} android_ripple={{ color: `${colors.text}14` }} style={({ pressed }) => [styles.more, styles.sep, pressed && styles.pressed]}>
            <AppText variant="label" color="accent" style={styles.flex}>See all {goals.length} goals</AppText>
            <Icon name="chevronRight" size={16} color={colors.accent} />
          </Pressable>
        )}
      </Card>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    section: { gap: spacing.md },
    flex: { flex: 1, minWidth: 0 },
    warn: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.warningSoft },
    row: { gap: spacing.sm, padding: spacing.lg, minHeight: MIN_TOUCH },
    sep: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
    pressed: { backgroundColor: colors.surfaceAlt },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    tag: { flexShrink: 0, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
    tagText: { fontWeight: '700' },
    track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: radius.pill },
    more: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.lg },
  });
