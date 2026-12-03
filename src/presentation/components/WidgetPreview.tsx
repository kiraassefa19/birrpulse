import { StyleSheet, View } from 'react-native';
import { WIDGET_COLORS as W, WidgetData } from '@/application/widget-data';
import { radius, spacing } from '../theme';
import { AppText } from '../ui/AppText';
import { BankTile } from './BankTile';

export type WidgetKind = 'BALANCES' | 'TOTAL' | 'TODAY' | 'BUCKETS' | 'BILLS';

export const WIDGET_KINDS: ReadonlyArray<{ key: WidgetKind; label: string; about: string }> = [
  { key: 'BALANCES', label: 'Balances', about: 'Each account with its logo or tile (4×2)' },
  { key: 'TOTAL', label: 'Total', about: 'All balances added up (2×1)' },
  { key: 'TODAY', label: 'Today', about: 'Safe to spend today and the plan so far (4×2)' },
  { key: 'BUCKETS', label: 'Buckets', about: 'Each budget bucket and how much is used (4×2)' },
  { key: 'BILLS', label: 'Bills', about: 'Bills still to pay (4×2)' },
];

const MASK = '••••';

/**
 * A picture of a home-screen widget as it would look right now, drawn from the same data the real widget reads. The
 * widgets are always dark, so this is too, whatever the app's theme.
 */
export function WidgetPreview({ kind, data }: { kind: WidgetKind; data: WidgetData }) {
  const masked = data.hidden;
  const show = (value: string) => (masked ? MASK : value);
  const accessibility = `${WIDGET_KINDS.find((k) => k.key === kind)!.label} widget preview`;

  return (
    <View style={[styles.card, kind === 'TOTAL' && styles.small]} accessible accessibilityLabel={accessibility}>
      {kind === 'TOTAL' && (
        <>
          <AppText variant="caption" color={W.muted} tight>Total balance</AppText>
          <AppText variant="title" color={W.text} numberOfLines={1}>{show(data.total)}</AppText>
        </>
      )}

      {kind === 'BALANCES' && (
        <>
          <AppText variant="caption" color={W.muted}>{data.title}</AppText>
          <AppText variant="headline" color={W.text} numberOfLines={1}>{show(data.total)}</AppText>
          {data.banks.map((b, i) => (
            <View key={`${b.name}-${i}`} style={styles.row}>
              <BankTile providerId={b.provider} kind={b.kind} accountName={b.name} size={26} />
              <AppText variant="label" color={W.text} numberOfLines={1} style={styles.grow}>{b.name}</AppText>
              <AppText variant="label" color={W.text} tight>{show(b.balance + (b.stale ? ' ·' : ''))}</AppText>
            </View>
          ))}
          {data.banks.length === 0 && <AppText variant="caption" color={W.muted}>No banks to show. Choose them below.</AppText>}
          {data.more > 0 && <AppText variant="caption" color={W.muted}>+ {data.more} more</AppText>}
        </>
      )}

      {kind === 'TODAY' && (
        <>
          <AppText variant="caption" color={W.muted}>Safe to spend today</AppText>
          {data.today ? (
            <>
              <AppText variant="display" color={data.today.over ? W.red : W.text} numberOfLines={1}>{show(data.today.safe)}</AppText>
              <Bar pct={data.today.usedPct} over={data.today.over} />
              <AppText variant="label" color={W.text}>{masked ? `Daily allowance ${MASK}` : data.today.allowance}</AppText>
              <AppText variant="caption" color={W.muted}>{data.today.caption}</AppText>
            </>
          ) : (
            <AppText variant="caption" color={W.muted}>Add your salary to see your daily plan.</AppText>
          )}
        </>
      )}

      {kind === 'BUCKETS' && (
        <>
          <AppText variant="caption" color={W.muted}>Budget buckets</AppText>
          {data.buckets.map((b) => (
            <View key={b.label} style={styles.block}>
              <View style={styles.row}>
                <AppText variant="label" color={W.text} numberOfLines={1} style={styles.grow}>{b.label}</AppText>
                <AppText variant="caption" color={W.muted} tight>{masked ? MASK : `${b.spent} / ${b.limit}`}</AppText>
              </View>
              <Bar pct={b.pct} over={b.over} />
            </View>
          ))}
          {data.buckets.length === 0 && <AppText variant="caption" color={W.muted}>Buckets appear once your income is known.</AppText>}
        </>
      )}

      {kind === 'BILLS' && (
        <>
          <AppText variant="caption" color={W.muted}>Bills to pay</AppText>
          {data.bills.map((b) => (
            <View key={b.name} style={styles.row}>
              <View style={styles.grow}>
                <AppText variant="label" color={W.text} numberOfLines={1}>{b.name}</AppText>
                <AppText variant="caption" color={b.state === 'OVERDUE' ? W.red : b.state === 'DUE' ? W.amber : W.muted} numberOfLines={1}>{b.due}</AppText>
              </View>
              <AppText variant="label" color={W.text} tight>{show(b.amount)}</AppText>
            </View>
          ))}
          {data.bills.length === 0 && <AppText variant="caption" color={W.muted}>Nothing to pay right now.</AppText>}
        </>
      )}
    </View>
  );
}

function Bar({ pct, over }: { pct: number; over: boolean }) {
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${Math.min(100, Math.max(pct, 2))}%`, backgroundColor: over ? W.red : W.green }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: W.background, borderColor: W.border, borderWidth: 1, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.sm },
  small: { alignSelf: 'flex-start', minWidth: 170 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1, minWidth: 0 },
  block: { gap: 4 },
  track: { height: 6, borderRadius: 3, backgroundColor: W.track, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
});
