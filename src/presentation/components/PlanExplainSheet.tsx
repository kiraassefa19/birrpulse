import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { explainSafeToSpend } from '@/application/assistant/explain-plan';
import { BudgetPlan } from '@/application/pay-cycle';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';
import { Sheet } from '../ui/Sheet';
import { Transaction } from '@/domain/transaction';
import { Amount } from './Amount';
import { TransactionRow } from './TransactionRow';

/** "How is this worked out?": the safe-to-spend sum, line by line, with the user's own numbers. */
const STATE: Record<string, string> = { PAID: 'Paid', PART: 'Part paid', DUE: 'Due', LATE: 'Late', UPCOMING: 'Still to pay' };

export function PlanExplainSheet({ visible, onClose, plan, onPickTx }: { visible: boolean; onClose: () => void; plan: BudgetPlan; onPickTx?: (tx: Transaction) => void }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const e = useMemo(() => explainSafeToSpend(plan), [plan]);
  const look = (tone: 'good' | 'warn' | 'info'): { icon: IconName; tint: string } =>
    tone === 'good' ? { icon: 'check', tint: colors.income } : tone === 'warn' ? { icon: 'alert', tint: colors.warning } : { icon: 'info', tint: colors.muted };

  return (
    <Sheet visible={visible} onClose={onClose} title="How this is worked out">
      <AppText variant="subtitle">{e.headline}</AppText>
      <AppText variant="caption" color="muted">{e.period}</AppText>
      <Card>
        <View style={styles.rows}>
          {e.steps.map((s, i) => {
            const result = s.kind === 'result';
            const color = s.kind === 'in' ? colors.income : s.kind === 'out' ? colors.expense : colors.text;
            return (
              <View key={i} style={[styles.row, result && styles.result]}>
                <View style={styles.label}>
                  <AppText variant={result ? 'label' : 'body'} style={result ? styles.bold : undefined}>{s.kind === 'out' ? 'Minus ' : s.kind === 'in' ? '' : '= '}{s.label}</AppText>
                  {s.note && <AppText variant="caption" color="muted">{s.note}</AppText>}
                </View>
                <Amount value={s.kind === 'out' ? -Math.abs(s.amount) : s.amount} size={result ? 16 : 14} cents={false} color={color} />
              </View>
            );
          })}
        </View>
      </Card>
      {e.fixed.length > 0 && (
        <View style={styles.section}>
          <AppText variant="overline" color="muted">Inside your fixed costs</AppText>
          <Card>
            <View style={styles.rows}>
              {e.fixed.map((f, i) => (
                <View key={`${f.name}-${i}`} style={styles.row}>
                  <View style={styles.label}>
                    <AppText variant="body" numberOfLines={1}>{f.name}</AppText>
                    <AppText variant="caption" color={f.state === 'LATE' ? 'expense' : 'muted'}>{STATE[f.state]}{f.note ? ` · ${f.note}` : ''}</AppText>
                  </View>
                  <Amount value={f.amount} size={14} cents={false} color={f.state === 'PAID' ? colors.muted : colors.text} />
                </View>
              ))}
            </View>
          </Card>
        </View>
      )}
      {e.bigPayments.length > 0 && (
        <View style={styles.section}>
          <AppText variant="overline" color="muted">Biggest everyday payments</AppText>
          <AppText variant="caption" color="muted">If one of these repeats every month, open it and mark it as a monthly payment. It then moves out of your daily money.</AppText>
          {e.bigPayments.map((b) => (
            <TransactionRow key={b.tx.id} tx={b.tx} onPress={onPickTx ? (t) => { onClose(); onPickTx(t); } : undefined} />
          ))}
        </View>
      )}
      {e.points.map((p, i) => {
        const l = look(p.tone);
        return (
          <View key={i} style={styles.point}>
            <View style={styles.pointIcon}><Icon name={l.icon} size={16} color={l.tint} strokeWidth={2.2} /></View>
            <AppText variant="body" style={styles.flex}>{p.text}</AppText>
          </View>
        );
      })}
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    rows: { gap: spacing.md },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    result: { paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
    label: { flex: 1, minWidth: 0, gap: 2 },
    bold: { fontWeight: '700' },
    flex: { flex: 1, minWidth: 0 },
    section: { gap: spacing.sm },
    point: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    pointIcon: { width: 24, height: 24, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  });
