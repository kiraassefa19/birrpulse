import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { applyDebtNotes, DebtNote, DebtSide, DebtView, setDebtNote } from '@/application/debt-notes';
import { cleanDebtNote, debtActivityLabel, debtDueLabel, DebtTone, debtSections, debtTone, debtTotals, MAX_DEBT_NOTE, overdueText, repaidShare, settledTag } from '@/application/debt-view';
import { summarizeDebts, summarizeLent } from '@/application/debts';
import { birr } from '@/application/equb-form';
import { Santim } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { Amount } from '../../components/Amount';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { IconName } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { TextField } from '../../ui/TextField';
import { Page, Wrap } from './parts';
import { PageProps } from './types';

type Props = PageProps & { transactions: Transaction[] };

const TONE_COLOR: Record<DebtTone, keyof Palette> = { bad: 'expense', warn: 'warning', ok: 'muted' };
const TONE_ICON: Record<DebtTone, IconName> = { bad: 'alert', warn: 'clock', ok: 'calendar' };

/** What Undo can put back: the notes as they were before the last tap. */
interface Undo {
  text: string;
  notes: Record<string, DebtNote>;
}

/**
 * Debts & loans: what you owe each lender and what each person owes you, from the payments marked as loans. The
 * messages cannot say when it is due, that it was settled in cash, or a few words about it, so those are kept here.
 */
export function DebtsPage({ settings, onChange, onBack, transactions }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [noteFor, setNoteFor] = useState<DebtView | null>(null);
  const [noteText, setNoteText] = useState('');
  const [showSettled, setShowSettled] = useState(false);
  const { debtNotes } = settings;
  const now = useMemo(() => new Date(), []);
  const owe = useMemo(() => debtSections(applyDebtNotes(summarizeDebts(transactions), 'OWE', debtNotes, now)), [transactions, debtNotes, now]);
  const owed = useMemo(() => debtSections(applyDebtNotes(summarizeLent(transactions), 'OWED', debtNotes, now)), [transactions, debtNotes, now]);
  const totals = debtTotals(owe.open, owed.open);
  const settled = [...owe.settled, ...owed.settled];
  const nothing = owe.open.length + owed.open.length + settled.length === 0;
  const money = (s: Santim) => (settings.hideAmounts ? '•••• ETB' : birr(s));

  // Undo stays offered for a short while, then goes away.
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(t);
  }, [undo]);

  const change = (d: DebtView, c: Parameters<typeof setDebtNote>[2], text?: string) => {
    setUndo(text ? { text, notes: debtNotes } : null);
    onChange({ ...settings, debtNotes: setDebtNote(debtNotes, d.key, c) });
  };
  const pickDue = (d: DebtView) => {
    const today = new Date();
    DateTimePickerAndroid.open({
      mode: 'date',
      value: d.due ?? new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7),
      onChange: (event, date) => {
        if (event.type === 'set' && date) change(d, { due: date }, `Due day set for ${d.name}`);
      },
    });
  };
  const settle = (d: DebtView) =>
    Alert.alert(`Settled with ${d.name}?`, d.side === 'OWE' ? 'It stops counting as money you owe. You can undo this.' : 'It stops counting as money owed to you. You can undo this.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Settled in cash', onPress: () => change(d, { settled: true }, `${d.name} marked settled`) },
    ]);
  const openNote = (d: DebtView) => {
    setNoteFor(d);
    setNoteText(d.note ?? '');
  };
  const saveNote = () => {
    if (!noteFor) return;
    const text = cleanDebtNote(noteText);
    change(noteFor, { note: text || null });
    setNoteFor(null);
  };

  const section = (side: DebtSide, title: string, empty: string, list: DebtView[]) => (
    <View style={styles.stack}>
      <AppText variant="overline" color="muted" accessibilityRole="header">{title}</AppText>
      {list.length === 0 ? <AppText variant="caption" color="muted">{empty}</AppText> : list.map((d) => <DebtCard key={d.key} debt={d} now={now} money={money} onDue={() => pickDue(d)} onClearDue={() => change(d, { due: null }, 'Due day cleared')} onNote={() => openNote(d)} onSettle={() => settle(d)} />)}
    </View>
  );

  return (
    <Page
      title="Debts & loans"
      subtitle="What you owe and what you are owed"
      onBack={onBack}
      info={{
        title: 'Debts & loans',
        text: [
          'Open a payment in Activity and mark it as Borrowed, Debt repayment or Lent. It shows up here under that person.',
          'Money borrowed or lent is not income or spending. What has been paid back is worked out from the payments with the same name.',
          'Set a due day to get a reminder the day before, on the day, and once if it is late. Reminders follow the Bill reminders switch in Alerts.',
          'Settled in cash is for money handed back with no message. It stops counting, and you can undo it.',
        ],
      }}
    >
      {nothing ? (
        <Card tone="inset">
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Icon name="swap" size={28} color={colors.accent} /></View>
            <AppText variant="subtitle" align="center">No debts yet</AppText>
            <AppText variant="caption" color="muted" align="center">Open a payment and mark it as a loan to see it here.</AppText>
          </View>
        </Card>
      ) : (
        <>
          <Card>
            <View style={styles.stack}>
              <View style={styles.totals}>
                <View style={styles.flex}>
                  <AppText variant="caption" color="muted">You owe</AppText>
                  <Amount value={totals.owe} size={22} cents={false} fit color={totals.owe > 0 ? colors.expense : colors.text} />
                </View>
                <View style={styles.flex}>
                  <AppText variant="caption" color="muted">Owed to you</AppText>
                  <Amount value={totals.owed} size={22} cents={false} fit color={totals.owed > 0 ? colors.income : colors.text} />
                </View>
              </View>
              {overdueText(totals.overdue) && (
                <View style={styles.line} accessible accessibilityLabel={overdueText(totals.overdue)}>
                  <Icon name="alert" size={16} color={colors.expense} />
                  <AppText variant="caption" color="expense" style={styles.flex}>{overdueText(totals.overdue)}</AppText>
                </View>
              )}
            </View>
          </Card>

          {undo && (
            <Card tone="inset" padding="md">
              <View style={styles.line} accessibilityLiveRegion="polite">
                <Icon name="check" size={18} color={colors.income} />
                <AppText variant="label" style={styles.flex}>{undo.text}</AppText>
                <Chip label="Undo" icon="undo" onPress={() => { onChange({ ...settings, debtNotes: undo.notes }); setUndo(null); }} />
              </View>
            </Card>
          )}

          {section('OWE', 'You owe', 'Nothing you owe right now.', owe.open)}
          {section('OWED', 'Owed to you', 'Nobody owes you right now.', owed.open)}

          {settled.length > 0 && (
            <View style={styles.stack}>
              <Button title={`${showSettled ? 'Hide' : 'Show'} settled (${settled.length})`} icon={showSettled ? 'chevronDown' : 'chevronRight'} variant="ghost" onPress={() => setShowSettled(!showSettled)} />
              {showSettled && settled.map((d) => (
                <Card key={d.key} tone="inset" padding="md">
                  <View style={styles.line}>
                    <View style={styles.flex}>
                      <AppText variant="label" numberOfLines={2}>{d.name}</AppText>
                      <AppText variant="caption" color="muted" numberOfLines={2}>{d.side === 'OWE' ? 'You owed' : 'Owed you'} {money(d.principal)} · {settledTag(d)}</AppText>
                    </View>
                    {d.settled && <Chip label="Undo" icon="undo" accessibilityPrefix={`${d.name} settled`} onPress={() => change(d, { settled: false })} />}
                  </View>
                </Card>
              ))}
            </View>
          )}
        </>
      )}

      <Sheet
        visible={!!noteFor}
        onClose={() => setNoteFor(null)}
        title={noteFor ? `Note for ${noteFor.name}` : undefined}
        footer={<Button title="Save note" icon="check" onPress={saveNote} />}
      >
        <View style={styles.stack}>
          <TextField label="Note" value={noteText} onChangeText={(t) => setNoteText(t.slice(0, MAX_DEBT_NOTE))} placeholder="e.g. For rent, pays after salary" maxLength={MAX_DEBT_NOTE} multiline autoCapitalize="sentences" />
          <AppText variant="caption" color="muted">{noteText.length} of {MAX_DEBT_NOTE}. Leave it empty to remove the note.</AppText>
        </View>
      </Sheet>
    </Page>
  );
}

