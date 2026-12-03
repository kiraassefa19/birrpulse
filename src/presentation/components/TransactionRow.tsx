import { incomeColor } from '@/domain/income';
import { memo, ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { spokenAmount } from '@/application/format';
import { accountDigits } from '@/domain/accounts';
import { bucketIcon } from '@/domain/budget';
import { netAmount, Transaction } from '@/domain/transaction';
import { isNeutralRole, TxRole, txRole, txTitle } from '@/application/transaction-labels';
import { useConfig, useLookups } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';
import { Amount } from './Amount';
import { bucketParts, savingOf, spendingOf } from '@/application/splits';
import { splitTag } from '@/application/split-editor';

import { fmtDateTime } from '@/application/dates';
// Kept here for older imports; the wording lives with the other transaction labels.
export { lentTitle, loanTitle } from '@/application/transaction-labels';

const ICONS: Record<TxRole, IconName> = {
  SAVINGS: 'piggy', EQUB_CONTRIBUTION: 'piggy', EQUB_PAYOUT: 'piggy', LOAN: 'undo', LENT: 'undo', OWN: 'swap',
  PAYBACK: 'undo', SALARY: 'briefcase', INCOME: 'arrowDown', EXPENSE: 'arrowUp',
};

interface RowProps {
  tx: Transaction;
  onPress?: (tx: Transaction) => void;
  /** Long-press starts picking several payments. */
  onLongPress?: (tx: Transaction) => void;
  /** While picking, the icon tile becomes a checkbox (same size, so the row does not move) and a tap toggles. */
  selecting?: boolean;
  selected?: boolean;
}

function Row({ tx, onPress, onLongPress, selecting, selected }: RowProps) {
  const { styles, colors, legible, density, scheme } = useThemedStyles(makeStyles);
  const { bucket, incomeType, accountLabel } = useLookups();
  const { equbs, hideAmounts } = useConfig();
  const b = bucket(tx.bucket);
  const it = incomeType(tx.income);
  const role = txRole(tx);
  const equb = role === 'EQUB_CONTRIBUTION' || role === 'EQUB_PAYOUT' ? equbs.find((e) => e.id === tx.equb) : undefined;
  const credit = tx.direction === 'CREDIT';
  const neutral = isNeutralRole(role);
  const isEqub = role === 'EQUB_CONTRIBUTION' || role === 'EQUB_PAYOUT';
  const needsBucket = credit === false && !tx.isInternal && !!onPress;
  // Equb money is savings going out or coming back, so it takes the accent colour rather than income or spending.
  const saving = !tx.isInternal && savingOf(tx) > 0 && spendingOf(tx) === 0;
  const tint = saving ? colors.income : isEqub ? colors.accent : tx.isInternal ? colors.internal : credit ? colors.income : colors.expense;
  const soft = saving ? colors.incomeSoft : isEqub ? colors.accentSoft : tx.isInternal ? colors.internalSoft : credit ? colors.incomeSoft : colors.expenseSoft;
  const fullyPaidBack = credit && (tx.paybackApplied ?? 0) >= tx.amount && tx.amount > 0;
  const amountColor = saving ? colors.income : neutral || fullyPaidBack ? colors.muted : credit ? colors.income : colors.text;
  const digits = accountDigits(tx.counterpartyAccount);
  // An equb row is titled by what it is, so the collector's name moves to the second line.
  const otherSide = [isEqub ? tx.counterparty : undefined, tx.counterpartyBank, digits ? `••${digits}` : undefined].filter(Boolean).join(' ');
  const time = tx.occurredAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const title = txTitle(tx);
  // A shared payment shows its parts in one compact tag instead of a single bucket.
  const parts = tx.direction === 'DEBIT' && !tx.isInternal && tx.splits && tx.splits.length >= 2 ? bucketParts(tx).filter((p) => !!p.bucket) : [];
  const splitLabel = parts.length >= 2 ? splitTag(parts, (id) => bucket(id)?.label) : undefined;
  const noteText = tx.note?.trim();
  const ownTags = tx.tags ?? [];
  const hasTags = ownTags.length > 0 || (tx.repaid ?? 0) > 0 || tx.isSalary || !!it || !!tx.paybackFor || (tx.duplicateCount ?? 1) > 1 || (needsBucket && !b) || !!b || !!splitLabel || isEqub || neutral || saving;

  const spoken = [
    saving ? 'Saved' : isEqub ? title : tx.isInternal ? 'Moved' : credit ? 'Received' : 'Spent',
    hideAmounts ? 'amount hidden' : spokenAmount(credit ? tx.amount : netAmount(tx)),
    isEqub ? equb?.name : title,
    otherSide || undefined,
    saving ? 'saved, not spending' : neutral ? 'not counted as spending or income' : undefined,
    splitLabel ? `split between ${splitLabel}` : b ? `bucket ${b.label}` : needsBucket ? 'no bucket yet' : undefined,
    it ? `income type ${it.label}` : undefined,
    (tx.duplicateCount ?? 1) > 1 ? `${tx.duplicateCount} messages merged into one` : undefined,
    tx.photo ? 'has a receipt photo' : undefined,
    noteText ? `note: ${noteText}` : undefined,
    ownTags.length > 0 ? `tags: ${ownTags.join(', ')}` : undefined,
    fmtDateTime(tx.occurredAt),
    selecting ? (selected ? 'selected' : 'not selected') : undefined,
  ].filter(Boolean).join(', ');

  return (
    <Pressable
      disabled={!onPress}
      onPress={() => onPress?.(tx)}
      onLongPress={onLongPress && !selecting ? () => onLongPress(tx) : undefined}
      accessibilityRole={selecting ? 'checkbox' : onPress ? 'button' : undefined}
      accessibilityState={selecting ? { checked: !!selected } : undefined}
      accessibilityLabel={spoken}
      accessibilityHint={selecting ? 'Selects or unselects this transaction' : onPress ? (onLongPress ? 'Opens options for this transaction. Press and hold to select several.' : 'Opens options for this transaction') : undefined}
      android_ripple={{ color: `${colors.text}14` }}
      style={({ pressed }) => [styles.row, { paddingVertical: Math.round(spacing.md * density), minHeight: Math.round(64 * density) }, selected && { backgroundColor: colors.accentSoft, borderRadius: radius.md }, pressed && styles.pressed]}
    >
      {selecting ? (
        <View style={[styles.tile, styles.box, selected && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
          {selected && <Icon name="check" size={22} color={colors.accentText} strokeWidth={2.8} />}
        </View>
      ) : (
        <View style={[styles.tile, { backgroundColor: soft }]}>
          <Icon name={ICONS[role]} size={20} color={tint} />
        </View>
      )}

      <View style={styles.text}>
        <AppText variant="subtitle" numberOfLines={2}>{title}</AppText>
        <AppText variant="caption" color="muted" numberOfLines={2}>{accountLabel(tx)}{otherSide !== '' ? ` · ${credit ? 'from' : 'to'} ${otherSide}` : ''}</AppText>
        {noteText && (
          <View style={styles.noteLine}>
            <Icon name="message" size={12} color={colors.muted} strokeWidth={2.2} />
            <AppText variant="caption" color="muted" numberOfLines={1} style={styles.noteText}>{noteText}</AppText>
          </View>
        )}
        {hasTags && (
          <View style={styles.chips}>
            {ownTags.slice(0, 2).map((g) => <Tag key={g} color={colors.muted} soft={colors.surfaceAlt}>#{g}</Tag>)}
            {ownTags.length > 2 && <Tag color={colors.muted} soft={colors.surfaceAlt}>+{ownTags.length - 2}</Tag>}
            {saving && <Tag color={colors.income} soft={colors.incomeSoft} icon="piggy">Saved</Tag>}
            {isEqub && <Tag color={colors.accent} soft={colors.accentSoft} icon="piggy">{equb?.name ?? 'equb'}</Tag>}
            {/* Says why the amount is grey: it moved, but it is neither spending nor income. */}
            {neutral && <Tag color={colors.muted} soft={colors.surfaceAlt}>{role === 'EQUB_PAYOUT' ? 'not income' : 'not counted'}</Tag>}
            {(tx.repaid ?? 0) > 0 && <Tag color={colors.income} soft={colors.incomeSoft}><Amount value={tx.repaid ?? 0} size={12} color={colors.income} unit={false} cents={false} /> paid back</Tag>}
            {it ? <Tag color={legible(incomeColor(it.color, scheme === 'dark'))} soft={`${incomeColor(it.color, scheme === 'dark')}26`}>{it.label}</Tag> : tx.isSalary && <Tag color={colors.accent} soft={colors.accentSoft}>salary</Tag>}
            {tx.paybackFor && <Tag color={colors.income} soft={colors.incomeSoft}>payback</Tag>}
            {(tx.duplicateCount ?? 1) > 1 && <Tag color={colors.muted} soft={colors.surfaceAlt}>{tx.duplicateCount} messages merged</Tag>}
            {needsBucket && !b && <Tag color={colors.accent} soft="transparent" dashed icon="plus">add bucket</Tag>}
            {splitLabel ? <Tag color={colors.accent} soft={colors.accentSoft} icon="swap">{splitLabel}</Tag> : b && <Tag color={legible(b.color)} soft={`${b.color}26`} icon={bucketIcon(b)}>{b.label}</Tag>}
          </View>
        )}
      </View>

      <View style={styles.amount}>
        <Amount value={saving ? savingOf(tx) : credit ? tx.amount : -netAmount(tx)} size={16} color={amountColor} sign={!saving} unit={false} fit />
        <View style={styles.timeLine}>
          {tx.photo && <Icon name="camera" size={12} color={colors.muted} strokeWidth={2.2} />}
          <AppText variant="caption" color="muted" tight numberOfLines={1}>{time}</AppText>
        </View>
      </View>
    </Pressable>
  );
}

function Tag({ children, color, soft, dashed, icon }: { children: ReactNode; color: string; soft: string; dashed?: boolean; icon?: IconName }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={[styles.tag, { backgroundColor: soft }, dashed && { borderWidth: 1, borderStyle: 'dashed', borderColor: color }]}>
      {icon && <Icon name={icon} size={12} color={color} strokeWidth={2.4} />}
      <AppText variant="caption" tight numberOfLines={1} color={color} style={styles.tagText}>{children}</AppText>
    </View>
  );
}

export const TransactionRow = memo(Row);

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xs, minHeight: 64 },
    pressed: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md },
    tile: { width: 44, height: 44, borderRadius: radius.md - 2, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    text: { flex: 1, minWidth: 0, gap: 2 },
    box: { backgroundColor: colors.surfaceAlt, borderWidth: 2, borderColor: colors.border },
    noteLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 1 },
    noteText: { flex: 1, minWidth: 0 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2, marginTop: 2 },
    amount: { flexShrink: 0, maxWidth: '36%', alignItems: 'flex-end', gap: 2 },
    timeLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.pill, maxWidth: '100%' },
    tagText: { fontWeight: '700', flexShrink: 1 },
  });
