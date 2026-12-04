import { ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { spokenAmount } from '@/application/format';
import { fixedCostsLine } from '@/application/home-extras';
import { monthlyLine } from '@/application/monthly-payments';
import { BudgetPlan } from '@/application/pay-cycle';
import { heroSpoken, heroWording, PlanView, weekLine } from '@/application/plan-views';
import { Transaction } from '@/domain/transaction';
import { useConfig } from '../config-context';
import { useLayout } from '../layout';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card, CardTone } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { InfoButton } from '../ui/InfoButton';
import { Segmented } from '../ui/Segmented';
import { IconName } from '../ui/icons';
import { Amount } from './Amount';
import { SpentToday } from './SpentToday';

import { fmtDate } from '@/application/dates';
const dayMonth = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short' });

/** The answer to "how much can I spend today?", worked out from the salary cycle and the current balance. */
export function PlanCard({ plan, onOpenCommitments, onAfford, onExplain, onPickTransaction }: { plan: BudgetPlan; /** Opens the step-by-step sum behind the safe-to-spend number. */ onExplain?: () => void; onOpenCommitments?: () => void; /** Opens a payment's details from the "Spent today" list. */ onPickTransaction?: (tx: Transaction) => void; /** Opens "Can I afford…?", which works with or without a known balance. */ onAfford?: () => void }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  const { compact } = useLayout();
  const { cycle } = plan;
  const [view, setView] = useState<PlanView>('TODAY');
  const salaryCycle = cycle.source === 'SALARY';
  const timePct = cycle.daysTotal > 0 ? Math.min(cycle.dayNumber / cycle.daysTotal, 1) : 0;
  const over = plan.remaining < 0;
  const week = view === 'WEEK' && cycle.daysLeft > 0;
  const tint = over || (week ? plan.weekLeft : plan.leftToday) < 0 ? colors.expense : colors.accent;

  const title = salaryCycle ? `Since payday, ${dayMonth(cycle.start)}` : `${fmtDate(cycle.start, { month: 'long' })} budget`;
  const subtitle = cycle.overdue
    ? 'Expected payday has passed'
    : cycle.expectedNow
    ? `Salary expected any day now · plan runs to ${dayMonth(cycle.end)}`
    : `Day ${cycle.dayNumber} of ${cycle.daysTotal} · ${cycle.daysLeft} day${cycle.daysLeft === 1 ? '' : 's'} left${salaryCycle ? ` until ~${dayMonth(cycle.end)}` : ''}`;

  if (plan.spendBudget <= 0) {
    return (
      <Card>
        <View style={styles.stack}>
          <View style={styles.emptyHead}>
            <View style={styles.emptyTile}><Icon name="target" size={20} color={colors.accent} /></View>
            <AppText variant="subtitle" numberOfLines={2} accessibilityRole="header" style={styles.flex}>{salaryCycle ? title : 'Daily plan'}</AppText>
          </View>
          <AppText variant="body" color="muted">
            {salaryCycle ? 'Your salary is in, but the bucket shares leave nothing to spend. Check Settings → Budget buckets.' : 'Once income arrives, this shows how much you can safely spend each day until the next one.'}
          </AppText>
        </View>
      </Card>
    );
  }

  const paceLabel = plan.pace === 'AHEAD' ? 'Too fast' : plan.pace === 'BEHIND' ? 'Under plan' : 'On track';
  const runway = plan.runwayDays === null ? 'Not known yet' : plan.runwayDays > 99 ? '99+ days' : `${plan.runwayDays} day${plan.runwayDays === 1 ? '' : 's'}`;
  // Day-to-day money: what is left of the plan once fixed costs (paid and still due) are taken off.
  const flexLeft = plan.flexibleBudget - plan.flexibleSpent;
  const flexOver = flexLeft < 0;
  const flexPct = plan.flexibleBudget > 0 ? Math.min(Math.max(plan.flexibleSpent, 0) / plan.flexibleBudget, 1) : plan.flexibleSpent > 0 ? 1 : 0;
  const hasFixed = plan.fixedSpent > 0 || plan.reserved > 0 || plan.monthlyItems.length > 0 || plan.commitments.length > 0;
  const fixedLine = fixedCostsLine(plan.commitments);
  const live = cycle.daysLeft > 0;
  const info = {
    title: 'How the daily plan works',
    text: [
      'Your plan is what the buckets allow you to spend this ' + (salaryCycle ? 'pay cycle' : 'month') + ', savings left out.',
      'Fixed costs are paid once: buckets marked Monthly fixed cost (Housing, Utilities and Education unless you change it), bills, equb contributions, and payments that recur every month. Their money is set aside from the first day, so it is never spread across the days, and paying them does not change what is safe to spend.',
      'What remains is your day-to-day money. Safe to spend today is that money divided by the days left, minus what you already spent today. The line on the bar is where an even pace would be.',
    ],
  };

  return (
    <Card>
      <View style={styles.stack}>
        <View style={styles.head}>
          <View style={styles.headText}>
            <AppText variant="subtitle" numberOfLines={2} accessibilityRole="header">{title}</AppText>
            <AppText variant="caption" color="muted" numberOfLines={2}>{subtitle}</AppText>
          </View>
          <InfoButton {...info} />
        </View>

        {live && (
          <Segmented
            label="Show safe to spend for"
            value={view}
            onChange={setView}
            options={[{ key: 'TODAY', label: 'Today' }, { key: 'WEEK', label: 'This week' }]}
          />
        )}

        <View style={styles.hero}>
          <View accessible accessibilityLabel={heroSpoken(week ? 'WEEK' : 'TODAY', live, live ? (week ? plan.weekLeft : plan.leftToday) : plan.remaining, hideAmounts)} style={styles.heroValue}>
            <AppText variant="label" color="muted">{heroWording(week ? 'WEEK' : 'TODAY', live).label}</AppText>
            <Amount value={Math.max(live ? (week ? plan.weekLeft : plan.leftToday) : plan.remaining, 0)} size={compact ? 34 : 44} color={tint} fit />
          </View>
          {week && (() => {
            const line = weekLine(plan.weekLeft, plan.weekDays);
            return (
              <AppText variant="caption" color={line.over ? 'expense' : 'muted'} numberOfLines={2}>
                {line.before}<Amount value={line.amount} size={12} cents={false} color={line.over ? colors.expense : colors.text} />{line.after}
              </AppText>
            );
          })()}
          {live && !week && (
            <AppText variant="caption" color={plan.leftToday < 0 ? 'expense' : 'muted'} numberOfLines={2}>
              {plan.leftToday < 0 ? (
                <>Over today's allowance by <Amount value={-plan.leftToday} size={12} color={colors.expense} /></>
              ) : plan.spentToday > 0 ? (
                <>Spent <Amount value={plan.spentToday} size={12} color={colors.text} /> of <Amount value={plan.dailyAllowance} size={12} color={colors.muted} /> today</>
              ) : (
                <>Daily allowance <Amount value={plan.dailyAllowance} size={12} color={colors.muted} /></>
              )}
            </AppText>
          )}
          {live && <AppText variant="caption" color="muted" numberOfLines={3}>{week ? 'What is left of your day-to-day money for the rest of this week, after fixed costs and savings.' : 'Your day-to-day money, spread over the days left, after fixed costs and savings.'}</AppText>}
          {live && onExplain && <Button title="How is this worked out?" variant="ghost" onPress={onExplain} />}
          {live && <SpentToday items={plan.todayItems} total={plan.spentToday} onPickTransaction={onPickTransaction} />}
          {live && onAfford && <Button title="Can I afford…?" icon="search" variant="ghost" onPress={onAfford} />}
        </View>

        <View style={styles.block}>
          <View style={styles.blockHead}>
            <AppText variant="label" numberOfLines={1} style={styles.flex}>Day-to-day spending</AppText>
            <AppText variant="caption" color={flexOver ? 'expense' : 'muted'} numberOfLines={1} style={styles.blockValue}>
              {flexOver ? 'Over by ' : 'Left '}<Amount value={Math.abs(flexLeft)} size={12} cents={false} color={flexOver ? colors.expense : colors.text} />
            </AppText>
          </View>
          <View
            style={styles.track}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`Day-to-day spending, ${Math.round(flexPct * 100)} percent of its budget used, ${Math.round(timePct * 100)} percent of the ${salaryCycle ? 'cycle' : 'month'} gone`}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(flexPct * 100) }}
          >
            <View style={[styles.fill, { width: `${flexPct * 100}%`, backgroundColor: flexOver ? colors.expense : plan.pace === 'AHEAD' ? colors.warning : colors.accent }]} />
            {timePct > 0 && timePct < 1 && <View style={[styles.marker, { left: `${timePct * 100}%` }]} />}
          </View>
          <AppText variant="caption" color="muted" numberOfLines={2}>
            Spent <Amount value={plan.flexibleSpent} size={12} cents={false} color={colors.text} /> of <Amount value={plan.flexibleBudget} size={12} cents={false} color={colors.muted} />
          </AppText>
        </View>

        {hasFixed && (
          <Pressable
            onPress={onOpenCommitments}
            disabled={!onOpenCommitments}
            accessibilityRole={onOpenCommitments ? 'button' : undefined}
            accessibilityLabel={`Fixed costs. ${plan.fixedSpent > 0 ? `${hideAmounts ? 'Amount hidden' : spokenAmount(plan.fixedSpent)} paid` : 'Nothing paid yet'}${plan.reserved > 0 ? `, ${hideAmounts ? 'amount hidden' : spokenAmount(plan.reserved)} set aside` : ''}. ${fixedLine}`}
            accessibilityHint={onOpenCommitments ? 'Opens your monthly commitments in Settings' : undefined}
            android_ripple={{ color: `${colors.text}14` }}
            style={({ pressed }) => [styles.fixed, pressed && styles.pressed]}
          >
            <View style={styles.fixedTile}><Icon name="repeat" size={16} color={colors.internal} /></View>
            <View style={styles.flex}>
              <AppText variant="label" numberOfLines={2}>Fixed costs <AppText variant="caption" color="muted">· rent, utilities, bills, equb</AppText></AppText>
              <AppText variant="caption" color="muted" numberOfLines={2}>
                {plan.fixedSpent > 0 ? <><Amount value={plan.fixedSpent} size={12} cents={false} color={colors.text} /> paid</> : 'Nothing paid yet'}
                {plan.reserved > 0 && <> · <Amount value={plan.reserved} size={12} cents={false} color={colors.text} /> set aside</>}
              </AppText>
              {(fixedLine || plan.monthlyItems.length > 0) && <AppText variant="caption" color="muted" numberOfLines={3}>{fixedLine || monthlyLine(plan.monthlyItems)}</AppText>}
            </View>
            {onOpenCommitments && <Icon name="chevronRight" size={18} color={colors.muted} />}
          </Pressable>
        )}

        <View style={styles.facts}>
          <Fact label="Pace" value={paceLabel} tint={plan.pace === 'AHEAD' ? colors.warning : plan.pace === 'BEHIND' ? colors.income : undefined} />
          <Fact label="Avg per day (day-to-day)" amount={plan.avgDailySpend} />
          <Fact label="Balance lasts" value={runway} tint={plan.runsOutBeforePayday ? colors.expense : undefined} />
        </View>

        {plan.runsOutBeforePayday && (
          <Notice tone="danger" icon="alert">
            At this pace your balance runs out in about {plan.runwayDays} day{plan.runwayDays === 1 ? '' : 's'}, before payday in {cycle.daysLeft}. Keeping to <Amount value={plan.dailyAllowance} size={13} color={colors.text} /> a day keeps you on plan.
          </Notice>
        )}
        {!plan.runsOutBeforePayday && plan.projectedOver && (
          <Notice tone="warning" icon="alert">
            At this rate you'd spend <Amount value={plan.projectedSpend} size={13} color={colors.text} /> this {salaryCycle ? 'cycle' : 'month'}, fixed costs included. Your plan is <Amount value={plan.spendBudget} size={13} color={colors.text} />.
          </Notice>
        )}
        {cycle.expectedNow && cycle.expectedFrom && <Notice tone="inset" icon="clock">Salary is due between {dayMonth(cycle.expectedFrom)} and {dayMonth(cycle.end)}. A new plan starts the day it arrives.</Notice>}
        {cycle.overdue && <Notice tone="inset" icon="clock">No new salary since {dayMonth(cycle.start)}. The plan restarts when it arrives.</Notice>}
        {plan.summary.baseEstimated && <Notice tone="inset" icon="info">Based on last {salaryCycle ? 'cycle' : 'month'}'s income of <Amount value={plan.summary.budgetBase} size={13} color={colors.text} /> until this {salaryCycle ? 'cycle' : 'month'}'s salary arrives.</Notice>}

        {plan.savingsTarget > 0 && (
          <View style={styles.savings}>
            <Icon name="piggy" size={18} color={colors.accent} />
            <AppText variant="caption" color="muted" numberOfLines={2} style={styles.flex}>
              Put aside this {salaryCycle ? 'cycle' : 'month'} (not counted as spending): <Amount value={plan.savingsDone} size={12} color={colors.accent} /> of <Amount value={plan.savingsTarget} size={12} color={colors.muted} />
            </AppText>
          </View>
        )}
      </View>
    </Card>
  );
}

