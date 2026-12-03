import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { EqubStatus } from '@/application/equb';
import { equbDueLabel, EqubLinePart, equbPayoutLine, equbRoundLabel, equbTone, joinLine, sortEqubsByUrgency } from '@/application/equb-view';
import { spokenAmount } from '@/application/format';
import { Santim } from '@/domain/money';
import { useConfig } from '../config-context';
import { MIN_TOUCH } from '../layout-rules';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { SectionHeader } from '../ui/SectionHeader';
import { Amount } from './Amount';

/** Rows shown before the rest fold behind "See all"; most people are in one or two equbs. */
const SHOWN = 3;

interface Props {
  statuses: readonly EqubStatus[];
  /** Equb contributions still due before the plan ends, shown next to the title. */
  dueThisCycle?: Santim;
  /** Opens Settings → Equb, where equbs are added, edited and marked paid. */
  onOpen: () => void;
  now?: Date;
}

/**
 * The user's equbs on Home, most urgent first: the round the group is on, how many rounds are paid, the next
 * contribution and when it is due, and where the user's own turn at the pot stands. Draws nothing without equbs.
 */
export function EqubCard({ statuses, dueThisCycle = 0, onOpen, now = new Date() }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  if (statuses.length === 0) return null;
  const sorted = sortEqubsByUrgency(statuses);
  const shown = sorted.slice(0, SHOWN);
  const spoken = (s: Santim) => (hideAmounts ? 'amount hidden' : spokenAmount(s));

  return (
    <View style={styles.section}>
      <SectionHeader title="Equb" action={{ label: 'Manage', onPress: onOpen }} />
      {dueThisCycle > 0 && (
        <AppText variant="caption" color="muted" numberOfLines={2}>
          <Amount value={dueThisCycle} size={12} color={colors.text} /> to put into your equbs before payday. This is saving, not spending.
        </AppText>
      )}
      <Card padding="none">
        {shown.map((s, i) => {
          const tone = equbTone(s);
          const tint = tone === 'bad' ? colors.expense : tone === 'warn' ? colors.warning : tone === 'done' ? colors.income : colors.muted;
          const round = equbRoundLabel(s, now);
          const due = equbDueLabel(s, now);
          const payout = equbPayoutLine(s, now);
          const pct = s.equb.members > 0 ? Math.min(s.paidCount / s.equb.members, 1) : 0;
          const label = [s.equb.name, round, `${s.paidCount} of ${s.equb.members} paid`, s.next ? `next ${spoken(s.equb.amount)}, ${due}` : due, joinLine(payout, spoken)].join('. ');
          return (
            <Pressable
              key={s.equb.id}
              onPress={onOpen}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint="Opens your equbs in Settings"
              android_ripple={{ color: `${colors.text}14` }}
              style={({ pressed }) => [styles.row, i > 0 && styles.sep, pressed && styles.pressed]}
            >
              <View style={styles.head}>
                <View style={[styles.tile, { backgroundColor: tone === 'bad' ? colors.expenseSoft : tone === 'warn' ? colors.warningSoft : colors.accentSoft }]}>
                  <Icon name={tone === 'bad' ? 'alert' : tone === 'done' ? 'check' : 'piggy'} size={18} color={tone === 'bad' ? colors.expense : tone === 'warn' ? colors.warning : colors.accent} />
                </View>
                <View style={styles.text}>
                  <AppText variant="subtitle" numberOfLines={1}>{s.equb.name}</AppText>
                  <AppText variant="caption" color="muted" numberOfLines={1}>{round}</AppText>
                </View>
                {s.next && (
                  <View style={styles.next}>
                    <Amount value={s.equb.amount} size={15} cents={false} fit />
                    <AppText variant="caption" numberOfLines={1} style={[styles.due, { color: tint }]}>{due}</AppText>
                  </View>
                )}
                {!s.next && <AppText variant="caption" numberOfLines={1} style={[styles.due, { color: tint }]}>{due}</AppText>}
              </View>

              <View style={styles.progressRow}>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: s.lateCount > 0 ? colors.expense : colors.accent }]} />
                </View>
                <AppText variant="caption" color="muted" tight numberOfLines={1} style={styles.count}>{s.paidCount}/{s.equb.members} paid</AppText>
              </View>

              <View style={styles.payout}>
                <Icon name={s.payout.state === 'RECEIVED' ? 'check' : s.payout.state === 'EXPECTED' ? 'calendar' : 'clock'} size={14} color={s.payout.state === 'UNKNOWN' ? colors.muted : colors.accent} />
                <AppText variant="caption" color="muted" numberOfLines={2} style={styles.flex}>
                  <Line parts={payout} />
                </AppText>
              </View>
            </Pressable>
          );
        })}
        {sorted.length > SHOWN && (
          <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`See all ${sorted.length} equbs`} android_ripple={{ color: `${colors.text}14` }} style={({ pressed }) => [styles.more, styles.sep, pressed && styles.pressed]}>
            <AppText variant="label" color="accent" style={styles.flex}>See all {sorted.length} equbs</AppText>
            <Icon name="chevronRight" size={16} color={colors.accent} />
          </Pressable>
        )}
      </Card>
    </View>
  );
}

/** Text with amounts in it; each amount goes through Amount so "hide amounts" masks it. */
function Line({ parts }: { parts: readonly EqubLinePart[] }) {
  const { colors } = useThemedStyles(makeStyles);
  return (
    <>
      {parts.map((p, i) => (typeof p === 'string' ? <Fragment key={i}>{p}</Fragment> : <Amount key={i} value={p.amount} size={12} cents={false} color={colors.text} />))}
    </>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    section: { gap: spacing.md },
    row: { gap: spacing.sm, padding: spacing.lg, minHeight: MIN_TOUCH },
    sep: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
    pressed: { backgroundColor: colors.surfaceAlt },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    tile: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    text: { flex: 1, minWidth: 0, gap: 1 },
    next: { flexShrink: 0, maxWidth: '45%', alignItems: 'flex-end', gap: 1 },
    due: { fontWeight: '700', textAlign: 'right' },
    progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    track: { flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: radius.pill },
    count: { flexShrink: 0 },
    payout: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    flex: { flex: 1, minWidth: 0 },
    more: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.lg },
  });
