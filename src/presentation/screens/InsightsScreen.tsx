import { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { computeInsights, cycleRanges, IncomeTypeTotal, monthRange, periodTrend } from '@/application/analytics/insights';
import { incomeColor } from '@/domain/income';
import { Debt, summarizeDebts, summarizeLent, totalOutstanding } from '@/application/debts';
import { paceComparison } from '@/application/analytics/pace';
import { insightCards, InsightTone } from '@/application/analytics/insight-cards';
import { monthStory, StoryTone, summaryText } from '@/application/analytics/narrative';
import { detectRecurring } from '@/application/recurring';
import { equbFlow, orderBuckets, spendingMix } from '@/application/insights-breakdown';
import { counterpartyKey } from '@/application/categorization';
import { BucketIcon } from '@/domain/budget';
import { netAmount, Transaction } from '@/domain/transaction';
import { Amount } from '../components/Amount';
import { InsightsTrends } from '../components/InsightsTrends';
import { InsightsYear } from '../components/InsightsYear';
import { DailyBarChart, DeltaPill, PaceChart, StackedBar, TrendChart, WeekdayChart } from '../components/charts';
import { useConfig, useLookups } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import { Card } from '../ui/Card';
import { Columns } from '../ui/Columns';
import { Segmented } from '../ui/Segmented';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';
import { Button } from '../ui/Button';
import { AssistantSheet } from '../components/AssistantSheet';
import { BudgetPlan } from '@/application/pay-cycle';
import { IconButton } from '../ui/IconButton';
import { Screen } from '../ui/Screen';
import { ScreenHeader } from '../ui/ScreenHeader';
import { SectionHeader } from '../ui/SectionHeader';

import { fmtDate } from '@/application/dates';
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function InsightsScreen({ transactions, onOpenBucket, onToggleMonthly, plan, balance }: { transactions: Transaction[]; /** The budget plan, for "Ask BirrPulse". Without it the button is not drawn. */ plan?: BudgetPlan; balance?: number; /** Opens Activity on one bucket's payments this month. */ onOpenBucket?: (bucketId: string) => void; /** Marks every payment to a name as monthly (or not), by the name's key, for the repeating-payments list. */ onToggleMonthly?: (payeeKey: string, on: boolean) => void }) {
  const { styles, colors, legible, scheme } = useThemedStyles(makeStyles);
  const { hideAmounts, buckets, incomeCategories, accounts, budgetBase, savingsFromSalaryOnly, budgetPeriod, payday, bills } = useConfig();
  const [showEmptyBuckets, setShowEmptyBuckets] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  // The longer view lives behind a switch at the top, so it is one tap away without scrolling past this month.
  const [view, setView] = useState<'PERIOD' | 'YEAR' | 'TRENDS'>('PERIOD');
  const { providerLabel } = useLookups();
  const cycles = useMemo(() => cycleRanges(transactions, new Date(), payday), [transactions, payday]);
  // People who budget from payday start on their pay cycle; everyone can switch once a salary has been recognised.
  const [mode, setMode] = useState<'MONTH' | 'CYCLE'>(budgetPeriod === 'PAYDAY' ? 'CYCLE' : 'MONTH');
  const byCycle = mode === 'CYCLE' && cycles.length > 0;
  const [offset, setOffset] = useState(0);
  const recurring = useMemo(() => detectRecurring(transactions.filter((t) => !t.equb)), [transactions]);
  const unitName = byCycle ? 'pay cycle' : 'month';
  // How far back the switcher can go: as many cycles as have been seen, or any month.
  const oldest = byCycle ? -(cycles.length - 1) : -Infinity;
  const range = useMemo(() => (byCycle ? cycles[Math.max(cycles.length - 1 + offset, 0)]! : monthRange(new Date(), offset)), [byCycle, cycles, offset]);
  const typeOf = (id?: string) => incomeCategories.find((c) => c.id === id);
  const typeLabel = (id?: string) => typeOf(id)?.label ?? 'Not sorted yet';
  const typeColor = (id?: string) => { const c = typeOf(id); return c ? incomeColor(c.color, scheme === 'dark') : colors.muted; };
  /** "up 20% vs last month", or "new this month" when there was none of it before; neutral, since more borrowing isn't good news. */
  const typeChange = (e: IncomeTypeTotal) => (e.previous === 0 ? `new this ${unitName}` : e.change === null || Math.abs(e.change) < 0.005 ? undefined : `${e.change > 0 ? 'up' : 'down'} ${pct(Math.abs(e.change))} vs last ${unitName}`);
  const ins = useMemo(() => computeInsights(transactions, range, buckets, new Date(), budgetBase, savingsFromSalaryOnly), [transactions, range, buckets, budgetBase, savingsFromSalaryOnly]);
  const { current, previous } = ins;
  const debts = useMemo(() => summarizeDebts(transactions), [transactions]);
  const lent = useMemo(() => summarizeLent(transactions), [transactions]);
  const equb = useMemo(() => equbFlow(transactions, range), [transactions, range]);
  const storyExtras = useMemo(() => ({ equbPayout: equb.payout, equbContributed: equb.contributed }), [equb]);
  const story = useMemo(() => monthStory(ins, 5, storyExtras), [ins, storyExtras]);
  // The six latest periods, ending with the current one.
  const trend = useMemo(() => periodTrend(transactions, byCycle ? cycles.slice(-6) : Array.from({ length: 6 }, (_, i) => monthRange(new Date(), i - 5))), [transactions, byCycle, cycles]);
  const day = ins.today ?? ins.periodDays;
  const pace = useMemo(() => paceComparison(ins.dailySpend, ins.previousDailySpend, day), [ins, day]);
  const mix = useMemo(() => spendingMix(transactions, range, day, { bills }), [transactions, range, day, bills]);
  // An equb pot is the member's own savings coming back, so it is left out of what was earned and kept.
  const earned = current.income - equb.payout;
  const savingsRate = earned > 0 ? (current.net - equb.payout) / earned : null;
  const { used: usedBuckets, empty: emptyBuckets } = orderBuckets(current.buckets);
  const payoutPayers = new Set(equb.payoutPayers);
  const hasPrevious = ins.previousDailySpend.some((v) => v > 0);
  const toneColor = (tone: StoryTone) => (tone === 'bad' ? colors.expense : tone === 'warn' ? colors.warning : tone === 'good' ? colors.income : colors.muted);
  const toneSoft = (tone: StoryTone) => (tone === 'bad' ? colors.expenseSoft : tone === 'warn' ? colors.warningSoft : tone === 'good' ? colors.incomeSoft : colors.surfaceAlt);
  const cards = useMemo(() => insightCards(ins, 4), [ins]);
  const cardTint = (tone: InsightTone) => (tone === 'good' ? colors.income : tone === 'warn' ? colors.expense : colors.accent);
  const cardSoft = (tone: InsightTone) => (tone === 'good' ? colors.incomeSoft : tone === 'warn' ? colors.expenseSoft : colors.accentSoft);
  const cardIcon = (tone: InsightTone, id: string): IconName => (id === 'saved' ? 'piggy' : tone === 'good' ? 'check' : tone === 'warn' ? 'alert' : 'info');
  const hasWeekdays = ins.weekdaySpend.filter((v) => v > 0).length >= 2;
  const segments = [...usedBuckets.map((b) => ({ color: b.color, value: b.spent })), { color: colors.border, value: current.uncategorizedSpend }];
  const nothing = current.buckets.every((b) => b.spent === 0) && current.uncategorizedSpend === 0;

  const viewSwitch = (
    <Segmented label="Insights view" value={view} onChange={setView} options={[{ key: 'PERIOD', label: 'This period' }, { key: 'YEAR', label: 'Year' }, { key: 'TRENDS', label: 'Trends' }]} />
  );

  const header = (
    <>
      <ScreenHeader
        title="Insights"
        subtitle={range.label}
        right={ins.transactionCount > 0 ? <IconButton icon="download" label="Share this summary" tone="filled" onPress={() => Share.share({ message: summaryText(ins, range.label, undefined, storyExtras) }).catch(() => undefined)} /> : undefined}
      />
      {viewSwitch}
      {cycles.length > 0 && (
        <Segmented label="Period" value={byCycle ? 'CYCLE' : 'MONTH'} onChange={(m) => { setMode(m); setOffset(0); }} options={[{ key: 'MONTH', label: 'Calendar month' }, { key: 'CYCLE', label: 'Pay cycle' }]} />
      )}
      <View style={styles.switcher}>
        <IconButton icon="chevronLeft" label={`Previous ${unitName}`} tone="plain" disabled={offset <= oldest} onPress={() => setOffset((o) => Math.max(o - 1, oldest))} />
        <AppText variant="subtitle" align="center" numberOfLines={1} style={styles.month} accessibilityLiveRegion="polite">{range.label}</AppText>
        <IconButton icon="chevronRight" label={`Next ${unitName}`} tone="plain" disabled={offset >= 0} onPress={() => setOffset((o) => Math.min(o + 1, 0))} />
      </View>
      {offset < 0 && (
        <View style={styles.back}>
          <Chip icon="calendar" label={`Back to this ${unitName}`} onPress={() => setOffset(0)} />
        </View>
      )}
    </>
  );

  if (view !== 'PERIOD') {
    return (
      <Screen>
        <ScreenHeader title="Insights" subtitle={view === 'YEAR' ? 'Year by year' : 'Over the months'} />
        {viewSwitch}
        {view === 'YEAR' ? <InsightsYear transactions={transactions} /> : <InsightsTrends transactions={transactions} onToggleMonthly={onToggleMonthly} />}
      </Screen>
    );
  }

  if (ins.transactionCount === 0) {
    return (
      <Screen>
        {header}
        <Card>
          <View style={styles.empty}>
            <Icon name="insights" size={28} color={colors.muted} />
            <AppText variant="subtitle" align="center">Nothing in {range.label}</AppText>
            <AppText variant="caption" color="muted" align="center">Try another {unitName}.</AppText>
          </View>
        </Card>
      </Screen>
    );
  }

  const left = (
    <>
      {plan && (
        <>
          <Button title="Ask BirrPulse" icon="sparkle" variant="secondary" onPress={() => setAskOpen(true)} />
          <AssistantSheet visible={askOpen} onClose={() => setAskOpen(false)} plan={plan} insights={ins} balance={balance} />
        </>
      )}
      {cards.length > 0 && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="Highlights" />
            {cards.map((c) => (
              <View key={c.id} style={styles.story} accessible accessibilityLabel={`${c.title}. ${c.body}`}>
                <View style={[styles.storyTile, { backgroundColor: cardSoft(c.tone) }]}><Icon name={cardIcon(c.tone, c.id)} size={16} color={cardTint(c.tone)} strokeWidth={2.2} /></View>
                <View style={styles.storyText}>
                  <AppText variant="subtitle">{c.title}</AppText>
                  <AppText variant="caption" color="muted">{c.body}</AppText>
                </View>
              </View>
            ))}
          </View>
        </Card>
      )}

      <Card>
        <View style={styles.stack}>
          <AppText variant="label" color="muted">Total spent</AppText>
          <Amount value={current.expenses} size={40} fit />
          <DeltaPill change={ins.expenseChange} goodWhenDown suffix={`vs last ${unitName}`} />
          <View style={styles.flows}>
            <Flow icon="arrowDown" label="Money in" caption="Earned and received" amount={current.income} tint={colors.income} soft={colors.incomeSoft} />
            <Flow icon="arrowUp" label="Spent" caption="Everyday spending" amount={current.expenses} tint={colors.expense} soft={colors.expenseSoft} />
            <Flow icon="piggy" label="Saved" caption="Set aside, not spent" amount={current.saved} tint={colors.income} soft={colors.incomeSoft} />
          </View>
          {equb.payout > 0 && (
            <View style={styles.caption}>
              <Icon name="piggy" size={14} color={colors.accent} />
              <AppText variant="caption" color="muted" style={styles.rowText}>In includes a <Amount value={equb.payout} size={12} color={colors.text} /> equb payout: your own savings coming back, not earnings.</AppText>
            </View>
          )}
          {mix.fixed > 0 && mix.dayToDay > 0 && (
            <View style={styles.mix}>
              <StackedBar label={`Spending split: fixed costs ${pct(mix.fixed / current.expenses)}, day-to-day ${pct(mix.dayToDay / current.expenses)}`} segments={[{ color: colors.internal, value: mix.fixed }, { color: colors.expense, value: mix.dayToDay }]} />
              <View style={styles.mixKey}>
                <MixKey color={colors.internal} label="Fixed costs" amount={mix.fixed} />
                <MixKey color={colors.expense} label="Day-to-day" amount={mix.dayToDay} />
              </View>
            </View>
          )}
        </View>
      </Card>

      {story.length > 0 && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="What stood out" info={{ title: 'What stood out', text: `Plain-language notes worked out from this ${unitName}: how spending moved against the last one, buckets near or over their limit, your pace, and habits such as a busy day of the week. Problems come first.` }} />
            {story.map((line) => (
              <View key={line.id} style={styles.story}>
                <View style={[styles.storyTile, { backgroundColor: toneSoft(line.tone) }]}><Icon name={line.icon} size={16} color={toneColor(line.tone)} strokeWidth={2.2} /></View>
                <AppText variant="body" style={styles.storyText}>{line.text}</AppText>
              </View>
            ))}
          </View>
        </Card>
      )}

      <View style={styles.tiles}>
        <Tile label="Savings rate" value={savingsRate === null ? '—' : pct(savingsRate)} tint={savingsRate !== null && savingsRate < 0 ? colors.expense : colors.accent} />
        {/* With rent or an equb in the period, the honest daily figure is the day-to-day one: fixed costs don't repeat daily. */}
        {mix.fixed > 0 ? <Tile label="Day-to-day / day" amount={mix.dayToDayPerDay} /> : <Tile label="Avg per day" amount={ins.avgDailySpend} />}
        <Tile label={ins.isCurrent ? 'On pace for' : 'Income'} amount={ins.projectedSpend ?? current.income} />
      </View>

      <Card>
        <View style={styles.stack}>
          <SectionHeader title={byCycle ? 'Last pay cycles' : 'Last 6 months'} info={{ title: byCycle ? 'Last pay cycles' : 'Last 6 months', text: `Income and spending for each ${unitName}. Tap one to look at it; the rest of this screen follows. Transfers between your own accounts are left out.` }} />
          <TrendChart months={trend} viewedAgo={-offset} onSelect={(ago) => setOffset(-Math.min(ago, -oldest))} />
        </View>
      </Card>

      <Card>
        <View style={styles.stack}>
          <SectionHeader title="Daily spending" info={{ title: 'Daily spending', text: `What you spent on each day of this ${unitName}, bills and rent included, so a rent payment shows as one tall bar. The line is your average per day. Transfers between your own accounts are left out.` }} />
          <DailyBarChart data={ins.dailySpend} today={ins.today} start={range.from} average={ins.avgDailySpend} />
        </View>
      </Card>

      {hasPrevious && current.expenses > 0 && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title={`Pace vs last ${unitName}`} info={{ title: 'Pace', text: `The running total of your spending through the ${unitName}, against the last one at the same point. The dashed line is the last ${unitName}. A green line means you are spending less than you were by now; red means more.` }} />
            <AppText variant="body" style={styles.paceText}>
              By day {pace.day} you have spent <Amount value={pace.spent} size={15} />, {pace.difference === 0 ? 'the same as' : <><Amount value={Math.abs(pace.difference)} size={15} color={pace.difference > 0 ? colors.expense : colors.income} /> {pace.difference > 0 ? 'more than' : 'less than'}</>} at this point last {unitName}.
            </AppText>
            <PaceChart current={ins.dailySpend} previous={ins.previousDailySpend} upTo={day} />
          </View>
        </Card>
      )}

      {hasWeekdays && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="By day of the week" info={{ title: 'By day of the week', text: 'How this month\'s spending is spread over the days of the week. The heaviest day is highlighted.' }} />
            <WeekdayChart data={ins.weekdaySpend} />
          </View>
        </Card>
      )}

      <Card>
        <View style={styles.stack}>
          <SectionHeader title="Where it went" info={{ title: 'Where it went', text: `Your spending this ${unitName} split by bucket, biggest first. The arrow compares each bucket with the last ${unitName}. "Unsorted" is spending that has no bucket yet: open a payment in Activity to sort it. Equb contributions sit in Savings.` }} />
          <StackedBar segments={segments} label={`Spending split by bucket: ${usedBuckets.map((b) => `${b.label} ${current.expenses > 0 ? pct(b.spent / current.expenses) : '0%'}`).join(', ')}`} />
          {usedBuckets.map((b) => (
            <LegendRow
              key={b.id}
              color={b.color}
              icon={b.icon}
              name={b.label}
              share={current.expenses > 0 ? pct(b.spent / current.expenses) : '0%'}
              amount={b.spent}
              legible={legible(b.color)}
              change={rowChange(b.spent, previous.buckets.find((p) => p.id === b.id)?.spent ?? 0)}
              unit={unitName}
              onPress={offset === 0 && onOpenBucket ? () => onOpenBucket(b.id) : undefined}
            />
          ))}
          {current.uncategorizedSpend > 0 && <LegendRow color={colors.border} icon="tag" name="Unsorted" share={pct(current.uncategorizedSpend / current.expenses)} amount={current.uncategorizedSpend} legible={colors.muted} unit={unitName} />}
          {emptyBuckets.length > 0 && !nothing && (
            showEmptyBuckets
              ? <AppText variant="caption" color="muted">Nothing spent in {emptyBuckets.map((b) => b.label).join(', ')}.</AppText>
              : <View style={styles.back}><Chip icon="chevronDown" label={`${emptyBuckets.length} bucket${emptyBuckets.length === 1 ? '' : 's'} with no spending`} onPress={() => setShowEmptyBuckets(true)} /></View>
          )}
          {nothing && <AppText variant="caption" color="muted" align="center">No spending yet.</AppText>}
        </View>
      </Card>
    </>
  );

  const right = (
    <>
      {(current.salaryIncome > 0 || current.paidBack > 0 || current.savedToSavings > 0 || equb.contributed > 0 || equb.payout > 0) && (
        <View style={styles.highlights}>
          {current.salaryIncome > 0 && (
            <Highlight icon="briefcase" tone="accent" label="Salary received" amount={current.salaryIncome} note={`${current.income > 0 ? pct(current.salaryIncome / current.income) + ' of income' : ''}${budgetBase === 'SALARY' ? ' · budget based on salary' : ''}`} />
          )}
          {current.savedToSavings > 0 && <Highlight icon="piggy" tone="accent" label="Moved to savings" amount={current.savedToSavings} note={current.income > 0 ? `${pct(current.savedToSavings / current.income)} of income` : undefined} />}
          {equb.contributed > 0 && <Highlight icon="piggy" tone="accent" label="Paid into equb" amount={equb.contributed} note={`${equb.contributions} contribution${equb.contributions === 1 ? '' : 's'} · counted as savings`} />}
          {equb.payout > 0 && <Highlight icon="piggy" tone="accent" label="Equb payout" amount={equb.payout} note="Your own savings coming back · not counted as income for your budget" />}
          {current.paidBack > 0 && <Highlight icon="undo" tone="income" label="Paid back by others" amount={current.paidBack} note="Only your share counts as spending" />}
        </View>
      )}

      {ins.incomeByType.length > 0 && current.income > 0 && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="Income by type" info={{ title: 'Income by type', text: `Your income in this ${unitName}, split by type: salary, gifts, side income and the rest. Change a payment's type by opening it in Activity; rename or add types in Settings → Income types. Money moved between your own accounts and paybacks are left out.` }} />
            <StackedBar label={`Income split by type: ${ins.incomeByType.map((e) => `${typeLabel(e.category)} ${pct(e.total / current.income)}`).join(', ')}`} segments={ins.incomeByType.map((e) => ({ color: typeColor(e.category), value: e.total }))} />
            {ins.incomeByType.map((e) => (
              <View key={e.category ?? 'none'} style={styles.row} accessible accessibilityLabel={`${typeLabel(e.category)}, ${pct(e.total / current.income)} of income, ${e.count} payment${e.count === 1 ? '' : 's'}${typeChange(e) ? `, ${typeChange(e)}` : ''}`}>
                <View style={[styles.typeDot, { backgroundColor: typeColor(e.category) }]} />
                <View style={styles.rowText}>
                  <AppText variant="subtitle" numberOfLines={1}>{typeLabel(e.category)}</AppText>
                  <AppText variant="caption" color="muted" numberOfLines={1}>{pct(e.total / current.income)} · {e.count} payment{e.count === 1 ? '' : 's'}{typeChange(e) ? ` · ${typeChange(e)}` : ''}</AppText>
                </View>
                <Amount value={e.total} size={15} color={colors.income} sign fit />
              </View>
            ))}
          </View>
        </Card>
      )}

      {(debts.length > 0 || lent.length > 0) && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="Debts & loans" info={{ title: 'Debts & loans', text: 'Money you borrowed or lent, and what has been paid back, across all your messages. None of it counts as income or spending: borrowing and being paid back are not earnings, and lending and paying back are not purchases. Mark a payment under Money movement when you open it.' }} />
            {debts.length > 0 && <DebtList heading="You owe" total={totalOutstanding(debts)} debts={debts} verb={{ start: 'Borrowed', back: 'paid back' }} hideAmounts={hideAmounts} />}
            {lent.length > 0 && <DebtList heading="Owed to you" total={totalOutstanding(lent)} debts={lent} verb={{ start: 'Lent', back: 'paid back to you' }} hideAmounts={hideAmounts} />}
          </View>
        </Card>
      )}

      {ins.topSources.length > 0 && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="Where money came from" info={{ title: 'Where money came from', text: `Who paid you in this ${unitName}, biggest first. Money you moved between your own accounts is left out, and a payment someone paid back to you counts only for what is left of it.` }} />
            {ins.topSources.map((s) => (
              <View key={s.name} style={styles.row}>
                <View style={styles.rowText}>
                  <View style={styles.sourceName}>
                    <AppText variant="subtitle" numberOfLines={1} style={styles.rowText}>{s.name}</AppText>
                    {s.salary && <View style={styles.salaryTag}><AppText variant="caption" tight color={colors.accent} style={styles.tagText}>salary</AppText></View>}
                    {payoutPayers.has(counterpartyKey(s.name) ?? '') && <View style={styles.salaryTag}><AppText variant="caption" tight color={colors.accent} style={styles.tagText}>equb payout</AppText></View>}
                  </View>
                  <AppText variant="caption" color="muted">{s.count} payment{s.count === 1 ? '' : 's'}{current.income > 0 ? ` · ${pct(s.total / current.income)} of income` : ''}</AppText>
                  <View style={styles.shareTrack}><View style={[styles.shareFill, { width: `${Math.min(100, Math.round((s.total / Math.max(ins.topSources[0]!.total, 1)) * 100))}%`, backgroundColor: colors.income }]} /></View>
                </View>
                <Amount value={s.total} size={15} color={colors.income} sign fit />
              </View>
            ))}
          </View>
        </Card>
      )}

      {offset === 0 && recurring.length > 0 && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="Recurring payments" info={{ title: 'Recurring payments', text: 'Payments to the same payee that repeat weekly or monthly with a similar amount, like rent or subscriptions. The total is what is already committed each month.' }} />
            {recurring.slice(0, 5).map((r) => (
              <View key={r.name} style={styles.row}>
                <View style={styles.rowText}>
                  <AppText variant="subtitle" numberOfLines={1}>{r.name}</AppText>
                  <AppText variant="caption" color="muted" numberOfLines={1}>{r.everyDays <= 8 ? 'Weekly' : 'Monthly'} · next around {fmtDate(r.nextExpected, { day: 'numeric', month: 'short' })}</AppText>
                </View>
                <Amount value={r.amount} size={15} fit />
              </View>
            ))}
            <AppText variant="caption" color="muted">About <Amount value={recurring.reduce((s, r) => s + r.monthlyCost, 0)} size={12} color={colors.muted} /> a month is already committed.</AppText>
          </View>
        </Card>
      )}

      {ins.topPayees.length > 0 && (
        <Card>
          <View style={styles.stack}>
            <SectionHeader title="Top payees" info={{ title: 'Top payees', text: `Who you paid the most this ${unitName}, after anything paid back to you.` }} />
            {ins.topPayees.map((p, i) => (
              <View key={p.name + i} style={styles.row}>
                <View style={styles.rank}><AppText variant="caption" color="muted" align="center" style={styles.rankText}>{i + 1}</AppText></View>
                <View style={styles.rowText}>
                  <AppText variant="subtitle" numberOfLines={1}>{p.name}</AppText>
                  <AppText variant="caption" color="muted">{p.count} payment{p.count === 1 ? '' : 's'}{current.expenses > 0 ? ` · ${pct(p.total / current.expenses)} of spending` : ''}</AppText>
                  <View style={styles.shareTrack}><View style={[styles.shareFill, { width: `${Math.min(100, Math.round((p.total / Math.max(ins.topPayees[0]!.total, 1)) * 100))}%`, backgroundColor: colors.accent }]} /></View>
                </View>
                <Amount value={p.total} size={15} fit />
              </View>
            ))}
          </View>
        </Card>
      )}

      <Card>
        <View style={styles.stack}>
          <SectionHeader title="By account" info={{ title: 'By account', text: `Money in (green, +) and out (red, −) for each account this ${unitName}. Transfers between your own accounts are left out.` }} />
          {ins.byAccount.map((p) => (
            <View key={p.key} style={styles.row} accessible accessibilityLabel={`${accounts.find((a) => a.id === p.key)?.name ?? providerLabel(p.key.replace(/^provider:/, ''))}: in ${hideAmounts ? 'hidden' : spoken(p.income)}, out ${hideAmounts ? 'hidden' : spoken(p.spent)}`}>
              <AppText variant="subtitle" numberOfLines={1} style={styles.rowText}>{accounts.find((a) => a.id === p.key)?.name ?? providerLabel(p.key.replace(/^provider:/, ''))}</AppText>
              <View style={styles.numbers}>
                <Amount value={p.income} size={13} color={colors.income} sign fit />
                <Amount value={-p.spent} size={13} color={colors.expense} fit />
              </View>
            </View>
          ))}
        </View>
      </Card>

      {ins.biggestExpense && (
        <Card>
          <View style={styles.stack}>
            <AppText variant="label" color="muted">Biggest expense</AppText>
            <Amount value={netAmount(ins.biggestExpense)} size={26} fit />
            <AppText variant="caption" color="muted" numberOfLines={2}>
              {ins.biggestExpense.counterparty ?? 'Payment'} · {fmtDate(ins.biggestExpense.occurredAt, { day: 'numeric', month: 'short' })}
            </AppText>
          </View>
        </Card>
      )}

      {current.internalVolume > 0 && (
        <AppText variant="caption" color="muted" align="center">
          <Amount value={current.internalVolume} size={12} color={colors.muted} /> moved between your own accounts is left out of these figures.
        </AppText>
      )}
    </>
  );

  return (
    <Screen>
      {header}
      <Columns left={left} right={right} />
    </Screen>
  );
}

