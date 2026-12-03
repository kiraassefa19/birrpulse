import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { paybackOffsetDays } from '@/application/paybacks';
import { netAmount, Transaction } from '@/domain/transaction';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { OptionRow } from '../ui/OptionRow';
import { Sheet } from '../ui/Sheet';
import { Amount } from './Amount';

import { fmtDate } from '@/application/dates';
interface Props {
  title: string;
  hint: string;
  /** The payment being matched; each choice says how many days before or after it happened. */
  reference: Transaction;
  candidates: Transaction[];
  /** Searches a wider range of days; shown only when given. */
  onLookFurther?: () => void;
  initialSelected: string[];
  /** Pick exactly one (a payback's expense) or several (everyone who paid you back). */
  multi: boolean;
  onSave: (selected: string[]) => void;
  onCancel: () => void;
}

const nameOf = (t: Transaction) => t.counterparty ?? (t.kind === 'AIRTIME' ? 'Airtime' : t.direction === 'CREDIT' ? 'Money received' : 'Payment');

/** How the choice relates in time to the payment being matched: "3 days earlier", "same day", "5 days later". */
function when(reference: Transaction, other: Transaction): string {
  const days = reference.direction === 'DEBIT' ? paybackOffsetDays(reference, other) : paybackOffsetDays(other, reference) * -1;
  if (days === 0) return 'same day';
  const n = Math.abs(days);
  return `${n} day${n === 1 ? '' : 's'} ${days < 0 ? 'earlier' : 'later'}`;
}

export function PaybackPicker({ title, hint, reference, onLookFurther, candidates, initialSelected, multi, onSave, onCancel }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [selected, setSelected] = useState<string[]>(initialSelected);
  // For an expense, what the ticked paybacks bring its cost down to, so the effect is seen before saving.
  const expense = reference.direction === 'DEBIT';
  const cost = reference.amount + (reference.fee ?? 0);
  const back = candidates.filter((c) => selected.includes(c.id)).reduce((s, c) => s + netAmount({ ...c, paybackApplied: c.paybackFor === reference.id ? 0 : c.paybackApplied }), 0);
  useEffect(() => setSelected(initialSelected), [initialSelected.join('|')]);

  const toggle = (id: string) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : multi ? [...cur, id] : [id]));

  return (
    <Sheet
      visible
      onClose={onCancel}
      title={title}
      footer={
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 2 }}><Button title="Cancel" variant="ghost" onPress={onCancel} /></View>
          <View style={{ flex: 3 }}><Button title="Save" onPress={() => onSave(selected)} /></View>
        </View>
      }
    >
      <View style={styles.reference} accessible accessibilityLabel={`${expense ? 'Expense' : 'Money received'}: ${nameOf(reference)}, ${fmtDate(reference.occurredAt, { day: 'numeric', month: 'long' })}`}>
        <View style={styles.referenceText}>
          <AppText variant="caption" color="muted" numberOfLines={1}>{expense ? 'Expense' : 'Money received'} · {fmtDate(reference.occurredAt, { day: 'numeric', month: 'short' })}</AppText>
          <AppText variant="subtitle" numberOfLines={2}>{nameOf(reference)}</AppText>
        </View>
        <Amount value={expense ? -cost : reference.amount} size={16} color={expense ? colors.text : colors.income} sign fit />
      </View>
      <AppText variant="body" color="muted">{hint}</AppText>
      {candidates.length === 0 && <AppText variant="body" color="muted" align="center">Nothing suitable close to this date.</AppText>}
      <View style={{ gap: 8 }}>
        {candidates.map((c) => (
          <OptionRow
            key={c.id}
            title={nameOf(c)}
            subtitle={`${fmtDate(c.occurredAt, { day: 'numeric', month: 'short' })} · ${when(reference, c)}`}
            selected={selected.includes(c.id)}
            mark="box"
            onPress={() => toggle(c.id)}
            trailing={<Amount value={c.direction === 'CREDIT' ? c.amount : -c.amount} size={14} color={c.direction === 'CREDIT' ? colors.income : colors.text} sign fit />}
          />
        ))}
      </View>
      {expense && multi && selected.length > 0 && (
        <View style={styles.summary} accessibilityLiveRegion="polite">
          <AppText variant="caption" color="muted" style={styles.referenceText}>{selected.length} selected · your share becomes</AppText>
          <Amount value={Math.max(cost - back, 0)} size={15} fit />
        </View>
      )}
      {onLookFurther && <Button title="Look further back and ahead" icon="clock" variant="secondary" onPress={onLookFurther} />}
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    reference: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md },
    referenceText: { flex: 1, minWidth: 0 },
    summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xs },
  });
