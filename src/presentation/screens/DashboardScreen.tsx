import { ReactNode, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AccountSummary } from '@/application/accounts';
import { greeting, timeAgo } from '@/application/format';
import { visibleSections } from '@/application/home-layout';
import { recentActivity } from '@/application/activity-view';
import { splitQuietBuckets } from '@/application/bucket-state';
import { movesFor } from '@/application/bucket-moves';
import { AttentionTarget, homeAttention, lastDaysSpend, weekChange } from '@/application/home-summary';
import { expectedSalary, forecast as buildForecast } from '@/application/forecast';
import { planCycle } from '@/application/pay-cycle';
import { SetupStep, SetupTarget } from '@/application/setup-steps';
import { Suggestion } from '@/application/suggestions';
import { isUnsorted, Transaction } from '@/domain/transaction';
import { AssistantSheet } from '../components/AssistantSheet';
import { PlanExplainSheet } from '../components/PlanExplainSheet';
import { computeInsights, monthRange } from '@/application/analytics/insights';
import { AffordSheet } from '../components/AffordSheet';
import { ComingUpCard } from '../components/ComingUpCard';
import { GoalsCard } from '../components/GoalsCard';
import { AccountsStrip } from '../components/AccountsStrip';
import { Amount } from '../components/Amount';
import { BucketCard } from '../components/BucketCard';
import { CoverSheet } from '../components/CoverSheet';
import { EqubCard } from '../components/EqubCard';
import { UpcomingBills } from '../components/UpcomingBills';
import { AttentionStrip } from '../components/AttentionStrip';
import { DeltaPill, WeekSpark } from '../components/charts';
import { PlanCard } from '../components/PlanCard';
import { SetupCard } from '../components/SetupCard';
import { NoticesSheet } from '../components/NoticesSheet';
import { TransactionRow } from '../components/TransactionRow';
import { useConfig } from '../config-context';
import { haptic } from '../haptics';
import { useLayout } from '../layout';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Distribute } from '../ui/Distribute';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { ListRow } from '../ui/ListRow';
import { InfoButton } from '../ui/InfoButton';
import { Screen } from '../ui/Screen';
import { SectionHeader } from '../ui/SectionHeader';

import { fmtDate } from '@/application/dates';
interface Props {
  transactions: Transaction[];
  isDemo: boolean;
  onSeeAll: () => void;
  onPick: (tx: Transaction) => void;
  onReviewUnsorted: () => void;
  /** Opens Activity showing one bucket's payments. */
  onOpenBucket: (bucketId: string, since?: Date) => void;
  /** Jumps to where an item on the attention strip can be fixed. */
  onAttention: (target: AttentionTarget) => void;
  /** Fills the app with sample data, for trying it before any bank messages are read. */
  onExploreDemo?: () => void;
  refreshing: boolean;
  onRefresh: () => void;
  lastSynced?: Date;
  onToggleHide: () => void;
  accounts: AccountSummary[];
  /** Money available across spending accounts, if known. */
  balance?: number;
  /** Guided setup checklist; hidden when empty or complete. */
  setup: readonly SetupStep[];
  onOpenSetup: (target: SetupTarget) => void;
  onDismissSetup: () => void;
  onSaveName: (name: string) => void;
  /** Things the app worked out and wants a yes or no on. */
  suggestions: readonly Suggestion[];
  onAcceptSuggestion: (s: Suggestion) => void;
  onDismissSuggestion: (s: Suggestion) => void;
  /** Opens Settings → Equb. Without it the Equb section is not drawn. */
  onOpenEqub?: () => void;
  /** Opens Settings → Goals & yearly costs. */
  onOpenGoals?: () => void;
  /** Opens Settings → Monthly commitments. */
  onOpenCommitments?: () => void;
  /** Moves money between buckets for the current period (covering an overspend), or undoes such a move. */
  onMoveMoney?: (periodStart: Date, from: string, to: string, amount: number) => void;
  onUndoMove?: (id: string) => void;
}