function Tile({ label, value, amount, tint }: { label: string; value?: string; amount?: number; tint?: string }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  return (
    <View style={styles.tile}>
      <AppText variant="caption" color="muted" numberOfLines={1}>{label}</AppText>
      {amount !== undefined ? <Amount value={amount} size={16} fit /> : <AppText variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} color={tint ?? colors.text}>{value}</AppText>}
    </View>
  );
}

/** Change against last month as a short label, or undefined when there is nothing to compare or it barely moved. */
function rowChange(now: number, before: number): { label: string; up: boolean } | undefined {
  if (before <= 0 || now <= 0) return undefined;
  const change = (now - before) / before;
  return Math.abs(change) < 0.05 ? undefined : { label: `${Math.round(Math.abs(change) * 100)}%`, up: change > 0 };
}

function Flow({ icon, label, caption, amount, tint, soft }: { icon: IconName; label: string; caption: string; amount: number; tint: string; soft: string }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={[styles.flow, { backgroundColor: soft }]}>
      <View style={styles.flowHead}>
        <Icon name={icon} size={13} color={tint} strokeWidth={2.4} />
        <AppText variant="caption" color="muted" numberOfLines={1}>{label}</AppText>
      </View>
      <Amount value={amount} size={14} color={tint} fit />
      <AppText variant="caption" color="muted" numberOfLines={2}>{caption}</AppText>
    </View>
  );
}

