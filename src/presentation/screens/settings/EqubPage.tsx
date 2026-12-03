import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Fragment, ReactNode, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Equb, EQUB_FREQUENCIES, equbPaidKey, EqubRound, equbStatuses, EqubStatus, formatDay, MAX_EQUB_MEMBERS, parseDay, roundDue } from '@/application/equb';
import { birr, checkEqubDraft, EqubDraft, equbLine, equbToDraft, movesMarkedRounds, newEqubDraft, recentPayees, roundsToShow, roundToMark, startedBeforeToday } from '@/application/equb-form';
import { equbCostView, equbDueLabel, EqubLinePart, equbPayoutLine, equbRoundActions, equbRoundLabel, equbTone, EqubTone, joinLine, shortDay, sortEqubsByUrgency, withMissed } from '@/application/equb-view';
import { equbSummary } from '@/application/equb-summary';
import { Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { Amount } from '../../components/Amount';
import { useLookups } from '../../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { IconName } from '../../ui/icons';
import { Group, ListRow, RowTone } from '../../ui/ListRow';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { TextField } from '../../ui/TextField';
import { Page, SwitchRow, Wrap } from './parts';
import { PageProps } from './types';

import { fmtDate } from '@/application/dates';
type Props = PageProps & { transactions: Transaction[] };

/** sanitizeEqubs keeps at most this many. */
const MAX_EQUBS = 20;
const longDay = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
const numbers = (t: string, max: number) => t.replace(/[^0-9]/g, '').slice(0, max);
const birrInput = (t: string) => t.replace(/[^0-9.,]/g, '').slice(0, 12);

// The same tones as Home's equb card, so a late equb looks late everywhere.
const TONE_COLOR: Record<EqubTone, keyof Palette> = { bad: 'expense', warn: 'warning', done: 'income', ok: 'text' };
const TONE_ICON: Record<EqubTone, IconName> = { bad: 'alert', warn: 'clock', done: 'check', ok: 'calendar' };

/** What the card can take back with Undo: the equb lists as they were before the last tap. */
interface Undo {
  equbId: string;
  text: string;
  equbs: Equb[];
  equbPaid: string[];
  equbMissed: string[];
}

/**
 * Equb (ዕቁብ): rotating savings groups. Each card says what is due, where the payout stands and offers the one thing to
 * do now; the details sheet lists the rounds, and the form adds or edits a group.
 */
export function EqubPage({ settings, onChange, onBack, transactions }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [draft, setDraft] = useState<EqubDraft | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const { equbs, equbPaid, equbMissed } = settings;
  const statuses = useMemo(() => {
    const now = new Date();
    return sortEqubsByUrgency(equbStatuses(equbs, transactions, now, equbPaid, equbMissed));
  }, [equbs, transactions, equbPaid, equbMissed]);
  const details = statuses.find((s) => s.equb.id === detailsId);
  const money = (s: Santim) => (settings.hideAmounts ? '•••• ETB' : birr(s));

  // Undo stays offered for a short while, then the card goes back to its normal action.
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(t);
  }, [undo]);

  const change = (next: { equbs?: Equb[]; equbPaid?: string[]; equbMissed?: string[] }, undoText?: string, equbId?: string) => {
    setUndo(undoText && equbId ? { equbId, text: undoText, equbs, equbPaid, equbMissed } : null);
    onChange({ ...settings, ...next });
  };
  const setPaid = (e: Equb, round: number, paid: boolean, withUndo = false) => {
    const key = equbPaidKey(e.id, round);
    const rest = equbPaid.filter((k) => k !== key);
    change({ equbPaid: paid ? [...rest, key] : rest }, withUndo ? `Round ${round} marked paid` : undefined, e.id);
  };
  const setMissed = (e: Equb, round: number, missed: boolean) => change({ equbMissed: withMissed(equbMissed, equbPaidKey(e.id, round), missed) }, missed ? `Round ${round} marked missed` : undefined, e.id);
  const markPayout = (e: Equb, day: Date) => change({ equbs: equbs.map((x) => (x.id === e.id ? { ...x, payoutReceived: formatDay(day) } : x)) }, 'Payout marked received', e.id);
  // The pot is often collected a few days after the turn, so ask which day instead of assuming today.
  const askPayoutDay = (e: Equb) => {
    const expected = e.myRound ? roundDue(e, e.myRound) : undefined;
    const today = new Date();
    DateTimePickerAndroid.open({
      mode: 'date',
      value: expected && expected < today ? expected : today,
      maximumDate: today,
      onChange: (event, date) => {
        if (event.type === 'set' && date) markPayout(e, date);
      },
    });
  };
  const commit = (e: Equb, paid: string[] = equbPaid, missed: string[] = equbMissed) => {
    change({ equbs: equbs.some((x) => x.id === e.id) ? equbs.map((x) => (x.id === e.id ? e : x)) : [...equbs, e], equbPaid: paid, equbMissed: missed });
    setDraft(null);
  };
  const save = (e: Equb) => {
    const before = equbs.find((x) => x.id === e.id);
    // Changing the start day, how often or the members moves every round, including the ones marked paid by hand.
    if (before && movesMarkedRounds(before, e, equbPaid)) {
      Alert.alert('Rounds you marked paid', 'You changed the schedule. Rounds you marked paid by hand keep their numbers, so they may now fall on different days.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear my marks', style: 'destructive', onPress: () => commit(e, equbPaid.filter((k) => !k.startsWith(`${e.id}:`)), equbMissed.filter((k) => !k.startsWith(`${e.id}:`))) },
        { text: 'Keep them', onPress: () => commit(e) },
      ]);
      return;
    }
    commit(e);
  };
  const remove = (e: Pick<Equb, 'id' | 'name'>) =>
    Alert.alert(`Delete ${e.name}?`, 'The group and the rounds you marked paid are removed. Bank payments stay in Activity.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          change({ equbs: equbs.filter((x) => x.id !== e.id), equbPaid: equbPaid.filter((k) => !k.startsWith(`${e.id}:`)), equbMissed: equbMissed.filter((k) => !k.startsWith(`${e.id}:`)) });
          setDraft(null);
          setDetailsId(null);
        },
      },
    ]);
  const edit = (e: Equb) => {
    setDetailsId(null);
    setDraft(equbToDraft(e));
  };

  return (
    <Page
      title="Equb"
      subtitle={equbs.length ? `${equbs.length} group${equbs.length === 1 ? '' : 's'}` : 'Rotating savings groups'}
      onBack={onBack}
      info={{
        title: 'Equb',
        text: [
          'In an equb (ዕቁብ) every member pays the same amount each day, week or month to a collector, and each round one member takes the whole pot. There are as many rounds as members.',
          'Add the collector\'s name as your bank prints it and BirrPulse ticks off each round paid by bank or telebirr. For cash, tap Mark paid.',
          'Your contributions count as savings. A payout is your own money coming back, so it never raises your bucket limits.',
          'If your turn comes early, you still owe the remaining rounds. The card shows how much is left to pay.',
          'Two shares in the same equb are entered as two equbs with the same collector. Each payment ticks off one round of one share only.',
          'A cash equb counts every round as paid on its day. If you missed one, open the equb and tap "I missed this one".',
        ],
      }}
    >
      {equbs.length === 0 ? (
        <Card tone="inset">
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Icon name="piggy" size={28} color={colors.accent} /></View>
            <AppText variant="subtitle" align="center">No equbs yet</AppText>
            <AppText variant="caption" color="muted" align="center">Track what you pay each round and when your turn to take the pot comes.</AppText>
            <Button title="Add equb" icon="plus" onPress={() => setDraft(newEqubDraft())} />
          </View>
        </Card>
      ) : (
        statuses.map((s) => (
          <EqubCard
            key={s.equb.id}
            status={s}
            money={money}
            undo={undo?.equbId === s.equb.id ? undo : undefined}
            onUndo={() => { if (undo) { onChange({ ...settings, equbs: undo.equbs, equbPaid: undo.equbPaid, equbMissed: undo.equbMissed }); setUndo(null); } }}
            onMarkRound={(r) => setPaid(s.equb, r, true, true)}
            onMarkPayout={() => askPayoutDay(s.equb)}
            onOpen={() => setDetailsId(s.equb.id)}
            onEdit={() => edit(s.equb)}
          />
        ))
      )}

      {equbs.length > 0 && (
        <>
          <AppText variant="caption" color="muted" align="center">Two shares in one equb? Add it twice with the same collector.</AppText>
          <Button title="Add another equb" icon="plus" variant="secondary" disabled={equbs.length >= MAX_EQUBS} onPress={() => setDraft(newEqubDraft())} />
          {equbs.length >= MAX_EQUBS && <AppText variant="caption" color="muted" align="center">You can track up to {MAX_EQUBS} equbs.</AppText>}
        </>
      )}

      <Group>
        <ListRow icon="piggy" tone="accent" title="Counts as savings" subtitle="A payout never raises your bucket limits" />
      </Group>

      <EqubDetails
        status={details}
        money={money}
        onClose={() => setDetailsId(null)}
        onToggle={(r, paid) => details && setPaid(details.equb, r, paid)}
        onMissed={(r, missed) => details && setMissed(details.equb, r, missed)}
        onEdit={() => details && edit(details.equb)}
      />
      <EqubForm draft={draft} setDraft={setDraft} transactions={transactions} onSave={save} onDelete={remove} />
    </Page>
  );
}

