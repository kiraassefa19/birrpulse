import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { BucketStatus } from '@/application/analytics/analytics-service';
import { spokenAmount } from '@/application/format';
import { bucketState, dailyRoom } from '@/application/bucket-state';
import { useConfig } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { Amount } from './Amount';

const STATE_LABEL = { ON_TRACK: 'On track', FAST: 'Spending fast', CLOSE: 'Getting close', OVER: 'Over budget', SAVING: 'Saved so far', UNPAID: 'Not paid yet', PART_PAID: 'Part paid', PAID: 'Paid' } as const;
const STATE_ICON = { ON_TRACK: 'check', FAST: 'clock', CLOSE: 'clock', OVER: 'alert', SAVING: 'piggy', UNPAID: 'calendar', PART_PAID: 'clock', PAID: 'check' } as const;

interface Props {
  bucket: BucketStatus;
  onPress?: () => void;
  /** How much of the budget period has passed, 0 to 1; draws a mark on the bar for where spending would be at an even pace. */
  elapsed?: number;
  /** Days left in the period, to say how much the bucket can take each day. */
  daysLeft?: number;
  /** Offered when the bucket is over: move money in from a bucket that has room. */
  onCover?: () => void;
}

export function BucketCard({ bucket, onPress, elapsed, daysLeft, onCover }: Props) {
  const { styles, colors, legible } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  const say = (v: number) => (hideAmounts ? 'amount hidden' : spokenAmount(v));
  const used = bucket.spent + bucket.saved;
  const ratio = bucket.allocated > 0 ? used / bucket.allocated : 0;
  const pct = Math.min(ratio, 1);
  const barColor = bucket.overspent ? colors.expense : bucket.color;
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;
    // People who turn animations off get the final value straight away.
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (cancelled) return;
      if (reduce) progress.setValue(pct);
      else Animated.timing(progress, { toValue: pct, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    });
    return () => {
      cancelled = true;
    };
  }, [pct, progress]);

  const percentLabel = `${Math.round(ratio * 100)}%`;
  const state = bucketState(bucket, elapsed);
  const stateColor = state === 'OVER' ? colors.expense : state === 'CLOSE' || state === 'FAST' ? colors.warning : colors.muted;
  const room = daysLeft !== undefined ? dailyRoom(bucket, daysLeft) : null;
  const toPay = bucket.fixed && !bucket.overspent && state !== 'PAID';
  const spoken = `${bucket.label}. ${STATE_LABEL[state]}. ${percentLabel} of the limit used. ${bucket.fixed ? 'Paid' : 'Spent'} ${say(used)} of ${say(bucket.allocated)}${bucket.carried > 0 ? `, including ${say(bucket.carried)} carried over` : ''}. ${bucket.overspent ? 'Over budget.' : `${say(Math.max(bucket.remaining, 0))} ${toPay ? 'still to pay' : 'left'}.`}`;
  return (
    <View accessible={!onPress} accessibilityLabel={onPress ? undefined : spoken}>
      <Card padding="md" style={styles.card} onPress={onPress} accessibilityLabel={spoken} accessibilityHint="Shows this bucket's payments">
        <View style={styles.head}>
          <View style={[styles.iconTile, { backgroundColor: `${bucket.color}26` }]}>
            <Icon name={bucket.icon} size={16} color={legible(bucket.color)} strokeWidth={2.2} />
          </View>
          <AppText variant="subtitle" numberOfLines={1} style={styles.name}>{bucket.label}</AppText>
          <View style={[styles.pct, { backgroundColor: bucket.overspent ? colors.expenseSoft : `${bucket.color}26` }]}>
            <AppText variant="caption" tight color={bucket.overspent ? colors.expense : legible(bucket.color)} style={styles.pctText}>{percentLabel}</AppText>
          </View>
        </View>

        <View style={styles.track}>
          {state !== 'SAVING' && <View style={styles.limitMark} />}
          {state !== 'SAVING' && !bucket.fixed && elapsed !== undefined && elapsed > 0 && elapsed < 1 && <View style={[styles.paceMark, { left: `${Math.round(elapsed * 100)}%` }]} />}
          <Animated.View style={[styles.fill, { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), backgroundColor: barColor }]} />
        </View>

        <View style={styles.amounts}>
          <Amount value={used} size={16} fit />
          <AppText variant="caption" color="muted" numberOfLines={1} style={styles.of}>of </AppText>
          <Amount value={bucket.allocated} size={13} color={colors.muted} fit />
        </View>

        <View style={styles.foot}>
          <AppText variant="caption" color={bucket.overspent ? colors.expense : 'muted'} numberOfLines={2} style={styles.footText}>
            {bucket.overspent ? 'Over by ' : toPay ? 'To pay: ' : 'Left: '}
            <Amount value={Math.abs(bucket.remaining)} size={12} color={bucket.overspent ? colors.expense : colors.muted} />
            {room !== null ? <>  ·  <Amount value={room} size={12} color={colors.muted} /> a day</> : null}
            {bucket.saved > 0 ? '  ·  includes savings moved in' : ''}
            {bucket.carried > 0 ? <>  ·  <Amount value={bucket.carried} size={12} color={colors.muted} /> carried over</> : null}
            {bucket.moved !== 0 ? <>  ·  <Amount value={Math.abs(bucket.moved)} size={12} color={colors.muted} /> moved {bucket.moved > 0 ? 'in' : 'out'}</> : null}
          </AppText>
          <View style={styles.state}>
            <Icon name={STATE_ICON[state]} size={13} color={stateColor} />
            <AppText variant="caption" tight numberOfLines={1} style={{ color: stateColor, fontWeight: '700' }}>{STATE_LABEL[state]}</AppText>
          </View>
        </View>
        {bucket.overspent && onCover && <Button title="Cover from another bucket" icon="swap" variant="secondary" onPress={onCover} />}
      </Card>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    card: { gap: spacing.sm + 2 },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    iconTile: { width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    name: { flex: 1, minWidth: 0 },
    pct: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, flexShrink: 0 },
    pctText: { fontWeight: '800' },
    track: { height: 10, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: radius.pill },
    limitMark: { position: 'absolute', left: '80%', top: 0, bottom: 0, width: 2, backgroundColor: colors.surface, zIndex: 1 },
    paceMark: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: colors.text, opacity: 0.55, zIndex: 1 },
    foot: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    footText: { flex: 1, minWidth: 0 },
    state: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
    amounts: { flexDirection: 'row', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' },
    of: { flexShrink: 0 },
  });
