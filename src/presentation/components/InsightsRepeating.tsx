import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { markAction, nextText, everyLabel, sourceLabel, subscriptionSpoken } from '@/application/longer-view';
import { subscriptions } from '@/application/subscriptions';
import { Transaction } from '@/domain/transaction';
import { useConfig } from '../config-context';
import { Palette, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { SectionHeader } from '../ui/SectionHeader';
import { Amount } from './Amount';
import { NeedsMore, useBirr } from './InsightsParts';

const SHOWN = 6;

/** Bills, marked monthly payments and payments found repeating, with what they cost a month and a year. */
export function InsightsRepeating({ transactions, onToggleMonthly }: { transactions: Transaction[]; onToggleMonthly?: (payeeKey: string, on: boolean) => void }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { monthlyPayees, bills } = useConfig();
  const birr = useBirr();
  const [all, setAll] = useState(false);
  const list = useMemo(() => subscriptions(transactions, monthlyPayees, bills, new Date()), [transactions, monthlyPayees, bills]);
  const items = all ? list.items : list.items.slice(0, SHOWN);
  const info = { title: 'Repeating payments', text: 'Bills you set up, payments you marked as monthly, and payments to the same name that BirrPulse found coming back on a rhythm. Each shows what it costs a month and a year. Marking a payment as monthly keeps every payment to that name out of your daily safe-to-spend figure, because it is planned for rather than a surprise. Unmark it to put it back.' };

  return (
    <Card>
      <View style={styles.stack}>
        <SectionHeader title="Repeating payments" info={info} />
        {list.items.length === 0 ? (
          <NeedsMore icon="repeat" title="Nothing repeating found yet" text="A payment shows up here once it has gone to the same name a few times, or when you add a bill or mark it as monthly." />
        ) : (
          <>
            {items.map((s) => {
              const action = onToggleMonthly ? markAction(s) : null;
              return (
                <View key={s.key} style={styles.item}>
                  <View style={styles.body} accessible accessibilityLabel={subscriptionSpoken(s, birr)}>
                    <View style={styles.top}>
                      <AppText variant="subtitle" numberOfLines={1} style={styles.name}>{s.name}</AppText>
                      <View style={styles.tag}><AppText variant="caption" tight color={colors.accent} numberOfLines={1} style={styles.tagText}>{sourceLabel(s.source)}</AppText></View>
                    </View>
                    <AppText variant="caption" color="muted"><Amount value={s.amount} size={12} color={colors.muted} unit={false} cents={false} /> ETB {everyLabel(s.everyDays)} · {nextText(s)}</AppText>
                    <AppText variant="caption" color="muted"><Amount value={s.monthlyCost} size={12} color={colors.text} unit={false} cents={false} /> a month · <Amount value={s.yearlyCost} size={12} color={colors.text} unit={false} cents={false} /> a year</AppText>
                  </View>
                  {action && (
                    <View style={styles.action}>
                      <Chip
                        icon={action === 'MARK' ? 'repeat' : 'close'}
                        label={action === 'MARK' ? 'Mark as monthly' : 'Unmark'}
                        accessibilityPrefix={s.name}
                        onPress={() => onToggleMonthly?.(s.key, action === 'MARK')}
                      />
                    </View>
                  )}
                </View>
              );
            })}
            {list.items.length > SHOWN && !all && <View style={styles.action}><Chip icon="chevronDown" label={`Show all ${list.items.length}`} onPress={() => setAll(true)} /></View>}
            <View style={styles.total} accessible accessibilityLabel={`Repeating payments ${birr(list.monthlyTotal)} a month, ${birr(list.yearlyTotal)} a year`}>
              <AppText variant="body" style={styles.totalText}>Costs you <Amount value={list.monthlyTotal} size={15} fit={false} /> a month, <Amount value={list.yearlyTotal} size={15} fit={false} /> a year.</AppText>
            </View>
          </>
        )}
      </View>
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    item: { gap: spacing.sm, paddingBottom: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: colors.border },
    body: { gap: 2 },
    top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    name: { flexShrink: 1, minWidth: 0 },
    tag: { backgroundColor: colors.accentSoft, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, flexShrink: 0 },
    tagText: { fontWeight: '700' },
    action: { flexDirection: 'row', justifyContent: 'flex-start' },
    total: { paddingTop: spacing.xs },
    totalText: { lineHeight: 22 },
  });