interface CardProps {
  status: EqubStatus;
  money: (s: Santim) => string;
  undo?: Undo;
  onUndo: () => void;
  onMarkRound: (round: number) => void;
  onMarkPayout: () => void;
  onOpen: () => void;
  onEdit: () => void;
}

/** One equb: what it is, how far along, what is due, the payout, and the one action that matters now. */
function EqubCard({ status: s, money, undo, onUndo, onMarkRound, onMarkPayout, onOpen, onEdit }: CardProps) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { equb } = s;
  const now = new Date();
  const tone = equbTone(s);
  const due = equbDueLabel(s, now);
  const payout = equbPayoutLine(s, now);
  const toMark = roundToMark(s);
  const share = equb.members > 0 ? Math.min(1, s.paidCount / equb.members) : 0;
  const line = equbLine(equb, money);
  const dueText = s.next?.state === 'UPCOMING' ? `Next round ${s.next.round}: ${due}` : s.next ? `Round ${s.next.round}: ${due}` : due;
  // A known turn far ahead needs no button yet; an unknown one might come any round, so it is always offered.
  const payoutSoon = s.payout.state === 'UNKNOWN' || (s.payout.state === 'EXPECTED' && s.payout.at.getTime() - Date.now() < 7 * 86_400_000);

  return (
    <Card>
      <View style={styles.stack}>
        <View style={styles.head}>
          <Pressable
            onPress={onOpen}
            accessibilityRole="button"
            accessibilityLabel={`${equb.name}, ${line}, ${equbRoundLabel(s, now)}`}
            accessibilityHint="Opens rounds and details"
            android_ripple={{ color: `${colors.text}14` }}
            style={({ pressed }) => [styles.headMain, pressed && styles.pressed]}
          >
            <View style={styles.tile}><Icon name="piggy" size={20} color={colors.accent} /></View>
            <View style={styles.flex}>
              <AppText variant="subtitle" numberOfLines={2}>{equb.name}</AppText>
              <AppText variant="caption" color="muted" numberOfLines={2}>{line}</AppText>
              <AppText variant="caption" color="muted" numberOfLines={1}>{equbRoundLabel(s, now)}</AppText>
            </View>
            <Icon name="chevronRight" size={20} color={colors.muted} />
          </Pressable>
          <IconButton icon="more" label={`Edit ${equb.name}`} onPress={onEdit} />
        </View>

        <View style={styles.progress}>
          <View style={styles.progressText}>
            <AppText variant="label" style={styles.flex}>{s.paidCount} of {equb.members} rounds paid</AppText>
            <AppText variant="caption" color="muted" numberOfLines={1} style={styles.right}><Amount value={s.contributed} size={12} cents={false} color={colors.muted} /> put in</AppText>
          </View>
          <View
            style={styles.track}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${s.paidCount} of ${equb.members} rounds paid`}
            accessibilityValue={{ min: 0, max: equb.members, now: s.paidCount }}
          >
            <View style={[styles.fill, { width: `${Math.round(share * 100)}%` }]} />
          </View>
        </View>

        <StatusLine icon={TONE_ICON[tone]} tone={tone} label={dueText}>{dueText}</StatusLine>
        <StatusLine icon="gift" tone={s.payout.state === 'RECEIVED' ? 'done' : 'ok'} label={joinLine(payout, money)}>
          <Line parts={payout} />
        </StatusLine>

        {undo ? (
          <View style={styles.undo} accessibilityLiveRegion="polite">
            <Icon name="check" size={18} color={colors.income} />
            <AppText variant="label" style={styles.flex}>{undo.text}</AppText>
            <Chip label="Undo" icon="undo" accessibilityPrefix={equb.name} onPress={onUndo} />
          </View>
        ) : (
          <>
            {toMark && <Button title={`Mark round ${toMark.round} paid`} icon="check" onPress={() => onMarkRound(toMark.round)} />}
            {payoutSoon && <Button title="Mark payout received" icon="gift" variant="ghost" onPress={onMarkPayout} />}
          </>
        )}
      </View>
    </Card>
  );
}

/** An icon and one line of status, read as a single sentence by screen readers. */
function StatusLine({ icon, tone, label, children }: { icon: IconName; tone: EqubTone; label: string; children: ReactNode }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const color = TONE_COLOR[tone];
  return (
    <View style={styles.line} accessible accessibilityLabel={label}>
      <Icon name={icon} size={18} color={tone === 'ok' ? colors.muted : colors[color]} />
      <AppText variant="label" color={color} style={styles.flex}>{children}</AppText>
    </View>
  );
}

/** Shared wording with amounts drawn by Amount, so "hide amounts" masks them. */
function Line({ parts }: { parts: readonly EqubLinePart[] }) {
  const { colors } = useThemedStyles(makeStyles);
  return <>{parts.map((p, i) => (typeof p === 'string' ? <Fragment key={i}>{p}</Fragment> : <Amount key={i} value={p.amount} size={13} cents={false} color={colors.text} />))}</>;
}

const ROW: Record<EqubRound['state'], { icon: IconName; tone: RowTone }> = {
  PAID: { icon: 'check', tone: 'accent' },
  DUE: { icon: 'clock', tone: 'warning' },
  LATE: { icon: 'alert', tone: 'danger' },
  UPCOMING: { icon: 'calendar', tone: 'default' },
};

/** Every round (or, for long equbs, the ones that matter now) with its state, and a way to mark cash rounds. */
function EqubDetails({ status: s, money, onClose, onToggle, onMissed, onEdit }: { status?: EqubStatus; money: (s: Santim) => string; onClose: () => void; onToggle: (round: number, paid: boolean) => void; onMissed: (round: number, missed: boolean) => void; onEdit: () => void }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { accountLabel } = useLookups();
  const view = useMemo(() => (s ? roundsToShow(s) : { rows: [], hidden: 0 }), [s]);
  const cost = useMemo(() => (s ? equbCostView(equbSummary(s)) : undefined), [s]);
  const stateText = (r: EqubRound) => {
    const how = r.paidBy ? ` · ${accountLabel(r.paidBy)}` : r.manual ? ' · marked by you' : r.assumed ? ' · counted as paid' : r.missed ? ' · you missed it' : '';
    const label = r.state === 'PAID' ? `Paid${how}` : r.state === 'LATE' ? 'Late' : r.state === 'DUE' ? 'Due now' : 'Coming up';
    return `${shortDay(r.due)} · ${label}${s?.equb.myRound === r.round ? ' · Your turn' : ''}`;
  };

  return (
    <Sheet visible={!!s} onClose={onClose} title={s?.equb.name} footer={<Button title="Edit equb" variant="secondary" onPress={onEdit} />}>
      {s && (
        <View style={styles.stack}>
          <Card tone="inset" padding="md">
            <View style={styles.stats}>
              <Stat label="Rounds paid" value={`${s.paidCount} of ${s.equb.members}`} />
              <Stat label="Put in so far" value={money(s.contributed)} />
              <Stat label="Pot" value={money(s.pot)} />
              <Stat label="Late" value={s.lateCount ? `${s.lateCount} round${s.lateCount === 1 ? '' : 's'}` : 'None'} tone={s.lateCount ? 'expense' : undefined} />
            </View>
          </Card>
          <View style={styles.line} accessible accessibilityLabel={joinLine(equbPayoutLine(s), money)}>
            <Icon name="gift" size={18} color={colors.muted} />
            <AppText variant="label" color="muted" style={styles.flex}><Line parts={equbPayoutLine(s)} /></AppText>
          </View>

          {cost && (
            <>
              <AppText variant="overline" color="muted" accessibilityRole="header">What it has cost</AppText>
              <Card tone="inset" padding="md">
                <View style={styles.stack}>
                  <View style={styles.stats}>
                    {cost.rows.map((row) => <Stat key={row.label} label={row.label} value={money(row.amount)} />)}
                  </View>
                  {cost.notes.map((n, i) => (
                    <View key={i} style={styles.line} accessible accessibilityLabel={joinLine(n, money)}>
                      <Icon name="info" size={16} color={colors.muted} />
                      <AppText variant="caption" color="muted" style={styles.flex}><Line parts={n} /></AppText>
                    </View>
                  ))}
                </View>
              </Card>
            </>
          )}

          <AppText variant="overline" color="muted" accessibilityRole="header">Rounds</AppText>
          {view.hidden > 0 && <AppText variant="caption" color="muted">Showing {view.rows.length} of {s.equb.members}: late, recent and next rounds.</AppText>}
          <Group>
            {view.rows.map((r) => (
              <ListRow
                key={r.round}
                icon={ROW[r.state].icon}
                tone={ROW[r.state].tone}
                title={`Round ${r.round}`}
                subtitle={stateText(r)}
                trailing={
                  <View style={styles.actions}>
                    {equbRoundActions(s, r).map((a) =>
                      a === 'markPaid' ? <Chip key={a} label="Mark paid" accessibilityPrefix={`Round ${r.round}`} onPress={() => onToggle(r.round, true)} />
                      : a === 'undoManual' ? <Chip key={a} label="Undo" icon="undo" accessibilityPrefix={`Round ${r.round} paid`} onPress={() => onToggle(r.round, false)} />
                      : a === 'missed' ? <Chip key={a} label="I missed this one" accessibilityPrefix={`Round ${r.round}`} onPress={() => onMissed(r.round, true)} />
                      : <Chip key={a} label="Undo missed" icon="undo" accessibilityPrefix={`Round ${r.round}`} onPress={() => onMissed(r.round, false)} />,
                    )}
                  </View>
                }
              />
            ))}
          </Group>
        </View>
      )}
    </Sheet>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: keyof Palette }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.stat}>
      <AppText variant="caption" color="muted" numberOfLines={1}>{label}</AppText>
      <AppText variant="subtitle" color={tone ?? 'text'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{value}</AppText>
    </View>
  );
}

interface FormProps {
  draft: EqubDraft | null;
  setDraft: (d: EqubDraft | null) => void;
  transactions: Transaction[];
  onSave: (e: Equb) => void;
  onDelete: (e: Pick<Equb, 'id' | 'name'>) => void;
}

/** Add or edit an equb. Only name, amount and members are required; the turn and payout can be filled in later. */
function EqubForm({ draft, setDraft, transactions, onSave, onDelete }: FormProps) {
  const { styles } = useThemedStyles(makeStyles);
  const payees = useMemo(() => recentPayees(transactions), [transactions]);
  const check = draft ? checkEqubDraft(draft) : null;
  const { errors = {}, equb, pot } = check ?? {};
  const set = (patch: Partial<EqubDraft>) => draft && setDraft({ ...draft, ...patch });
  const start = parseDay(draft?.start) ?? new Date();
  const members = equb?.members ?? (draft && !errors.members ? Number(draft.members) || 0 : 0);
  const last = members >= 2 && draft ? roundDue({ start: draft.start, frequency: draft.frequency }, members) : undefined;
  const missing = draft && !equb && Object.keys(errors).length === 0;

  const pickStart = () =>
    DateTimePickerAndroid.open({
      mode: 'date',
      value: start,
      onChange: (event, date) => {
        if (!(event.type === 'set' && date)) return;
        // A new equb that began before today is almost always one the member joined while it was running.
        const running = !draft?.id && startedBeforeToday({ start: formatDay(date) });
        set({ start: formatDay(date), ...(!draft?.id ? { paidThrough: running ? formatDay(new Date()) : undefined } : {}) });
      },
    });

  return (
    <Sheet
      visible={!!draft}
      onClose={() => setDraft(null)}
      title={draft?.id ? 'Edit equb' : 'New equb'}
      footer={
        <View style={styles.stack}>
          {missing && <AppText variant="caption" color="muted" align="center">Add a name, amount and members to save.</AppText>}
          <Button title="Save equb" icon="check" disabled={!equb} onPress={() => equb && onSave(equb)} />
          {draft?.id && <Button title="Delete equb" icon="trash" variant="danger" onPress={() => onDelete({ id: draft.id!, name: draft.name.trim() || 'this equb' })} />}
        </View>
      }
    >
      {draft && (
        <View style={styles.stack}>
          <TextField label="Name" value={draft.name} onChangeText={(name) => set({ name: name.slice(0, 40) })} placeholder="e.g. Office equb" autoCapitalize="words" error={errors.name} />
          <TextField label="You pay each round" value={draft.amount} onChangeText={(t) => set({ amount: birrInput(t) })} keyboardType="decimal-pad" placeholder="e.g. 5000" suffix="ETB" error={errors.amount} />

          <AppText variant="label" color="muted">How often</AppText>
          <Segmented label="How often" value={draft.frequency} onChange={(frequency) => set({ frequency })} options={EQUB_FREQUENCIES.map((f) => ({ key: f.key, label: f.label }))} />

          <TextField
            label="Members"
            value={draft.members}
            onChangeText={(t) => set({ members: numbers(t, 3) })}
            keyboardType="number-pad"
            placeholder="e.g. 12"
            error={errors.members}
            info={{ title: 'Members', text: `Everyone in the group, you included. There is one round per member, so this is also the number of rounds (2 to ${MAX_EQUB_MEMBERS}).` }}
          />

          <View style={styles.field}>
            <AppText variant="label" color="muted">First contribution</AppText>
            <Button title={longDay(start)} icon="calendar" variant="secondary" onPress={pickStart} />
            {last && <AppText variant="caption" color="muted">Last round {longDay(last)}.</AppText>}
          </View>

          <SwitchRow
            title="I pay in cash"
            subtitle="Each round counts as paid on its day"
            icon="wallet"
            value={!!draft.cash}
            onValueChange={(cash) => set({ cash, paidThrough: cash ? undefined : draft.paidThrough })}
            info={{ title: 'Paying in cash', text: 'Cash payments send no message, so BirrPulse cannot see them. With this on, every round counts as paid on its day and you are never shown a late contribution. Turn it off if you pay by transfer, or if you want to tick each round yourself.' }}
          />
          {!draft.cash && startedBeforeToday(draft) && (
            <SwitchRow
              title="Paid up to today"
              subtitle="Earlier rounds count as paid"
              icon="check"
              value={!!draft.paidThrough}
              onValueChange={(on) => set({ paidThrough: on ? formatDay(new Date()) : undefined })}
              info={{ title: 'Paid up to today', text: 'You joined an equb that was already running, or its older payments are past what BirrPulse has read. With this on, every round up to today counts as paid unless a payment says otherwise, so they are not all shown as late. Rounds after today work as usual.' }}
            />
          )}

          <TextField
            label="Collector (optional)"
            value={draft.payee}
            onChangeText={(payee) => set({ payee: payee.slice(0, 60) })}
            placeholder="Name as shown in bank messages"
            autoCapitalize="characters"
            info={{ title: 'Collector', text: ['The name your bank or telebirr prints when you pay the collector. With it, each round you pay by transfer is ticked off by itself, and the payout is recognised when it arrives.', 'Leave it empty if you pay in cash and turn on "I pay in cash" above.'] }}
          />
          {payees.length > 0 && (
            <Wrap>
              {payees.map((p) => <Chip key={p} label={p} selected={draft.payee.trim().toLowerCase() === p.toLowerCase()} accessibilityPrefix="Collector" onPress={() => set({ payee: p })} />)}
            </Wrap>
          )}
          {draft.frequency === 'DAILY' && !draft.payee.trim() && !draft.cash && <AppText variant="caption" color="muted">Paying a daily equb in cash? Turn on "I pay in cash" above, or every round needs marking by hand.</AppText>}

          <TextField
            label="Your turn (optional)"
            value={draft.myRound}
            onChangeText={(t) => set({ myRound: numbers(t, 3) })}
            keyboardType="number-pad"
            placeholder="Not known yet"
            error={errors.myRound}
            info={{ title: 'Your turn', text: 'The round in which you take the pot. It is often decided by a draw, so leave it empty until you know.' }}
          />
          {draft.myRound !== '' && (
            <Wrap>
              <Chip label="Not known yet" icon="close" onPress={() => set({ myRound: '' })} accessibilityPrefix="Your turn" />
            </Wrap>
          )}

          <TextField
            label="Payout you get (optional)"
            value={draft.payout}
            onChangeText={(t) => set({ payout: birrInput(t) })}
            keyboardType="decimal-pad"
            placeholder={pot ? birr(pot).replace(' ETB', '') : 'Full pot'}
            suffix="ETB"
            error={errors.payout}
            info={{ title: 'Payout', text: 'Only needed when the collector keeps a fee, so you take home less than the full pot. Leave it empty for the full pot.' }}
          />
          {pot !== undefined && <AppText variant="caption" color="muted">Full pot: {members} × {birr(equb?.amount ?? pot / members)} = {birr(pot)}</AppText>}

          {draft.payoutReceived && (
            <Group>
              <ListRow icon="gift" tone="accent" title="Payout received" subtitle={longDay(parseDay(draft.payoutReceived) ?? new Date())} trailing={<Chip label="Not yet" icon="undo" accessibilityPrefix="Payout received" onPress={() => set({ payoutReceived: undefined })} />} />
            </Group>
          )}
        </View>
      )}
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    flex: { flex: 1, minWidth: 0 },
    right: { flexShrink: 1, maxWidth: '50%', textAlign: 'right' },
    empty: { alignItems: 'stretch', gap: spacing.sm },
    emptyIcon: { alignSelf: 'center', width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    headMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, borderRadius: radius.md },
    pressed: { opacity: 0.85 },
    tile: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    progress: { gap: spacing.xs + 2 },
    progressText: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.income },
    line: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    undo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    field: { gap: spacing.xs + 2 },
    actions: { alignItems: 'flex-end', gap: spacing.xs, flexShrink: 1 },
    stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
    stat: { width: '50%', paddingRight: spacing.sm, gap: 2 },
  });