function LegendRow({ color, icon, name, share, amount, legible, change, unit, onPress }: { color: string; icon: BucketIcon | 'tag'; name: string; share: string; amount: number; legible: string; change?: { label: string; up: boolean }; unit: string; onPress?: () => void }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const body = (
    <View style={styles.row}>
      <View style={[styles.legendIcon, { backgroundColor: `${color}2E` }]}><Icon name={icon} size={16} color={legible} strokeWidth={2.2} /></View>
      <View style={styles.rowText}>
        <AppText variant="subtitle" numberOfLines={1}>{name}</AppText>
        <View style={styles.changeRow}>
          <AppText variant="caption" tight color={legible} style={styles.changeText}>{share}</AppText>
          {change && (
            <>
              <AppText variant="caption" tight color="muted"> · </AppText>
              <Icon name={change.up ? 'arrowUp' : 'arrowDown'} size={10} color={change.up ? colors.expense : colors.income} strokeWidth={2.8} />
              <AppText variant="caption" tight numberOfLines={1} color={change.up ? colors.expense : colors.income} style={styles.changeText}>{change.label} vs last {unit}</AppText>
            </>
          )}
        </View>
      </View>
      <View style={styles.legendAmount}><Amount value={amount} size={14} fit /></View>
      {onPress && <Icon name="chevronRight" size={16} color={colors.muted} />}
    </View>
  );
  const label = `${name}, ${share} of spending${change ? `, ${change.up ? 'up' : 'down'} ${change.label} on last ${unit}` : ''}`;
  if (!onPress) return <View accessible accessibilityLabel={label}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Shows this bucket's payments" android_ripple={{ color: `${colors.text}14` }}>
      {body}
    </Pressable>
  );
}