interface CardProps {
  debt: DebtView;
  now: Date;
  money: (s: Santim) => string;
  onDue: () => void;
  onClearDue: () => void;
  onNote: () => void;
  onSettle: () => void;
}

/** One person: what is left, how much has come back, when it is due and the few things to do about it. */
function DebtCard({ debt: d, now, money, onDue, onClearDue, onNote, onSettle }: CardProps) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const share = repaidShare(d);
  const due = debtDueLabel(d, now);
  const tone = debtTone(d);
  return (
    <Card>
      <View style={styles.stack}>
        <View style={styles.line}>
          <View style={styles.flex}>
            <AppText variant="subtitle" numberOfLines={2}>{d.name}</AppText>
            <AppText variant="caption" color="muted" numberOfLines={1}>{debtActivityLabel(d, now)}</AppText>
          </View>
          <View style={styles.amount}>
            <Amount value={d.outstanding} size={18} cents={false} fit color={d.side === 'OWE' ? colors.expense : colors.income} />
            <AppText variant="caption" color="muted" numberOfLines={1}>{d.side === 'OWE' ? 'left to pay' : 'left to get'}</AppText>
          </View>
        </View>

        <View style={styles.stack}>
          <View
            style={styles.track}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${money(d.repaid)} of ${money(d.principal)} paid back`}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}
          >
            <View style={[styles.fill, { width: `${Math.round(share * 100)}%` }]} />
          </View>
          <AppText variant="caption" color="muted">{money(Math.min(d.repaid, d.principal))} of {money(d.principal)} paid back</AppText>
        </View>

        {due && (
          <View style={styles.line} accessible accessibilityLabel={due}>
            <Icon name={TONE_ICON[tone]} size={18} color={tone === 'ok' ? colors.muted : colors[TONE_COLOR[tone]]} />
            <AppText variant="label" color={TONE_COLOR[tone]} style={styles.flex}>{due}</AppText>
          </View>
        )}
        {d.note && (
          <View style={styles.line}>
            <Icon name="message" size={16} color={colors.muted} />
            <AppText variant="caption" color="muted" style={styles.flex}>{d.note}</AppText>
          </View>
        )}

        <Wrap>
          <Chip label={d.due ? 'Change due day' : 'Set due day'} icon="calendar" accessibilityPrefix={d.name} onPress={onDue} />
          {d.due && <Chip label="Clear due day" icon="close" accessibilityPrefix={d.name} onPress={onClearDue} />}
          <Chip label={d.note ? 'Edit note' : 'Add note'} icon="message" accessibilityPrefix={d.name} onPress={onNote} />
          <Chip label="Settled in cash" icon="check" accessibilityPrefix={d.name} onPress={onSettle} />
        </Wrap>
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
    totals: { flexDirection: 'row', gap: spacing.lg },
    line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    amount: { alignItems: 'flex-end', flexShrink: 1, maxWidth: '45%' },
    track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.income },
  });