export function DashboardScreen({ transactions, isDemo, onSeeAll, onPick, onReviewUnsorted, onOpenBucket, onAttention, onExploreDemo, refreshing, onRefresh, lastSynced, onToggleHide, accounts, balance, setup, onOpenSetup, onDismissSetup, onSaveName, suggestions, onAcceptSuggestion, onDismissSuggestion, onOpenEqub, onMoveMoney, onUndoMove, onOpenGoals, onOpenCommitments }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { buckets, hideAmounts, budgetBase, budgetPeriod, fullName, home, savingsFromSalaryOnly, payday, bills, billsPaid, equbs, equbPaid, equbMissed, monthlyPayees, bucketMoves, goals, goalDeposits } = useConfig();
  const { compact, isWide } = useLayout();
  const { providers } = useConfig();
  const activeBanks = providers.filter((p) => p.enabled);
  const plan = useMemo(() => planCycle(transactions, { buckets, base: budgetBase, period: budgetPeriod, balance, savingsFromSalaryOnly, payWindow: payday, bills, billsPaid, equbs, equbPaid, bucketMoves, monthlyPayees, goals, goalDeposits, equbMissed }), [transactions, buckets, budgetBase, budgetPeriod, balance, savingsFromSalaryOnly, payday, bills, billsPaid, equbs, equbPaid, equbMissed, bucketMoves, monthlyPayees, goals, goalDeposits]);
  const { summary, cycle } = plan;
  const period = cycle.source === 'SALARY' ? 'cycle' : 'month';
  const periodLabel = cycle.source === 'SALARY' ? `Since ${fmtDate(cycle.start, { day: 'numeric', month: 'short' })}` : fmtDate(cycle.start, { month: 'long', year: 'numeric' });
  const recent = useMemo(() => recentActivity(transactions, 6), [transactions]);
  const now = new Date();
  const salary = useMemo(() => expectedSalary(transactions, payday, now), [transactions, payday]);
  const forecast = useMemo(() => buildForecast(plan, balance, now, { salary }), [plan, balance, salary]);
  const week = useMemo(() => lastDaysSpend(transactions, now), [transactions]);
  const weekDelta = useMemo(() => weekChange(transactions, now), [transactions]);
  const unsortedCount = useMemo(() => transactions.filter(isUnsorted).length, [transactions]);
  const attention = useMemo(() => homeAttention({ unsorted: unsortedCount, bills: plan.bills, buckets: summary.buckets }), [unsortedCount, plan.bills, summary.buckets]);
  // How far through the budget period we are, so each bucket can show where an even pace would be.
  const elapsed = cycle.daysTotal > 0 ? Math.min(cycle.dayNumber / cycle.daysTotal, 1) : undefined;
  const bucketGroups = useMemo(() => splitQuietBuckets(summary.buckets), [summary.buckets]);
  const [showQuiet, setShowQuiet] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [affordOpen, setAffordOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [explainOpen, setExplainOpen] = useState(false);
  const insights = useMemo(() => computeInsights(transactions, monthRange(now), buckets, now, budgetBase, savingsFromSalaryOnly), [transactions, buckets, budgetBase, savingsFromSalaryOnly]);
  const [covering, setCovering] = useState<string | null>(null);
  // Sample data never asks questions about the user's own money.
  const notices = isDemo ? [] : suggestions;
  const hasBalance = balance !== undefined;
  const heroValue = hasBalance ? balance! : summary.net;
  const hasData = transactions.length > 0;

  const budgetInfo = {
    title: 'Budget buckets',
    text: [
      `Each bucket gets a share of your ${budgetBase === 'SALARY' ? 'salary' : 'income'} as its limit for the ${period}. This ${period}'s base is ${summary.budgetBase <= 0 ? 'not known yet' : hideAmounts ? 'hidden while amounts are hidden' : `${(summary.budgetBase / 100).toLocaleString('en-US')} ETB`}.`,
      'Savings fills as you move money into savings. Change the shares in Settings → Budget buckets.',
    ],
  } as const;

  const bucketSection = (
    <View key="buckets" style={styles.sectionStack}>
      <SectionHeader title="Budget buckets" info={budgetInfo} />
      {plan.spendBudget > 0 && (
        <AppText variant="caption" color="muted">
          <Amount value={plan.spent} size={12} color={colors.text} /> spent of <Amount value={plan.spendBudget} size={12} color={colors.muted} /> planned{cycle.daysLeft > 0 ? ` · ${cycle.daysLeft} day${cycle.daysLeft === 1 ? '' : 's'} left` : ''}
        </AppText>
      )}
      {summary.baseEstimated && (
        <AppText variant="caption" color="muted">Limits use last {period}'s income of <Amount value={summary.budgetBase} size={12} color={colors.muted} /> until this {period}'s salary arrives.</AppText>
      )}
      <View style={styles.bucketList}>
        {(showQuiet ? summary.buckets : bucketGroups.active).map((b) => <BucketCard key={b.id} bucket={b} elapsed={elapsed} daysLeft={cycle.daysLeft} onPress={() => onOpenBucket(b.id, cycle.start)} onCover={onMoveMoney && !isDemo ? () => setCovering(b.id) : undefined} />)}
      </View>
      {bucketGroups.quiet.length > 0 && (
        <Button
          title={showQuiet ? 'Show fewer buckets' : `Show ${bucketGroups.quiet.length} more with nothing spent`}
          icon={showQuiet ? undefined : 'chevronDown'}
          variant="ghost"
          onPress={() => setShowQuiet((v) => !v)}
        />
      )}
      {onMoveMoney && onUndoMove && (
        <CoverSheet
          bucket={summary.buckets.find((b) => b.id === covering) ?? null}
          buckets={summary.buckets}
          moves={movesFor(bucketMoves, cycle.start)}
          onMove={(o) => { haptic.tap(); onMoveMoney(cycle.start, o.from, covering!, o.amount); }}
          onUndo={(m) => onUndoMove(m.id)}
          onClose={() => setCovering(null)}
        />
      )}
      {summary.uncategorizedSpend > 0 && (
        <Pressable onPress={onReviewUnsorted} accessibilityRole="button" accessibilityLabel="Sort spending that has no bucket yet" style={styles.unsorted}>
          <Icon name="tag" size={20} color={colors.warning} />
          <AppText variant="label" numberOfLines={2} style={styles.unsortedText}>
            <Amount value={summary.uncategorizedSpend} size={13} color={colors.text} /> isn't in a bucket yet
          </AppText>
          <AppText variant="label" color="accent" tight>Sort</AppText>
        </Pressable>
      )}
    </View>
  );

  const balanceSection = (
    <Card key="balance" tone="default" style={styles.heroCard}>
      <View style={styles.heroStack}>
        <View style={styles.heroLabelRow}>
          <View style={styles.heroTile}><Icon name={hasBalance ? 'wallet' : 'swap'} size={18} color={colors.accent} /></View>
          <AppText variant="label" color="muted" numberOfLines={1} style={styles.flex}>{hasBalance ? 'Available balance' : `Net this ${period}`}</AppText>
          <InfoButton
            title={hasBalance ? 'Available balance' : 'Net this ' + period}
            text={hasBalance ? 'The latest balance reported by each of your bank accounts and wallets, added together. Savings accounts are left out.' : `Money in minus money out so far this ${period}. Your balance appears once a bank message shows it.`}
          />
        </View>
        <Amount value={heroValue} size={compact ? 36 : 46} color={heroValue < 0 ? colors.expense : colors.text} fit />
        <View style={styles.periodPill}><AppText variant="caption" color="muted" tight numberOfLines={1}>{periodLabel}</AppText></View>

        <View style={styles.flows}>
          <View style={[styles.flow, { backgroundColor: colors.incomeSoft }]}>
            <Icon name="arrowDown" size={18} color={colors.income} strokeWidth={2.4} />
            <View style={styles.flowText}>
              <AppText variant="caption" color="muted" numberOfLines={1}>In</AppText>
              <Amount value={summary.income} size={16} color={colors.income} fit />
            </View>
          </View>
          <View style={[styles.flow, { backgroundColor: colors.expenseSoft }]}>
            <Icon name="arrowUp" size={18} color={colors.expense} strokeWidth={2.4} />
            <View style={styles.flowText}>
              <AppText variant="caption" color="muted" numberOfLines={1}>Spent</AppText>
              <Amount value={summary.expenses} size={16} color={colors.expense} fit />
            </View>
          </View>
          {summary.saved > 0 && (
            <View style={[styles.flow, { backgroundColor: colors.incomeSoft }]} accessible accessibilityLabel="Saved this period, kept apart from spending">
              <Icon name="piggy" size={18} color={colors.income} strokeWidth={2.4} />
              <View style={styles.flowText}>
                <AppText variant="caption" color="muted" numberOfLines={1}>Saved</AppText>
                <Amount value={summary.saved} size={16} color={colors.income} fit />
              </View>
            </View>
          )}
        </View>

        {(weekDelta.thisWeek > 0 || weekDelta.lastWeek > 0) && (
          <View style={styles.week}>
            <View style={styles.weekHead}>
              <AppText variant="label" color="muted" numberOfLines={1} style={styles.flex}>Last 7 days</AppText>
              <Amount value={weekDelta.thisWeek} size={14} fit />
            </View>
            <WeekSpark data={week} now={now} />
            <DeltaPill change={weekDelta.change} goodWhenDown suffix="vs the week before" />
          </View>
        )}

        {(summary.internalVolume > 0 || summary.salaryIncome > 0) && (
          <View style={styles.facts}>
            {summary.salaryIncome > 0 && <Fact icon="briefcase" tint={colors.accent}>Salary <Amount value={summary.salaryIncome} size={12} color={colors.accent} /></Fact>}
            
            {summary.internalVolume > 0 && <Fact icon="swap" tint={colors.internal}>Moved <Amount value={summary.internalVolume} size={12} color={colors.internal} /></Fact>}
          </View>
        )}
      </View>
    </Card>
  );

  const recentSection = (
    <View key="recent" style={styles.sectionStack}>
      <SectionHeader title="Recent activity" action={{ label: 'See all', onPress: onSeeAll }} />
      {recent.todayCount > 0 && (
        <AppText variant="caption" color="muted">
          Today: {recent.todayCount} payment{recent.todayCount === 1 ? '' : 's'}, <Amount value={recent.todaySpent} size={12} color={colors.text} /> spent
        </AppText>
      )}
      <Card padding="none">
        <View style={styles.recent}>
          {recent.sections.map((section, si) => (
            <View key={section.title}>
              <View style={[styles.day, si > 0 && styles.sep]}>
                <AppText variant="overline" color="muted" numberOfLines={1} accessibilityRole="header" style={styles.dayTitle}>{section.title}</AppText>
                {section.spent > 0 && <Amount value={-section.spent} size={12} color={colors.muted} fit />}
              </View>
              {section.data.map((t, i) => (
                <View key={t.id} style={i > 0 && styles.sep}>
                  <TransactionRow tx={t} onPress={onPick} />
                </View>
              ))}
            </View>
          ))}
          {recent.total > recent.shown && (
            <Pressable onPress={onSeeAll} accessibilityRole="button" accessibilityLabel={`See all ${recent.total} transactions`} android_ripple={{ color: `${colors.text}14` }} style={[styles.more, styles.sep]}>
              <AppText variant="label" color="accent" style={styles.dayTitle}>See all {recent.total.toLocaleString()} transactions</AppText>
              <Icon name="chevronRight" size={16} color={colors.accent} />
            </Pressable>
          )}
        </View>
      </Card>
    </View>
  );

  // The sections the user chose to show, in the order they chose. Accounts draws nothing until a balance is known.
  const nodes: Record<string, ReactNode> = {
    balance: balanceSection,
    accounts: accounts.some((a) => a.balance !== undefined) ? <AccountsStrip key="accounts" accounts={accounts} onOpen={() => onOpenSetup('accounts')} /> : null,
    plan: <PlanCard key="plan" plan={plan} onOpenCommitments={onOpenCommitments} onAfford={() => setAffordOpen(true)} onExplain={() => setExplainOpen(true)} onPickTransaction={onPick} />,
    coming: forecast ? <ComingUpCard key="coming" forecast={forecast} onAfford={() => setAffordOpen(true)} /> : null,
    goals: plan.goals.length > 0 ? <GoalsCard key="goals" goals={plan.goals} short={plan.goalsShort} onOpen={onOpenGoals} /> : null,
    bills: plan.bills.length > 0 ? <UpcomingBills key="bills" occurrences={plan.bills} reserved={plan.reserved} /> : null,
    equb: plan.equbs.length > 0 && onOpenEqub ? <EqubCard key="equb" statuses={plan.equbs} dueThisCycle={plan.equbDue} onOpen={onOpenEqub} /> : null,
    buckets: bucketSection,
    recent: recentSection,
  };

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <View style={styles.header}>
        <Avatar name={fullName} />
        <View style={styles.headerText}>
          <AppText variant="title" numberOfLines={1} accessibilityRole="header">{greeting()}{fullName ? `, ${fullName.split(' ')[0]}` : ''}</AppText>
          <AppText variant="caption" color={isDemo ? 'accent' : 'muted'} numberOfLines={1}>{isDemo ? 'Sample data, not your money' : lastSynced ? `Synced ${timeAgo(lastSynced)}` : 'Pull down to sync'}</AppText>
        </View>
        <IconButton icon="bell" label={notices.length > 0 ? `Notices, ${notices.length} new` : 'Notices'} tone="filled" badge={notices.length} onPress={() => { haptic.tap(); setNoticesOpen(true); }} />
        <IconButton icon={hideAmounts ? 'eyeOff' : 'eye'} label={hideAmounts ? 'Show amounts' : 'Hide amounts'} tone="filled" onPress={() => { haptic.tap(); onToggleHide(); }} />
      </View>
      <AssistantSheet visible={askOpen} onClose={() => setAskOpen(false)} plan={plan} insights={insights} balance={balance} />
      <PlanExplainSheet visible={explainOpen} onClose={() => setExplainOpen(false)} plan={plan} onPickTx={onPick} />
      <AffordSheet visible={affordOpen} onClose={() => setAffordOpen(false)} plan={plan} forecast={forecast} />
      <NoticesSheet visible={noticesOpen} onClose={() => setNoticesOpen(false)} suggestions={notices} onAccept={onAcceptSuggestion} onDismiss={onDismissSuggestion} />

      {!hasData && (
        <Card>
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Icon name="message" size={26} color={colors.accent} /></View>
            <AppText variant="title" align="center" accessibilityRole="header">{activeBanks.length === 0 ? 'Turn on a bank to begin' : 'Waiting for your first transactions'}</AppText>
            <AppText variant="body" color="muted" align="center">
              {activeBanks.length === 0
                ? 'BirrPulse reads messages only from the banks you switch on.'
                : `Reading messages from ${activeBanks.map((p) => p.label).join(', ')}. New ones appear here by themselves.`}
            </AppText>
            <View style={styles.emptyActions}>
              <Button title={activeBanks.length === 0 ? 'Choose banks' : 'Sync now'} icon={activeBanks.length === 0 ? 'bank' : 'sync'} onPress={activeBanks.length === 0 ? () => onOpenSetup('banks') : onRefresh} />
              {activeBanks.length > 0 && <Button title="Check my banks" icon="bank" variant="secondary" onPress={() => onOpenSetup('banks')} />}
              {onExploreDemo && <Button title="Explore with sample data" variant="ghost" onPress={onExploreDemo} />}
            </View>
          </View>
        </Card>
      )}

      {!isDemo && hasData && <SetupCard steps={setup} onOpen={onOpenSetup} onDismiss={onDismissSetup} onSaveName={onSaveName} />}

      {hasData && <ListRow title="Ask BirrPulse" subtitle="Plain answers about your money, on your phone" icon="sparkle" tone="accent" onPress={() => { haptic.tap(); setAskOpen(true); }} accessibilityHint="Opens questions and answers about your plan" />}

      {hasData && <AttentionStrip items={attention} onPress={(target) => (target.kind === 'bucket' ? onOpenBucket(target.id, cycle.start) : onAttention(target))} />}

      {hasData && <Distribute>{visibleSections(home).map((id) => nodes[id])}</Distribute>}
    </Screen>
  );
}