/** One line of the facts list: label on the left, value on the right; wraps instead of clipping at large font sizes. */
function Fact({ label, value, amount, tint }: { label: string; value?: string; amount?: number; tint?: string }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  return (
    <View style={styles.fact}>
      <AppText variant="caption" color="muted" numberOfLines={2} style={styles.flex}>{label}</AppText>
      <View style={styles.factValue}>
        {amount !== undefined ? <Amount value={amount} size={14} cents={false} fit /> : <AppText variant="label" numberOfLines={1} color={tint ?? colors.text}>{value}</AppText>}
      </View>
    </View>
  );
}

function Notice({ tone, icon, children }: { tone: CardTone; icon: IconName; children: ReactNode }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const tint = tone === 'danger' ? colors.expense : tone === 'warning' ? colors.warning : colors.muted;
  return (
    <Card tone={tone} padding="md">
      <View style={styles.notice}>
        <Icon name={icon} size={20} color={tint} />
        <AppText variant="label" style={styles.noticeText}>{children}</AppText>
      </View>
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.lg },
    flex: { flex: 1, minWidth: 0 },
    head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginRight: -spacing.sm },
    headText: { flex: 1, minWidth: 0, gap: 2 },
    emptyHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    emptyTile: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    hero: { gap: spacing.xs },
    heroValue: { gap: 2 },
    block: { gap: spacing.sm },
    blockHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
    blockValue: { flexShrink: 0, maxWidth: '55%', textAlign: 'right' },
    track: { height: 12, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, justifyContent: 'center' },
    fill: { height: '100%', borderRadius: radius.pill },
    marker: { position: 'absolute', top: -3, width: 3, height: 16, borderRadius: 2, backgroundColor: colors.text, marginLeft: -1 },
    fixed: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
    pressed: { opacity: 0.7 },
    fixedTile: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: colors.internalSoft, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    facts: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
    fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 36, paddingVertical: spacing.xs },
    factValue: { flexShrink: 0, maxWidth: '55%', alignItems: 'flex-end' },
    notice: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    noticeText: { flex: 1, minWidth: 0, fontWeight: '500', lineHeight: 19 },
    savings: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  });
