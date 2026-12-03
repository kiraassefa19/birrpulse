import { StyleSheet, View } from 'react-native';
import { BillOccurrence, dueLabel as dueText } from '@/application/bills';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { Amount } from './Amount';

export { dueLabel as dueText } from '@/application/bills';

/** Bills that are paid this month or still to come before the next payday, with their state. */
export function UpcomingBills({ occurrences, reserved }: { occurrences: readonly BillOccurrence[]; reserved: number }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  if (occurrences.length === 0) return null;
  const tone = (o: BillOccurrence) => (o.state === 'PAID' ? colors.income : o.state === 'OVERDUE' ? colors.expense : o.state === 'DUE' ? colors.warning : colors.muted);
  return (
    <Card>
      <View style={styles.stack}>
        <View style={styles.head}>
          <AppText variant="subtitle" numberOfLines={1} accessibilityRole="header" style={styles.flex}>Upcoming bills</AppText>
          {reserved > 0 && <AppText variant="caption" color="muted" numberOfLines={1}><Amount value={reserved} size={12} color={colors.muted} /> set aside</AppText>}
        </View>
        {occurrences.slice(0, 6).map((o) => (
          <View key={`${o.bill.id}-${o.start.getTime()}`} style={styles.row} accessible accessibilityLabel={`${o.bill.name}, ${dueText(o)}`}>
            <View style={[styles.tile, { backgroundColor: colors.surfaceAlt }]}>
              <Icon name={o.state === 'PAID' ? 'check' : o.state === 'OVERDUE' ? 'alert' : 'calendar'} size={18} color={tone(o)} />
            </View>
            <View style={styles.text}>
              <AppText variant="subtitle" numberOfLines={1}>{o.bill.name}</AppText>
              <AppText variant="caption" numberOfLines={1} style={{ color: tone(o) }}>{dueText(o)}</AppText>
            </View>
            <View style={styles.amount}><Amount value={-o.bill.amount} size={15} color={o.state === 'PAID' ? colors.muted : colors.text} fit /></View>
          </View>
        ))}
      </View>
    </Card>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    flex: { flex: 1, minWidth: 0 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
    tile: { width: 36, height: 36, borderRadius: radius.md - 4, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    text: { flex: 1, minWidth: 0, gap: 1 },
    amount: { flexShrink: 0, maxWidth: '40%', alignItems: 'flex-end' },
  });
