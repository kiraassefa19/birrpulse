import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { netWorthSeries, savingsRateSeries } from '@/application/analytics/history';
import { enoughForNetWorth, enoughForRate, netWorthSummary, negativeMonths } from '@/application/longer-view';
import { Transaction } from '@/domain/transaction';
import { Palette, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { SectionHeader } from '../ui/SectionHeader';
import { NetWorthChart, RateChart } from './charts';
import { InsightsBuckets } from './InsightsBuckets';
import { NeedsMore, useBirr } from './InsightsParts';
import { InsightsRepeating } from './InsightsRepeating';

/** The longer view: how buckets did month by month, the share of income kept, money over time, and repeating payments. */
export function InsightsTrends({ transactions, onToggleMonthly }: { transactions: Transaction[]; onToggleMonthly?: (payeeKey: string, on: boolean) => void }) {
  const { styles } = useThemedStyles(makeStyles);
  const birr = useBirr();
  const rate = useMemo(() => savingsRateSeries(transactions, new Date(), 12), [transactions]);
  const worth = useMemo(() => netWorthSeries(transactions, new Date(), 12), [transactions]);
  const rateOk = enoughForRate(rate);
  const worthOk = enoughForNetWorth(worth);
  const below = negativeMonths(rate);

  return (
    <>
      <InsightsBuckets transactions={transactions} />

      <Card>
        <View style={styles.stack}>
          <SectionHeader title="Share of income kept" info={{ title: 'Share of income kept', text: 'For each month, how much of your income was left after spending: 100% is all of it, 0% is none. Below the line means you spent more than came in. Equb payouts are not income and equb payments are not spending. Money moved between your own accounts is left out.' }} />
          {rateOk ? (
            <>
              <RateChart series={rate} />
              <AppText variant="caption" color="muted">{below.length > 0 ? `You spent more than came in in ${below.join(', ')}.` : 'Every month with income kept something.'}</AppText>
            </>
          ) : (
            <NeedsMore icon="insights" title="Not enough months yet" text="Needs at least two months of messages with income in them." />
          )}
        </View>
      </Card>

      <Card>
        <View style={styles.stack}>
          <SectionHeader title="Money over time" info={{ title: 'Money over time', text: 'The total across your accounts at the end of each of the last 12 months. It comes from the balance each bank message reports, so an account counts from its first message and keeps its last known balance between messages. It can be off if messages are missing.' }} />
          {worthOk ? (
            <>
              <AppText variant="body" style={styles.lead} importantForAccessibility="no">{netWorthSummary(worth, birr)}</AppText>
              <NetWorthChart points={worth} spoken={netWorthSummary(worth, birr)} />
              <AppText variant="caption" color="muted">Worked out from the balances in your bank messages.</AppText>
            </>
          ) : (
            <NeedsMore icon="wallet" title="Not enough months yet" text="Needs at least two months of messages that show your balance." />
          )}
        </View>
      </Card>

      <InsightsRepeating transactions={transactions} onToggleMonthly={onToggleMonthly} />
    </>
  );
}

const makeStyles = (_colors: Palette) => StyleSheet.create({ stack: { gap: spacing.md }, lead: { lineHeight: 22 } });
