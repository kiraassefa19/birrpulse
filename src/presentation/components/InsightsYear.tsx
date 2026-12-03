import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { yearSummary } from '@/application/analytics/history';
import { bestWorstText, defaultYear, keptText, topYearBuckets, yearBars, yearChangeText, yearSpoken } from '@/application/longer-view';
import { bucketIcon } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';
import { useConfig } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { SectionHeader } from '../ui/SectionHeader';
import { Amount } from './Amount';
import { DeltaPill, YearChart } from './charts';
import { NeedsMore, useBirr } from './InsightsParts';

/** A year at a glance: income against spending by month, what was kept, the best and hardest month, and where it went. */
export function InsightsYear({ transactions }: { transactions: Transaction[] }) {
  const { styles, colors, legible } = useThemedStyles(makeStyles);
  const { buckets } = useConfig();
  const birr = useBirr();
  const years = useMemo(() => [...new Set(transactions.map((t) => t.occurredAt.getFullYear()))].sort((a, b) => b - a), [transactions]);
  const [picked, setPicked] = useState<number | null>(null);
  const year = picked !== null && years.includes(picked) ? picked : defaultYear(years);
  const summary = useMemo(() => yearSummary(transactions, year), [transactions, year]);
  const bars = useMemo(() => yearBars(summary, 112), [summary]);
  const top = useMemo(() => topYearBuckets(summary, buckets, 5), [summary, buckets]);
  const activeMonths = summary.months.filter((m) => m.active).length;

  if (years.length === 0) {
    return <Card><NeedsMore title="Nothing to show yet" text="The year view needs messages from your bank. Once some arrive, each year appears here." /></Card>;
  }

  const incomeText = yearChangeText('Income', summary.incomeChange, year);
  const spentText = yearChangeText('Spending', summary.spentChange, year);
  const best = bestWorstText('best', summary.best, birr);
  const worst = bestWorstText('worst', summary.worst, birr);

  return (
    <>
      {years.length > 1 && (
        <View style={styles.years}>
          {years.map((y) => <Chip key={y} label={String(y)} accessibilityPrefix="Year" selected={y === year} onPress={() => setPicked(y)} />)}
        </View>
      )}

      <Card>
        <View style={styles.stack}>
          <AppText variant="label" color="muted" accessibilityLiveRegion="polite">Kept in {year}</AppText>
          <Amount value={summary.kept} size={40} fit color={summary.kept < 0 ? colors.expense : colors.text} />
          <AppText variant="caption" color={summary.rate !== null && summary.rate < 0 ? colors.expense : 'muted'}>{keptText(summary.rate)}</AppText>
          <View style={styles.flows}>
            <View style={[styles.flow, { backgroundColor: colors.incomeSoft }]}>
              <View style={styles.flowHead}><Icon name="arrowDown" size={13} color={colors.income} strokeWidth={2.4} /><AppText variant="caption" color="muted" numberOfLines={1}>Income</AppText></View>
              <Amount value={summary.income} size={14} color={colors.income} fit />
            </View>
            <View style={[styles.flow, { backgroundColor: colors.expenseSoft }]}>
              <View style={styles.flowHead}><Icon name="arrowUp" size={13} color={colors.expense} strokeWidth={2.4} /><AppText variant="caption" color="muted" numberOfLines={1}>Spent</AppText></View>
              <Amount value={summary.spent} size={14} color={colors.expense} fit />
            </View>
          </View>
          {(incomeText || spentText) && (
            <View style={styles.changes}>
              {incomeText && <View style={styles.change}><AppText variant="caption" color="muted">Income</AppText><DeltaPill change={summary.incomeChange} suffix={`vs ${year - 1}`} /></View>}
              {spentText && <View style={styles.change}><AppText variant="caption" color="muted">Spending</AppText><DeltaPill change={summary.spentChange} goodWhenDown suffix={`vs ${year - 1}`} /></View>}
            </View>
          )}
        </View>
      </Card>

      <Card>
        <View style={styles.stack}>
          <SectionHeader title={`${year} by month`} info={{ title: 'Year by month', text: 'Income and spending for each month of the year. Equb payouts are not counted as income and equb payments are not counted as spending. Money moved between your own accounts is left out. Tap a month to read it.' }} />
          <YearChart bars={bars} spoken={yearSpoken(summary, birr)} />
          {activeMonths < 2 && <AppText variant="caption" color="muted">Only {activeMonths} month of messages in {year} so far, so there is little to compare.</AppText>}
        </View>
      </Card>

      {(best || worst) && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="Best and hardest month" info={{ title: 'Best and hardest month', text: 'Judged by the share of income you kept, among months that had income. A month where you spent more than came in is the hardest.' }} />
            {best && <View style={styles.note}><Icon name="check" size={16} color={colors.income} strokeWidth={2.4} /><AppText variant="body" style={styles.noteText}>{best}</AppText></View>}
            {worst && <View style={styles.note}><Icon name="alert" size={16} color={colors.expense} strokeWidth={2.2} /><AppText variant="body" style={styles.noteText}>{worst}</AppText></View>}
            {!worst && <AppText variant="caption" color="muted">The hardest month needs at least two months with income.</AppText>}
          </View>
        </Card>
      )}

      {top.items.length > 0 && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="Where the year went" info={{ title: 'Where the year went', text: `Your spending in ${year} by bucket, biggest first, with each bucket's share of the year. Spending with no bucket yet shows as Unsorted. Savings and equb payments are not counted.` }} />
            {top.items.map((b) => {
              const cfg = buckets.find((c) => c.id === b.id);
              const color = b.color ?? colors.border;
              const tint = b.color ? legible(b.color) : colors.muted;
              return (
                <View key={b.id ?? 'none'} style={styles.row} accessible accessibilityLabel={`${b.label}, ${Math.round(b.share * 100)} percent of the year's spending, ${birr(b.spent)}`}>
                  <View style={[styles.tile, { backgroundColor: `${color}2E` }]}><Icon name={cfg ? bucketIcon(cfg) : 'tag'} size={16} color={tint} strokeWidth={2.2} /></View>
                  <View style={styles.rowText}>
                    <AppText variant="subtitle" numberOfLines={1}>{b.label}</AppText>
                    <AppText variant="caption" tight color={tint} style={styles.bold}>{Math.round(b.share * 100)}% of the year</AppText>
                  </View>
                  <View style={styles.amount}><Amount value={b.spent} size={14} fit /></View>
                </View>
              );
            })}
            {top.rest && <AppText variant="caption" color="muted">{top.rest.count} more {top.rest.count === 1 ? 'bucket' : 'buckets'}: {Math.round(top.rest.share * 100)}% of the year, {birr(top.rest.spent)}.</AppText>}
          </View>
        </Card>
      )}
    </>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    years: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    flows: { flexDirection: 'row', gap: spacing.sm },
    flow: { flex: 1, minWidth: 0, borderRadius: radius.md, padding: spacing.md - 2, gap: 2 },
    flowHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    changes: { gap: spacing.sm },
    change: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    note: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    noteText: { flex: 1, minWidth: 0, lineHeight: 21 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
    rowText: { flex: 1, minWidth: 0, gap: 1 },
    tile: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    bold: { fontWeight: '700' },
    amount: { flexShrink: 0, maxWidth: '38%', alignItems: 'flex-end' },
  });
