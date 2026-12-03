import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { birr } from '@/application/equb-form';
import { formatDay, parseDay } from '@/application/equb';
import { Goal, GOAL_KINDS, GoalDeposit, GoalStatus } from '@/application/goals';
import { checkGoalDraft, GOAL_STATE_LABEL, GoalDraft, goalTimeLeft, suggestPayments } from '@/application/goals-form';
import { Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { Palette, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Group, ListRow } from '../../ui/ListRow';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { TextField } from '../../ui/TextField';
import { Wrap } from './parts';

import { fmtDate } from '@/application/dates';
export const longDay = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
export const birrInput = (t: string) => t.replace(/[^0-9.,]/g, '').slice(0, 12);
export type Money = (s: Santim) => string;
export const makeMoney = (hide: boolean): Money => (s) => (hide ? '•••• ETB' : birr(s));

interface FormProps {
  draft: GoalDraft | null;
  setDraft: (d: GoalDraft | null) => void;
  onSave: (g: Goal) => void;
  onDelete: (g: Pick<Goal, 'id' | 'name'>) => void;
}

/** Add or edit a goal. Only a name and a target are required; the due day starts at a sensible default. */
export function GoalForm({ draft, setDraft, onSave, onDelete }: FormProps) {
  const { styles } = useThemedStyles(makeStyles);
  const { goal, errors } = draft ? checkGoalDraft(draft) : { goal: undefined, errors: {} as Record<string, string> };
  const set = (patch: Partial<GoalDraft>) => draft && setDraft({ ...draft, ...patch });
  const due = parseDay(draft?.due) ?? new Date();
  const hint = GOAL_KINDS.find((k) => k.key === draft?.kind)?.hint;
  const missing = draft && !goal && Object.keys(errors).length === 0;

  const pickDue = () =>
    DateTimePickerAndroid.open({
      mode: 'date',
      value: due,
      // A goal that is still being set up needs a day to come.
      minimumDate: draft?.id ? undefined : new Date(),
      onChange: (event, date) => {
        if (event.type === 'set' && date) set({ due: formatDay(date) });
      },
    });

  return (
    <Sheet
      visible={!!draft}
      onClose={() => setDraft(null)}
      title={draft?.id ? 'Edit goal' : 'New goal'}
      footer={
        <View style={styles.stack}>
          {missing && <AppText variant="caption" color="muted" align="center">Add a name and a target to save.</AppText>}
          <Button title="Save goal" icon="check" disabled={!goal} onPress={() => goal && onSave(goal)} />
          {draft?.id && <Button title="Delete goal" icon="trash" variant="danger" onPress={() => onDelete({ id: draft.id!, name: draft.name.trim() || 'this goal' })} />}
        </View>
      }
    >
      {draft && (
        <View style={styles.stack}>
          <AppText variant="label" color="muted">Kind</AppText>
          <Segmented label="Kind" value={draft.kind} onChange={(kind) => set({ kind })} options={GOAL_KINDS.map((k) => ({ key: k.key, label: k.label }))} />
          {hint && <AppText variant="caption" color="muted">{hint}</AppText>}

          <TextField label="Name" value={draft.name} onChangeText={(name) => set({ name: name.slice(0, 40) })} placeholder={draft.kind === 'YEARLY' ? 'e.g. School fees' : 'e.g. New phone'} autoCapitalize="words" error={errors.name} />
          <TextField label="Target" value={draft.target} onChangeText={(t) => set({ target: birrInput(t) })} keyboardType="decimal-pad" placeholder="e.g. 15000" suffix="ETB" error={errors.target} />

          <View style={styles.field}>
            <AppText variant="label" color="muted">{draft.kind === 'YEARLY' ? 'Next due' : 'Needed by'}</AppText>
            <Button title={longDay(due)} icon="calendar" variant="secondary" onPress={pickDue} />
            {errors.due && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">{errors.due}</AppText>}
          </View>

          <TextField
            label="Already saved (optional)"
            value={draft.saved}
            onChangeText={(t) => set({ saved: birrInput(t) })}
            keyboardType="decimal-pad"
            placeholder="0"
            suffix="ETB"
            error={errors.saved}
            info={{ title: 'Already saved', text: 'Money you had already put aside for this before adding it here. It counts towards the target from day one.' }}
          />
        </View>
      )}
    </Sheet>
  );
}

interface AmountProps {
  status?: GoalStatus;
  mode: 'in' | 'out';
  value: string;
  setValue: (v: string) => void;
  money: Money;
  onClose: () => void;
  onSave: (amount: Santim) => void;
  quick: Santim[];
}

/** A custom amount to put aside or take out. Taking out is capped at what is in the envelope. */
export function AmountSheet({ status: s, mode, value, setValue, money, onClose, onSave, quick }: AmountProps) {
  const { styles } = useThemedStyles(makeStyles);
  const parsed = parse(value);
  const cap = mode === 'out' ? s?.funded ?? 0 : undefined;
  const bad = value.trim() !== '' && (parsed === null || parsed <= 0 || (cap !== undefined && parsed > cap));
  const error = bad ? (cap !== undefined && parsed && parsed > cap ? `Only ${money(cap)} is put aside` : 'Enter an amount like 500 or 250.50') : undefined;
  const ok = !!parsed && parsed > 0 && !bad;
  return (
    <Sheet
      visible={!!s}
      onClose={onClose}
      title={s ? `${mode === 'in' ? 'Put aside for' : 'Take out of'} ${s.goal.name}` : undefined}
      footer={<Button title={mode === 'in' ? 'Put aside' : 'Take out'} icon="check" disabled={!ok} onPress={() => ok && onSave(parsed!)} />}
    >
      <View style={styles.stack}>
        <TextField label="Amount" value={value} onChangeText={(t) => setValue(birrInput(t))} keyboardType="decimal-pad" placeholder="e.g. 500" suffix="ETB" error={error} autoFocus />
        {quick.length > 0 && (
          <Wrap>
            {quick.map((q) => <Chip key={q} label={money(q)} accessibilityPrefix="Use" onPress={() => setValue(String(q % 100 === 0 ? q / 100 : (q / 100).toFixed(2)))} />)}
          </Wrap>
        )}
        {mode === 'out' && <AppText variant="caption" color="muted">Use this when you needed the money. It stays in the history.</AppText>}
      </View>
    </Sheet>
  );
}

const parse = (t: string): Santim | null => {
  const clean = t.replace(/,/g, '').trim();
  if (clean === '') return null;
  return /^\d+(\.\d{0,2})?$/.test(clean) ? Math.round(parseFloat(clean) * 100) : null;
};

interface PayProps {
  status?: GoalStatus;
  goals: Goal[];
  transactions: Transaction[];
  money: Money;
  onClose: () => void;
  /** The payment picked, or undefined for cash. */
  onPick: (tx?: Transaction) => void;
}

/** Which payment settled a goal: recent debits, those near the target first, or cash. */
export function PaySheet({ status: s, goals, transactions, money, onClose, onPick }: PayProps) {
  const { styles } = useThemedStyles(makeStyles);
  const yearly = s?.goal.kind === 'YEARLY';
  const list = useMemo(() => (s ? suggestPayments(transactions, s.goal.target, goals) : []), [s, goals, transactions]);
  return (
    <Sheet visible={!!s} onClose={onClose} title={s ? (yearly ? `${s.goal.name} paid` : `${s.goal.name} bought`) : undefined} footer={<Button title="I paid in cash" icon="wallet" variant="secondary" onPress={() => onPick(undefined)} />}>
      <View style={styles.stack}>
        <AppText variant="label" color="muted">{list.length ? 'Pick the payment' : 'No recent payments to pick from'}</AppText>
        {list.length > 0 && (
          <Group>
            {list.map(({ tx, near }) => (
              <ListRow
                key={tx.id}
                icon={near ? 'check' : 'swap'}
                tone={near ? 'accent' : 'default'}
                title={tx.counterparty?.trim() || 'Payment'}
                subtitle={`${longDay(tx.occurredAt)}${near ? ' · Close to the target' : ''}`}
                value={money(tx.amount + (tx.fee ?? 0))}
                onPress={() => onPick(tx)}
                accessibilityHint="Marks it paid with this payment"
              />
            ))}
          </Group>
        )}
        {s && <AppText variant="caption" color="muted">{yearly ? 'The due day moves on a year. The payment is not counted as this month\'s spending.' : 'The goal moves to Completed.'}</AppText>}
      </View>
    </Sheet>
  );
}

interface DetailsProps {
  status?: GoalStatus;
  deposits: GoalDeposit[];
  money: Money;
  undoText?: string;
  onUndo: () => void;
  onClose: () => void;
  onRemove: (d: GoalDeposit) => void;
  onEdit: () => void;
}

/** Numbers and deposit history for one goal; each deposit can be removed. */
export function GoalDetails({ status: s, deposits, money, undoText, onUndo, onClose, onRemove, onEdit }: DetailsProps) {
  const { styles } = useThemedStyles(makeStyles);
  const mine = useMemo(() => (s ? deposits.filter((d) => d.goalId === s.goal.id).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)) : []), [s, deposits]);
  return (
    <Sheet visible={!!s} onClose={onClose} title={s?.goal.name} footer={<Button title="Edit goal" variant="secondary" onPress={onEdit} />}>
      {s && (
        <View style={styles.stack}>
          <Card tone="inset" padding="md">
            <View style={styles.stats}>
              <Stat label="Put aside" value={money(s.funded)} />
              <Stat label="Target" value={money(s.goal.target)} />
              <Stat label="Still needed" value={money(s.remaining)} />
              <Stat label="Status" value={s.goal.doneAt ? GOAL_STATE_LABEL.DONE : GOAL_STATE_LABEL[s.state]} />
              <Stat label="Due" value={longDay(s.due)} />
              <Stat label="Time" value={s.goal.doneAt ? 'Finished' : goalTimeLeft(s)} />
            </View>
          </Card>
          {undoText && (
            <View style={styles.undo} accessibilityLiveRegion="polite">
              <AppText variant="label" style={styles.flex}>{undoText}</AppText>
              <Chip label="Undo" icon="undo" onPress={onUndo} />
            </View>
          )}
          <AppText variant="overline" color="muted" accessibilityRole="header">History</AppText>
          {mine.length === 0 && s.goal.saved === 0 ? (
            <AppText variant="caption" color="muted">Nothing put aside yet.</AppText>
          ) : (
            <Group>
              {s.goal.saved > 0 && <ListRow icon="piggy" title="Saved before" subtitle="Added with the goal" value={money(s.goal.saved)} chevron={false} />}
              {mine.map((d) => (
                <ListRow
                  key={d.id}
                  icon={d.amount > 0 ? 'arrowDown' : 'arrowUp'}
                  tone={d.amount > 0 ? 'accent' : 'default'}
                  title={d.amount > 0 ? 'Put aside' : 'Taken out'}
                  subtitle={longDay(parseDay(d.at) ?? new Date())}
                  value={`${d.amount > 0 ? '+' : '-'}${money(Math.abs(d.amount))}`}
                  chevron={false}
                  trailing={<Chip label="Remove" icon="close" accessibilityPrefix={`${d.amount > 0 ? 'Put aside' : 'Taken out'} ${money(Math.abs(d.amount))} on ${d.at}`} onPress={() => onRemove(d)} />}
                />
              ))}
            </Group>
          )}
        </View>
      )}
    </Sheet>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.stat}>
      <AppText variant="caption" color="muted" numberOfLines={1}>{label}</AppText>
      <AppText variant="subtitle" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{value}</AppText>
    </View>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    flex: { flex: 1, minWidth: 0 },
    field: { gap: spacing.xs + 2 },
    undo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
    stat: { width: '50%', paddingRight: spacing.sm, gap: 2 },
  });