function Fact({ icon, tint, children }: { icon: 'briefcase' | 'piggy' | 'swap'; tint: string; children: React.ReactNode }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={14} color={tint} />
      <AppText variant="caption" color="muted" numberOfLines={1}>{children}</AppText>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    headerText: { flex: 1, minWidth: 0, gap: 1 },
    flex: { flex: 1, minWidth: 0 },
    week: { gap: spacing.sm, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md },
    weekHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    heroCard: { borderTopWidth: 3, borderTopColor: colors.accent },
    heroTile: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
    periodPill: { alignSelf: 'flex-start', backgroundColor: colors.surfaceAlt, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
    heroStack: { gap: spacing.xs + 2 },
    heroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginRight: -spacing.sm },
    flows: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm + 2, marginTop: spacing.md },
    flow: { flexGrow: 1, flexBasis: 120, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md + 2, borderRadius: radius.lg },
    flowText: { flex: 1, minWidth: 0, gap: 1 },
    facts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm + 4, marginTop: spacing.sm },
    fact: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
    sectionStack: { gap: spacing.md },
    bucketList: { gap: spacing.md },
    unsorted: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: `${colors.warning}55` },
    unsortedText: { flex: 1, minWidth: 0 },
    recent: { paddingHorizontal: spacing.md },
    day: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xs, paddingTop: spacing.md, paddingBottom: spacing.xs },
    dayTitle: { flex: 1, minWidth: 0 },
    more: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.xs },
    sep: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
    empty: { alignItems: 'stretch', gap: spacing.md },
    emptyActions: { gap: spacing.sm, marginTop: spacing.xs },
    emptyIcon: { alignSelf: 'center', width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  });
