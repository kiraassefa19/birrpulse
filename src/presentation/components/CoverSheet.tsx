import { StyleSheet, View } from 'react-native';
import { BucketStatus } from '@/application/analytics/analytics-service';
import { CoverOption, coverOptions } from '@/application/bucket-moves';
import { BucketMove } from '@/domain/budget';
import { formatEtb } from '@/domain/money';
import { useConfig } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Group, ListRow } from '../ui/ListRow';
import { Sheet } from '../ui/Sheet';
import { Amount } from './Amount';

interface Props {
  /** The overspent bucket being covered, or null when the sheet is closed. */
  bucket: BucketStatus | null;
  buckets: readonly BucketStatus[];
  /** Moves already made this period, so they can be undone here. */
  moves: readonly BucketMove[];
  onMove: (option: CoverOption) => void;
  onUndo: (move: BucketMove) => void;
  onClose: () => void;
}

/**
 * Covering an overspent bucket from one with room this period, like moving cash between envelopes. Only this period's
 * limits change; the plan itself stays as set in Settings.
 */
export function CoverSheet({ bucket, buckets, moves, onMove, onUndo, onClose }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  const money = (v: number) => (hideAmounts ? '•••• ETB' : formatEtb(v));
  const options = bucket ? coverOptions(buckets, bucket.id) : [];
  const label = (id: string) => buckets.find((b) => b.id === id)?.label ?? id;
  const mine = bucket ? moves.filter((m) => m.to === bucket.id || m.from === bucket.id) : [];
  const over = bucket ? Math.max(0, bucket.spent - bucket.allocated) : 0;

  return (
    <Sheet visible={!!bucket} onClose={onClose} title={bucket ? `Cover ${bucket.label}` : ''}>
      {bucket && (
        <View style={styles.stack}>
          <AppText variant="body" color="muted">
            {over > 0 ? <>Over by <Amount value={over} size={15} color={colors.expense} />. Take it from a bucket with room this period:</> : `${bucket.label} is back within its limit.`}
          </AppText>
          {over > 0 && options.length === 0 && <AppText variant="caption" color="muted">No bucket has room left this period. The overspend comes out of your day-to-day money.</AppText>}
          {over > 0 && options.length > 0 && (
            <Group>
              {options.map((o) => (
                <ListRow
                  key={o.from}
                  icon="swap"
                  title={o.label}
                  subtitle={`Has ${money(o.room)} room this period`}
                  trailing={<View style={styles.take}><AppText variant="caption" color="accent" tight>Move</AppText><Amount value={o.amount} size={14} color={colors.accent} /></View>}
                  onPress={() => onMove(o)}
                  accessibilityHint={`Moves ${money(o.amount)} from ${o.label} to ${bucket.label}`}
                />
              ))}
            </Group>
          )}
          {mine.length > 0 && (
            <View style={styles.moves}>
              <AppText variant="label" color="muted">Moved this period</AppText>
              {mine.map((m) => (
                <View key={m.id} style={styles.move}>
                  <AppText variant="caption" style={styles.moveText} numberOfLines={2}>
                    <Amount value={m.amount} size={12} /> from {label(m.from)} to {label(m.to)}
                  </AppText>
                  <Button title="Undo" variant="ghost" onPress={() => onUndo(m)} />
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.lg },
    take: { alignItems: 'flex-end', gap: 2 },
    moves: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
    move: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    moveText: { flex: 1, minWidth: 0 },
  });