function MixKey({ color, label, amount }: { color: string; label: string; amount: number }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.mixItem}>
      <View style={[styles.typeDot, { backgroundColor: color }]} />
      <AppText variant="caption" color="muted" numberOfLines={1} style={styles.mixLabel}>{label}</AppText>
      <Amount value={amount} size={13} unit={false} cents={false} fit />
    </View>
  );
}

function Highlight({ icon, tone, label, amount, note }: { icon: IconName; tone: 'accent' | 'income'; label: string; amount: number; note?: string }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const tint = tone === 'accent' ? colors.accent : colors.income;
  return (
    <Card tone={tone === 'accent' ? 'accent' : 'default'} padding="md">
      <View style={styles.highlight}>
        <View style={[styles.hlTile, { backgroundColor: tone === 'accent' ? colors.surface : colors.incomeSoft }]}><Icon name={icon} size={20} color={tint} /></View>
        <View style={styles.rowText}>
          <AppText variant="caption" color="muted" numberOfLines={1}>{label}</AppText>
          <Amount value={amount} size={20} color={tint} fit />
          {note ? <AppText variant="caption" color="muted" numberOfLines={2}>{note}</AppText> : null}
        </View>
      </View>
    </Card>
  );
}

const spoken = (santim: number) => `${Math.round(santim / 100).toLocaleString()} birr`;

