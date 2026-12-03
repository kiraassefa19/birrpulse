import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { canAfford, Forecast } from '@/application/forecast';
import { dayLabel } from '@/application/home-extras';
import { BudgetPlan } from '@/application/pay-cycle';
import { parseBirrInput } from '@/domain/money';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';
import { Sheet } from '../ui/Sheet';
import { TextField } from '../ui/TextField';
import { Amount } from './Amount';

interface Props {
  visible: boolean;
  onClose: () => void;
  plan: BudgetPlan;
  /** Without a forecast the answer uses the plan alone. */
  forecast?: Forecast;
  now?: Date;
}

/** "Can I afford 1,500 ETB?": type an amount and see yes, tight or no, with what it does to today and to the rest of the period. */
export function AffordSheet({ visible, onClose, plan, forecast, now = new Date() }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [text, setText] = useState('');
  const amount = parseBirrInput(text);
  const answer = useMemo(() => (amount !== null && amount > 0 ? canAfford(plan, amount, forecast) : null), [plan, amount, forecast]);
  const close = () => { setText(''); onClose(); };

  const look: Record<'YES' | 'TIGHT' | 'NO', { label: string; icon: IconName; tint: string; soft: string }> = {
    YES: { label: 'Yes, you can', icon: 'check', tint: colors.income, soft: colors.incomeSoft },
    TIGHT: { label: 'Tight', icon: 'alert', tint: colors.warning, soft: colors.warningSoft },
    NO: { label: 'Not now', icon: 'close', tint: colors.expense, soft: colors.expenseSoft },
  };
  const v = answer ? look[answer.verdict] : null;

  return (
    <Sheet visible={visible} onClose={close} title="Can I afford…?">
      <View style={styles.stack}>
        <TextField label="Amount" value={text} onChangeText={(t) => setText(t.replace(/[^0-9.,]/g, '').slice(0, 12))} keyboardType="decimal-pad" inputMode="decimal" placeholder="0.00" suffix="ETB" autoFocus error={text !== '' && amount === null ? 'Enter an amount like 1500 or 850.50' : undefined} />

        {!answer || !v ? (
          <AppText variant="body" color="muted">Type what you want to spend to see what it does to today and to the rest of the {plan.cycle.source === 'SALARY' ? 'pay cycle' : 'month'}.</AppText>
        ) : (
          <View style={styles.stack} accessibilityLiveRegion="polite">
            <View style={[styles.verdict, { backgroundColor: v.soft, borderColor: `${v.tint}55` }]}>
              <Icon name={v.icon} size={24} color={v.tint} strokeWidth={2.4} />
              <View style={styles.flex}>
                <AppText variant="subtitle" numberOfLines={2} style={{ color: v.tint }}>{v.label}</AppText>
                <AppText variant="label" numberOfLines={4}>{answer.reason}</AppText>
              </View>
            </View>
            <View style={styles.facts}>
              <Fact label={answer.leftToday < 0 ? "Over today's allowance by" : "Left of today's allowance"} value={Math.abs(answer.leftToday)} tint={answer.leftToday < 0 ? colors.expense : undefined} />
              <Fact label={plan.cycle.daysLeft > 0 ? `Daily allowance for the other ${plan.cycle.daysLeft} day${plan.cycle.daysLeft === 1 ? '' : 's'}` : 'Daily allowance after it'} value={answer.newAllowance} />
              {answer.lowest && <Fact label={`Lowest balance after it, ${dayLabel(answer.lowest.date, now)}`} value={answer.lowest.balance} tint={answer.lowest.balance < 0 ? colors.expense : undefined} />}
            </View>
          </View>
        )}
      </View>
    </Sheet>
  );
}

function Fact({ label, value, tint }: { label: string; value: number; tint?: string }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.fact}>
      <AppText variant="caption" color="muted" numberOfLines={3} style={styles.flex}>{label}</AppText>
      <View style={styles.factValue}><Amount value={value} size={15} cents={false} fit color={tint} /></View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.lg },
    flex: { flex: 1, minWidth: 0 },
    verdict: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1 },
    facts: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
    fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, paddingVertical: spacing.xs },
    factValue: { flexShrink: 0, maxWidth: '45%', alignItems: 'flex-end' },
  });
