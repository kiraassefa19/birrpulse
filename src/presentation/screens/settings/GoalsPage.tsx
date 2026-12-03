import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { formatDay, parseDay } from '@/application/equb';
import { addDeposit, finishGoal, Goal, GoalDeposit, goalStatus, GoalState, GoalStatus, MAX_GOALS, payYearly, removeDeposit } from '@/application/goals';
import { GOAL_STATE_LABEL, goalTimeLeft, goalToDraft, GoalDraft, monthlyToPutAside, newGoalDraft } from '@/application/goals-form';
import { planFromSettings } from '@/application/plan-from-settings';
import { Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { Amount } from '../../components/Amount';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { IconName } from '../../ui/icons';
import { Group, ListRow } from '../../ui/ListRow';
import { AmountSheet, GoalDetails, GoalForm, longDay, makeMoney, Money, PaySheet } from './GoalSheets';
import { Page } from './parts';
import { PageProps } from './types';

type Props = PageProps & { transactions: Transaction[]; balance?: number };

/** What the card can take back with Undo: the goal lists as they were before the last tap. */
interface Undo {
  goalId: string;
  text: string;
  goals: Goal[];
  goalDeposits: GoalDeposit[];
}

const TONE: Record<GoalState, { color: keyof Palette; icon: IconName }> = {
  FUNDED: { color: 'income', icon: 'check' },
  ON_TRACK: { color: 'income', icon: 'check' },
  BEHIND: { color: 'warning', icon: 'clock' },
  OVERDUE: { color: 'expense', icon: 'alert' },
  DONE: { color: 'muted', icon: 'check' },
};

/**
 * Goals & yearly costs. Saving goals come out of the Savings share; yearly costs get a steady monthly share taken from
 * the plan. Each card says what to put aside this month and offers the one tap that does it.
 */
export function GoalsPage({ settings, onChange, onBack, transactions, balance }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { goals, goalDeposits } = settings;
  const [draft, setDraft] = useState<GoalDraft | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [amountFor, setAmountFor] = useState<{ id: string; mode: 'in' | 'out' } | null>(null);
  const [amountText, setAmountText] = useState('');
  const [payId, setPayId] = useState<string | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [showDone, setShowDone] = useState(false);
  const money = makeMoney(settings.hideAmounts);

  const plan = useMemo(() => planFromSettings(transactions, settings, { balance }), [transactions, settings, balance]);
  const open = plan.goals;
  const done = useMemo(() => goals.filter((g) => g.doneAt).map((g) => goalStatus(g, goalDeposits)), [goals, goalDeposits]);
  const find = (id: string | null) => (id ? [...open, ...done].find((s) => s.goal.id === id) : undefined);
  const details = find(detailsId);
  const amountStatus = find(amountFor?.id ?? null);
  const payStatus = find(payId);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(t);
  }, [undo]);

  const change = (next: { goals?: Goal[]; goalDeposits?: GoalDeposit[] }, undoText?: string, goalId?: string) => {
    setUndo(undoText && goalId ? { goalId, text: undoText, goals, goalDeposits } : null);
    onChange({ ...settings, ...next });
  };
  const doUndo = () => {
    if (!undo) return;
    onChange({ ...settings, goals: undo.goals, goalDeposits: undo.goalDeposits });
    setUndo(null);
  };

  const deposit = (s: GoalStatus, amount: Santim) => {
    if (amount === 0) return;
    change({ goalDeposits: addDeposit(goalDeposits, s.goal.id, amount, new Date()) }, amount > 0 ? `${money(amount)} put aside` : `${money(-amount)} taken out`, s.goal.id);
  };
  const settle = (s: GoalStatus, tx?: Transaction) => {
    const on = tx?.occurredAt ?? new Date();
    if (s.goal.kind === 'YEARLY') {
      const r = payYearly(s.goal, goalDeposits, tx ? tx.amount + (tx.fee ?? 0) : s.goal.target, on, tx?.id);
      // The new year starts from the payment, so "on track" is judged against the year ahead.
      change({ goals: goals.map((g) => (g.id === s.goal.id ? r.goal : g)), goalDeposits: r.deposits }, `Paid. Next due ${longDay(parseDay(r.goal.due) ?? on)}`, s.goal.id);
    } else {
      const r = finishGoal(s.goal, goalDeposits, on, tx?.id);
      change({ goals: goals.map((g) => (g.id === s.goal.id ? r.goal : g)), goalDeposits: r.deposits }, `${s.goal.name} marked done`, s.goal.id);
    }
    setPayId(null);
    setDetailsId(null);
  };
  const save = (g: Goal) => {
    change({ goals: goals.some((x) => x.id === g.id) ? goals.map((x) => (x.id === g.id ? g : x)) : [...goals, g] });
    setDraft(null);
  };
  const remove = (g: Pick<Goal, 'id' | 'name'>) =>
    Alert.alert(`Delete ${g.name}?`, 'The goal and its history are removed. Bank payments stay in Activity.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          change({ goals: goals.filter((x) => x.id !== g.id), goalDeposits: goalDeposits.filter((d) => d.goalId !== g.id) });
          setDraft(null);
          setDetailsId(null);
        },
      },
    ]);
  const edit = (g: Goal) => {
    setDetailsId(null);
    setDraft(goalToDraft(g));
  };
  const openAmount = (s: GoalStatus, mode: 'in' | 'out') => {
    setAmountText('');
    setAmountFor({ id: s.goal.id, mode });
  };
  const full = goals.length >= MAX_GOALS;
  const add = () => setDraft(newGoalDraft());

  return (
    <Page
      title="Goals & yearly costs"
      subtitle={open.length ? `${open.length} open` : 'Save for something, set aside for the year'}
      onBack={onBack}
      info={{
        title: 'Goals & yearly costs',
        text: [
          'A saving goal is something you save up for once, like a phone, a wedding or an emergency fund. It is paid from your Savings share, and BirrPulse warns you when your goals need more each month than Savings gives.',
          'A yearly cost comes round every year: school fees, insurance, Eid or a car service. A steady share is set aside from your plan each month, so the big payment does not wreck one month.',
          'Tap Put aside once a month to record what you set aside. BirrPulse never moves real money: the envelope is your record of it.',
          'When a yearly cost is paid, choose the payment. The due day moves on a year and that payment is not counted as this month\'s spending.',
        ],
      }}
    >
      {plan.goalsShort > 0 && (
        <Card tone="warning">
          <View style={styles.line} accessible accessibilityLabel={`Your saving goals need ${money(plan.goalsMonthly)} a month, ${money(plan.goalsShort)} more than your Savings share gives`}>
            <Icon name="alert" size={20} color={colors.warning} />
            <View style={styles.flex}>
              <AppText variant="subtitle">Goals need more than Savings</AppText>
              <AppText variant="caption" color="muted">{`They need ${money(plan.goalsMonthly)} a month. That is ${money(plan.goalsShort)} more than your Savings share.`}</AppText>
            </View>
          </View>
        </Card>
      )}

      {open.length === 0 ? (
        <Card tone="inset">
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Icon name="flag" size={28} color={colors.accent} /></View>
            <AppText variant="subtitle" align="center">No goals yet</AppText>
            <AppText variant="caption" color="muted" align="center">Save for a phone, or set aside for school fees.</AppText>
            <Button title="Add goal" icon="plus" disabled={full} onPress={add} />
          </View>
        </Card>
      ) : (
        open.map((s) => (
          <GoalCard
            key={s.goal.id}
            status={s}
            money={money}
            undo={undo?.goalId === s.goal.id ? undo : undefined}
            onUndo={doUndo}
            onPutAside={(amount) => deposit(s, amount)}
            onOther={() => openAmount(s, 'in')}
            onTakeOut={() => openAmount(s, 'out')}
            onSettle={() => setPayId(s.goal.id)}
            onOpen={() => setDetailsId(s.goal.id)}
            onEdit={() => edit(s.goal)}
          />
        ))
      )}

      {open.length > 0 && (
        <>
          <Button title="Add another goal" icon="plus" variant="secondary" disabled={full} onPress={add} />
          {full && <AppText variant="caption" color="muted" align="center">You can keep up to {MAX_GOALS} goals.</AppText>}
        </>
      )}

      {done.length > 0 && (
        <View style={styles.stack}>
          <Pressable
            onPress={() => setShowDone((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={`Completed, ${done.length}`}
            accessibilityState={{ expanded: showDone }}
            android_ripple={{ color: `${colors.text}14` }}
            style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
          >
            <AppText variant="overline" color="muted" style={styles.flex}>Completed ({done.length})</AppText>
            <Icon name={showDone ? 'chevronDown' : 'chevronRight'} size={20} color={colors.muted} />
          </Pressable>
          {showDone && (
            <Group>
              {done.map((s) => (
                <ListRow key={s.goal.id} icon="check" title={s.goal.name} subtitle={`Done ${longDay(parseDay(s.goal.doneAt) ?? new Date())}`} value={money(s.goal.target)} onPress={() => setDetailsId(s.goal.id)} />
              ))}
            </Group>
          )}
        </View>
      )}

      <GoalDetails
        status={details}
        deposits={goalDeposits}
        money={money}
        undoText={undo && undo.goalId === detailsId ? undo.text : undefined}
        onUndo={doUndo}
        onClose={() => setDetailsId(null)}
        onRemove={(d) => change({ goalDeposits: removeDeposit(goalDeposits, d.id) }, `${money(Math.abs(d.amount))} removed`, d.goalId)}
        onEdit={() => details && edit(details.goal)}
      />
      <GoalForm draft={draft} setDraft={setDraft} onSave={save} onDelete={remove} />
      <AmountSheet
        status={amountStatus}
        mode={amountFor?.mode ?? 'in'}
        value={amountText}
        setValue={setAmountText}
        money={money}
        quick={amountStatus && amountFor?.mode === 'in' ? [...new Set([monthlyToPutAside(amountStatus), amountStatus.remaining].filter((q) => q > 0))] : amountStatus && amountStatus.funded > 0 ? [amountStatus.funded] : []}
        onClose={() => setAmountFor(null)}
        onSave={(amount) => {
          if (amountStatus && amountFor) deposit(amountStatus, amountFor.mode === 'in' ? amount : -amount);
          setAmountFor(null);
        }}
      />
      <PaySheet status={payStatus} goals={goals} transactions={transactions} money={money} onClose={() => setPayId(null)} onPick={(tx) => payStatus && settle(payStatus, tx)} />
    </Page>
  );
}

interface CardProps {
  status: GoalStatus;
  money: Money;
  undo?: Undo;
  onUndo: () => void;
  onPutAside: (amount: Santim) => void;
  onOther: () => void;
  onTakeOut: () => void;
  onSettle: () => void;
  onOpen: () => void;
  onEdit: () => void;
}

/** One goal: what it is, how far along, what to put aside this month, and the one action that matters now. */
function GoalCard({ status: s, money, undo, onUndo, onPutAside, onOther, onTakeOut, onSettle, onOpen, onEdit }: CardProps) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { goal } = s;
  const yearly = goal.kind === 'YEARLY';
  const tone = TONE[s.state];
  const need = monthlyToPutAside(s);
  const funded = s.funded >= goal.target;
  const kindLabel = yearly ? 'Yearly cost' : 'Saving goal';
  const timeText = goalTimeLeft(s);
  const monthText = funded ? 'Fully put aside' : s.thisPeriod >= s.monthly ? `This month's ${money(s.monthly)} is put aside` : `Put aside ${money(s.monthly)} a month · ${money(s.thisPeriod)} so far`;
  const settleLabel = yearly ? 'Mark paid' : 'Done / bought';
  const percent = Math.round(s.progress * 100);

  return (
    <Card>
      <View style={styles.stack}>
        <View style={styles.head}>
          <Pressable
            onPress={onOpen}
            accessibilityRole="button"
            accessibilityLabel={`${goal.name}, ${kindLabel}, ${GOAL_STATE_LABEL[s.state]}, ${percent} percent`}
            accessibilityHint="Opens history and details"
            android_ripple={{ color: `${colors.text}14` }}
            style={({ pressed }) => [styles.headMain, pressed && styles.pressed]}
          >
            <View style={styles.tile}><Icon name={yearly ? 'repeat' : 'flag'} size={20} color={colors.accent} /></View>
            <View style={styles.flex}>
              <AppText variant="subtitle" numberOfLines={2}>{goal.name}</AppText>
              <AppText variant="caption" color="muted" numberOfLines={1}>{kindLabel}</AppText>
            </View>
            <Icon name="chevronRight" size={20} color={colors.muted} />
          </Pressable>
          <IconButton icon="more" label={`Edit ${goal.name}`} onPress={onEdit} />
        </View>

        <View style={styles.progress}>
          <View style={styles.progressText}>
            <AppText variant="label" style={styles.flex}><Amount value={s.funded} size={14} cents={false} unit={false} /> of <Amount value={goal.target} size={14} cents={false} /></AppText>
            <View style={styles.tag} accessible accessibilityLabel={`Status: ${GOAL_STATE_LABEL[s.state]}`}>
              <Icon name={tone.icon} size={14} color={colors[tone.color]} />
              <AppText variant="label" color={tone.color} numberOfLines={1}>{GOAL_STATE_LABEL[s.state]}</AppText>
            </View>
          </View>
          <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`${goal.name} saved`} accessibilityValue={{ min: 0, max: 100, now: percent, text: `${percent} percent` }}>
            <View style={[styles.fill, { width: `${percent}%` }]} />
          </View>
        </View>

        <View style={styles.line} accessible accessibilityLabel={`Due ${longDay(s.due)}, ${timeText}`}>
          <Icon name="calendar" size={18} color={colors.muted} />
          <AppText variant="label" color={s.state === 'OVERDUE' ? 'expense' : 'text'} style={styles.flex}>{`${longDay(s.due)} · ${timeText}`}</AppText>
        </View>
        <View style={styles.line}>
          <Icon name={funded || s.thisPeriod >= s.monthly ? 'check' : 'clock'} size={18} color={funded || s.thisPeriod >= s.monthly ? colors.income : colors.muted} />
          <AppText variant="label" color="muted" style={styles.flex}>{monthText}</AppText>
        </View>

        {undo ? (
          <View style={styles.line} accessibilityLiveRegion="polite">
            <Icon name="check" size={18} color={colors.income} />
            <AppText variant="label" style={styles.flex}>{undo.text}</AppText>
            <Chip label="Undo" icon="undo" accessibilityPrefix={goal.name} onPress={onUndo} />
          </View>
        ) : (
          <>
            {need > 0 ? <Button title={`Put aside ${money(need)}`} icon="plus" onPress={() => onPutAside(need)} /> : funded ? <Button title={settleLabel} icon="check" onPress={onSettle} /> : null}
            <View style={styles.wrap}>
              {!funded && <Chip label="Other amount" accessibilityPrefix={goal.name} onPress={onOther} />}
              {s.funded > 0 && <Chip label="Take out" accessibilityPrefix={goal.name} onPress={onTakeOut} />}
              {!funded && <Chip label={settleLabel} icon="check" accessibilityPrefix={goal.name} onPress={onSettle} />}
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
    flex: { flex: 1, minWidth: 0 },
    empty: { alignItems: 'stretch', gap: spacing.sm },
    emptyIcon: { alignSelf: 'center', width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    headMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, borderRadius: radius.md },
    pressed: { opacity: 0.85 },
    tile: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    progress: { gap: spacing.xs + 2 },
    progressText: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    tag: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 0 },
    track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.income },
    line: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, borderRadius: radius.md },
  });
