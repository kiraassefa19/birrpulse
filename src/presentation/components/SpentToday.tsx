import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { spokenAmount } from '@/application/format';
import { moreLabel, spentTodayRows, spentTodaySummary } from '@/application/plan-views';
import { txTitle } from '@/application/transaction-labels';
import { bucketIcon } from '@/domain/budget';
import { Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { useConfig, useLookups } from '../config-context';
import { MIN_TOUCH } from '../layout-rules';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { Amount } from './Amount';

export interface SpentTodayItem {
  tx: Transaction;
  /** The part of the payment that counts as day-to-day spending today. */
  amount: Santim;
}

/** A quiet row under the plan hero: today's payments, folded away until asked for. */
export function SpentToday({ items, total, onPickTransaction }: { items: SpentTodayItem[]; total: Santim; onPickTransaction?: (tx: Transaction) => void }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  const { bucket } = useLookups();
  const [open, setOpen] = useState(false);
  const summary = spentTodaySummary(items.length, total, hideAmounts);
  if (!summary) return null;
  const { shown, more } = spentTodayRows(items.length);

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={summary.spoken}
        accessibilityState={{ expanded: open }}
        accessibilityHint={open ? 'Hides the payments' : 'Shows the payments'}
        android_ripple={{ color: `${colors.text}14` }}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}
      >
        <AppText variant="caption" color="muted" numberOfLines={2} style={styles.flex}>{summary.text} · <Amount value={total} size={12} cents={false} color={colors.text} /></AppText>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={18} color={colors.muted} />
      </Pressable>
      {open && (
        <View>
          {items.slice(0, shown).map(({ tx, amount }) => {
            const b = bucket(tx.bucket);
            const title = txTitle(tx) || 'Payment';
            const time = tx.occurredAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return (
              <Pressable
                key={tx.id}
                onPress={onPickTransaction ? () => onPickTransaction(tx) : undefined}
                disabled={!onPickTransaction}
                accessibilityRole={onPickTransaction ? 'button' : undefined}
                accessibilityLabel={`${title}, ${time}, ${hideAmounts ? 'amount hidden' : spokenAmount(amount)}${b ? `, ${b.label}` : ''}`}
                accessibilityHint={onPickTransaction ? 'Opens the payment details' : undefined}
                android_ripple={{ color: `${colors.text}14` }}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                {b ? <Icon name={bucketIcon(b)} size={16} color={b.color} /> : <Icon name="tag" size={16} color={colors.muted} />}
                <View style={styles.flex}>
                  <AppText variant="label" numberOfLines={1}>{title}</AppText>
                  <AppText variant="caption" color="muted" numberOfLines={1}>{time}{b ? ` · ${b.label}` : ''}</AppText>
                </View>
                <View style={styles.value}><Amount value={amount} size={14} cents={false} unit={false} fit /></View>
              </Pressable>
            );
          })}
          {more > 0 && <AppText variant="caption" color="muted" style={styles.more}>{moreLabel(more)}</AppText>}
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    wrap: { marginTop: spacing.xs },
    flex: { flex: 1, minWidth: 0 },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: MIN_TOUCH, borderRadius: radius.sm },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: MIN_TOUCH, paddingVertical: spacing.xs },
    value: { flexShrink: 0, maxWidth: '40%', alignItems: 'flex-end' },
    more: { paddingVertical: spacing.sm },
    pressed: { opacity: 0.7 },
  });
