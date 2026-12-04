import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { explainTransaction } from '@/application/assistant/explain-transaction';
import { Point } from '@/application/assistant/types';
import { Transaction } from '@/domain/transaction';
import { useConfig } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';

interface Props {
  tx: Transaction;
  bucketLabel: (id: string) => string | undefined;
  isManualBucket: (tx: Transaction) => boolean;
}

const TONE_ICON: Record<Point['tone'], IconName> = { good: 'check', warn: 'alert', info: 'info' };

/** "Explain this": a collapsed section that says, on the device and in plain words, how the message was read and counted. */
export function TransactionExplain({ tx, bucketLabel, isManualBucket }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  const [open, setOpen] = useState(false);
  const explanation = useMemo(() => (open && !hideAmounts ? explainTransaction(tx, { bucketLabel, isManualBucket }) : null), [open, hideAmounts, tx, bucketLabel, isManualBucket]);
  const toneColor = (tone: Point['tone']) => (tone === 'good' ? colors.income : tone === 'warn' ? colors.warning : colors.muted);

  return (
    <View style={styles.box}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel="Explain this, how BirrPulse read this message"
        android_ripple={{ color: `${colors.text}14` }}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        <View style={styles.tile}>
          <Icon name="sparkle" size={18} color={colors.accent} />
        </View>
        <View style={styles.text}>
          <AppText variant="subtitle" numberOfLines={1}>Explain this</AppText>
          <AppText variant="caption" color="muted" numberOfLines={2}>How BirrPulse read this message</AppText>
        </View>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={18} color={colors.muted} />
      </Pressable>
      {open && hideAmounts && (
        <AppText variant="caption" color="muted" style={styles.hidden}>Amounts are hidden. Turn off hiding to see the explanation.</AppText>
      )}
      {explanation && (
        <View style={styles.points} accessibilityLiveRegion="polite">
          {explanation.points.map((p, i) => (
            <View key={`${i}-${p.text}`} style={styles.point}>
              <Icon name={TONE_ICON[p.tone]} size={16} color={toneColor(p.tone)} strokeWidth={2.2} />
              <AppText variant="caption" style={styles.pointText}>{p.text}</AppText>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    box: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
    pressed: { opacity: 0.9 },
    tile: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    text: { flex: 1, minWidth: 0, gap: 2 },
    points: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
    point: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    pointText: { flex: 1, minWidth: 0 },
    hidden: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  });