/** One side of the debts card: the total still outstanding, then each person with a paid-back bar. */
function DebtList({ heading, total, debts, verb, hideAmounts }: { heading: string; total: number; debts: readonly Debt[]; verb: { start: string; back: string }; hideAmounts: boolean }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  return (
    <View style={styles.stack}>
      <AppText variant="overline" color="muted" accessibilityRole="header">{heading}</AppText>
      <AppText variant="subtitle">{total > 0 ? <><Amount value={total} size={16} /> still outstanding</> : 'All settled'}</AppText>
      {debts.slice(0, 5).map((d) => {
        const back = Math.min(d.repaid, d.principal);
        return (
          <View key={d.name} style={styles.row} accessible accessibilityLabel={hideAmounts ? `${d.name}: ${d.outstanding > 0 ? 'still outstanding' : 'settled'}` : `${d.name}: ${verb.start.toLowerCase()} ${spoken(d.principal)}, ${verb.back} ${spoken(back)}, ${d.outstanding > 0 ? `${spoken(d.outstanding)} outstanding` : 'settled'}`}>
            <View style={styles.rowText}>
              <AppText variant="subtitle" numberOfLines={1}>{d.name}</AppText>
              <AppText variant="caption" color="muted" numberOfLines={1}>{verb.start} <Amount value={d.principal} size={12} color={colors.muted} /> · {verb.back} <Amount value={back} size={12} color={colors.muted} /></AppText>
              <View style={styles.shareTrack}><View style={[styles.shareFill, { width: `${Math.min(100, Math.round((back / Math.max(d.principal, 1)) * 100))}%`, backgroundColor: colors.accent }]} /></View>
            </View>
            {d.outstanding > 0 ? <Amount value={d.outstanding} size={15} fit /> : <AppText variant="caption" color="muted">Settled</AppText>}
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    paceText: { lineHeight: 22 },
    flows: { flexDirection: 'row', gap: spacing.sm },
    flow: { flex: 1, minWidth: 0, borderRadius: radius.md, padding: spacing.md - 2, gap: 2 },
    flowHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    story: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    storyTile: { width: 30, height: 30, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 },
    storyText: { flex: 1, minWidth: 0, lineHeight: 21 },
    shareTrack: { height: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden', marginTop: 4 },
    shareFill: { height: '100%', borderRadius: radius.pill },
    sourceName: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    typeDot: { width: 10, height: 10, borderRadius: 5, flexShrink: 0 },
    salaryTag: { backgroundColor: colors.accentSoft, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
    tagText: { fontWeight: '700' },
    changeRow: { flexDirection: 'row', alignItems: 'center', gap: 2, flexWrap: 'wrap' },
    changeText: { fontWeight: '700' },
    switcher: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border, paddingHorizontal: spacing.xs },
    month: { flex: 1, minWidth: 0 },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    tile: { flexGrow: 1, flexBasis: 96, minWidth: 0, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border, padding: spacing.md + 2, gap: 4 },
    highlights: { gap: spacing.md },
    highlight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    hlTile: { width: 44, height: 44, borderRadius: radius.md - 2, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
    rowText: { flex: 1, minWidth: 0, gap: 1 },
    dot: { width: 10, height: 10, borderRadius: 5, flexShrink: 0 },
    legendIcon: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    back: { flexDirection: 'row', justifyContent: 'center' },
    caption: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    mix: { gap: spacing.sm },
    mixKey: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    mixItem: { flexDirection: 'row', alignItems: 'center', gap: 6, flexGrow: 1, flexBasis: 120, minWidth: 0 },
    mixLabel: { flexShrink: 1 },
    legendAmount: { flexShrink: 0, maxWidth: '38%', alignItems: 'flex-end' },
    numbers: { flexShrink: 0, maxWidth: '45%', alignItems: 'flex-end', gap: 2 },
    rank: { width: 24, flexShrink: 0 },
    rankText: { fontWeight: '800' },
    empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  });
