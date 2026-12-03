import { StyleSheet, View } from 'react-native';
import { spokenAmount } from '@/application/format';
import { comingUpRows, outlook, trendBars } from '@/application/home-extras';
import { Forecast } from '@/application/forecast';
import { useConfig } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { InfoButton } from '../ui/InfoButton';
import { Amount } from './Amount';

const STRIP_HEIGHT = 48;

interface Props {
  /** Without a forecast (the balance is not known yet) nothing is drawn. */
  forecast: Forecast | undefined;
  /** Opens the "Can I afford...?" sheet. */
  onAfford?: () => void;
  now?: Date;
}

const info = {
  title: 'How this is worked out',
  text: [
    'It starts from your balance now, takes off the bills, equb payments and monthly payments you have set up, adds your salary when it is expected, and spends a normal day between them.',
    'It is a forecast, not a promise: salary can come late and spending varies.',
  ],
} as const;

/** The next payments and the salary, and where the balance is heading: a short outlook line, a trend strip and a list. */
export function ComingUpCard({ forecast, onAfford, now = new Date() }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  if (!forecast) return null;
  const rows = comingUpRows(forecast, now);
  const out = outlook(forecast, now);
  const bars = trendBars(forecast.days);
  const last = forecast.days[forecast.days.length - 1];
  const spoken = (v: number) => (hideAmounts ? 'amount hidden' : spokenAmount(v));
  const tint = out.short ? colors.expense : colors.income;
  const trendLabel = `Balance over the next ${forecast.days.length} days. Now ${spoken(forecast.start)}${last ? `, ${spoken(last.balance)} at the end` : ''}. Lowest ${spoken(out.lowest.balance)} on ${out.lowest.when}.${out.short ? ' It goes below zero.' : ''}`;

  return (
    <View style={styles.section}>
      <View style={styles.titleRow}>
        <AppText variant="title" numberOfLines={1} accessibilityRole="header" style={styles.flex}>Coming up</AppText>
        <InfoButton {...info} />
      </View>
      <Card>
        <View style={styles.stack}>
          <View style={styles.outlook}>
            <View style={[styles.tile, { backgroundColor: out.short ? colors.expenseSoft : colors.incomeSoft }]}>
              <Icon name={out.short ? 'alert' : 'check'} size={18} color={tint} />
            </View>
            <View style={styles.flex}>
              {out.short ? (
                <>
                  <AppText variant="subtitle" color="expense" numberOfLines={2}>{out.text}</AppText>
                  <AppText variant="caption" color="muted" numberOfLines={2}>Lowest point <Amount value={out.lowest.balance} size={12} color={colors.expense} /> on {out.lowest.when}</AppText>
                </>
              ) : (
                <>
                  <AppText variant="subtitle" numberOfLines={2}>{out.text} <Amount value={Math.max(out.lowest.balance, 0)} size={16} cents={false} color={colors.income} /></AppText>
                  <AppText variant="caption" color="muted" numberOfLines={2}>Lowest point is {out.lowest.when}</AppText>
                </>
              )}
            </View>
          </View>

          {bars.length > 1 && <AppText variant="caption" color="muted">Your balance over the next {forecast.days.length} days. Red days mean it would run out.</AppText>}
          {bars.length > 1 && (
            <View accessible accessibilityRole="image" accessibilityLabel={trendLabel} style={styles.strip}>
              {bars.map((b, i) => <View key={i} style={[styles.bar, { height: Math.round(STRIP_HEIGHT * b.height), backgroundColor: b.negative ? colors.expense : colors.accent }]} />)}
            </View>
          )}

          {rows.length === 0 ? (
            <AppText variant="caption" color="muted">Nothing is due in the next {forecast.horizon} days.</AppText>
          ) : (
            <View>
              {rows.map((r, i) => (
                <View key={r.id} accessible accessibilityLabel={`${r.name}, ${r.when}, ${r.income ? 'income' : 'payment'} ${spoken(Math.abs(r.amount))}${r.expected ? ', expected, may not arrive on the day' : ''}`} style={[styles.row, i > 0 && styles.sep]}>
                  <View style={styles.flex}>
                    <AppText variant="label" numberOfLines={2} color={r.income ? 'income' : 'text'}>{r.name}</AppText>
                    <AppText variant="caption" color="muted" numberOfLines={1}>{r.when}{r.expected ? ' · expected' : ''}</AppText>
                  </View>
                  <View style={styles.value}>
                    <Amount value={r.income ? r.amount : Math.abs(r.amount)} sign={r.income} size={15} cents={false} fit color={r.income ? colors.income : colors.text} />
                  </View>
                </View>
              ))}
            </View>
          )}

          {onAfford && <Button title="Can I afford…?" icon="wallet" variant="secondary" onPress={onAfford} />}
        </View>
      </Card>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    section: { gap: spacing.md },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    flex: { flex: 1, minWidth: 0 },
    stack: { gap: spacing.lg },
    outlook: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    tile: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    strip: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: STRIP_HEIGHT },
    bar: { flex: 1, minWidth: 0, borderRadius: 2 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingVertical: spacing.sm },
    sep: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
    value: { flexShrink: 0, maxWidth: '45%', alignItems: 'flex-end' },
  });
