import { useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Bill, BILL_TEMPLATES, billOccurrences, billPaidKey, billsSummary, BillSuggestion, billTemplateBucket, groupBills, suggestBills } from '@/application/bills';
import { billInsight, updateBillAmount } from '@/application/bill-insight';
import { billAmountUpdate, billInsightLine } from '@/application/bill-view';
import { ordinal, sanitizeWindow } from '@/application/pay-cycle';
import { formatEtb, parseBirrInput } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { Amount } from '../../components/Amount';
import { dueText } from '../../components/UpcomingBills';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Columns } from '../../ui/Columns';
import { Icon } from '../../ui/Icon';
import { Group, ListRow } from '../../ui/ListRow';
import { Sheet } from '../../ui/Sheet';
import { TextField } from '../../ui/TextField';
import { Block, Page, SwitchRow, Wrap } from './parts';
import { PageProps } from './types';

const digits = (t: string) => t.replace(/[^0-9]/g, '').slice(0, 2);
const dueWords = (b: Pick<Bill, 'dayFrom' | 'dayTo'>) => (b.dayFrom === b.dayTo ? `the ${ordinal(b.dayFrom)}` : `the ${ordinal(b.dayFrom)} to ${ordinal(b.dayTo)}`);

interface Draft {
  id?: string;
  name: string;
  amount: string;
  from: string;
  to: string;
  payee: string;
  bucket?: string;
  approx: boolean;
}

const blank: Draft = { name: '', amount: '', from: '', to: '', payee: '', approx: false };

// An equb is not a bill: rounds, a pot and a turn have their own page, so its template is left out here.
const TEMPLATES = BILL_TEMPLATES.filter((t) => !/^equb$/i.test(t.name));
const isEqubName = (name: string) => /\b(e?qu?b|ekub|iqub)\b|ዕቁብ|እቁብ/i.test(name);

/** Monthly bills such as rent: when they are due, what they cost, and which bucket they belong to. */
export function BillsPage({ settings, onChange, onBack, transactions, onOpenEqub }: PageProps & { transactions: Transaction[]; onOpenEqub?: () => void }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [draft, setDraft] = useState<Draft | null>(null);
  const bills = settings.bills;
  const now = new Date();
  const status = useMemo(() => {
    const map = new Map<string, ReturnType<typeof billOccurrences>[number]>();
    for (const o of billOccurrences(bills, transactions, now, new Date(now.getFullYear(), now.getMonth(), now.getDate()), settings.billsPaid)) if (!map.has(o.bill.id)) map.set(o.bill.id, o);
    return map;
  }, [bills, transactions, settings.billsPaid]);
  const thisMonth = useMemo(() => bills.map((b) => status.get(b.id)).filter((o): o is NonNullable<typeof o> => !!o), [bills, status]);
  const summary = useMemo(() => billsSummary(thisMonth), [thisMonth]);
  // What bills with a payee usually come to, from the payments seen so far.
  const insights = useMemo(() => {
    const map = new Map<string, NonNullable<ReturnType<typeof billInsight>>>();
    for (const b of bills) {
      const i = billInsight(b, transactions, now);
      if (i) map.set(b.id, i);
    }
    return map;
  }, [bills, transactions]);
  const money = (s: number) => (settings.hideAmounts ? '•••• ETB' : formatEtb(s));
  const groups = useMemo(() => groupBills(thisMonth), [thisMonth]);
  const markPaid = (o: (typeof thisMonth)[number]) => onChange({ ...settings, billsPaid: [...settings.billsPaid, billPaidKey(o.bill.id, o.start)] });
  const undoPaid = (o: (typeof thisMonth)[number]) => onChange({ ...settings, billsPaid: settings.billsPaid.filter((k) => k !== billPaidKey(o.bill.id, o.start)) });
  const edit = (b: Bill) => setDraft({ id: b.id, name: b.name, amount: String(b.amount / 100), from: String(b.dayFrom), to: b.dayTo === b.dayFrom ? '' : String(b.dayTo), payee: b.payee ?? '', bucket: b.bucket, approx: !!b.approx });
  const fromTemplate = (t: (typeof BILL_TEMPLATES)[number]): Draft => ({ ...blank, name: t.name, from: String(t.dayFrom), to: t.dayTo === t.dayFrom ? '' : String(t.dayTo), bucket: billTemplateBucket(t.name, settings.buckets) });
  const suggestions = useMemo(() => suggestBills(transactions, bills, settings.dismissed).slice(0, 3), [transactions, bills, settings.dismissed]);

  const save = (list: Bill[]) => onChange({ ...settings, bills: list });
  const addSuggestion = (s: BillSuggestion) =>
    save([...bills, { id: `bill-${Date.now().toString(36)}`, name: s.name, amount: s.amount, dayFrom: s.dayFrom, dayTo: s.dayTo, payee: s.payee, bucket: settings.buckets.some((b) => b.id === s.bucket) ? s.bucket : undefined }]);

  const removeBill = (d: Draft) =>
    Alert.alert(`Delete ${d.name.trim() || 'this bill'}?`, 'Payments already made stay in Activity.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { save(bills.filter((b) => b.id !== d.id)); setDraft(null); } },
    ]);

  const amount = draft ? parseBirrInput(draft.amount) : null;
  const window = draft?.from ? sanitizeWindow({ from: Number(draft.from), to: draft.to ? Number(draft.to) : Number(draft.from) }) : null;
  const valid = !!draft && draft.name.trim() !== '' && !!amount && amount > 0 && !!window;

  const commit = () => {
    if (!draft || !valid || !window || !amount) return;
    const bill: Bill = {
      id: draft.id ?? `bill-${Date.now().toString(36)}`,
      name: draft.name.trim(),
      amount,
      approx: draft.approx || undefined,
      dayFrom: window.from,
      dayTo: window.to,
      bucket: draft.bucket,
      payee: draft.payee.trim() || undefined,
    };
    save(draft.id ? bills.map((b) => (b.id === draft.id ? bill : b)) : [...bills, bill]);
    setDraft(null);
  };

  return (
    <Page
      title="Bills & rent"
      subtitle={bills.length ? `${bills.length} bill${bills.length === 1 ? '' : 's'}` : 'Payments due on set days'}
      onBack={onBack}
      info={{
        title: 'Bills & rent',
        text: [
          'Add anything you pay every month, like rent or electricity, with the days it is due. A range such as 1st to 5th works when the date moves.',
          'Money for bills that are not paid yet is set aside, so Safe to spend today only counts what is left. When a matching payment arrives, the bill is ticked off and goes in its bucket.',
        ],
      }}
    >
      {suggestions.map((s) => (
        <Card key={s.payee} tone="accent">
          <View style={styles.stack}>
            <AppText variant="subtitle" numberOfLines={2}>Looks like a monthly bill: {s.name}</AppText>
            <AppText variant="caption" color="muted">{formatEtb(s.amount)} around {dueWords(s)}, paid {s.count} times.</AppText>
            <Wrap>
              <Button title="Add bill" icon="plus" onPress={() => addSuggestion(s)} />
              <Button title="Not a bill" variant="ghost" onPress={() => onChange({ ...settings, dismissed: [...settings.dismissed, `bill:${s.payee.trim().toLowerCase()}`] })} />
            </Wrap>
          </View>
        </Card>
      ))}

      {bills.length > 0 && (
        <Card>
          <View style={styles.stack}>
            <View style={styles.sumHead}>
              <AppText variant="subtitle" style={styles.flex}>This month</AppText>
              <AppText variant="caption" color="muted">{summary.paidCount} of {summary.count} paid</AppText>
            </View>
            <View style={styles.sumNumbers}>
              <View style={styles.flex}>
                <AppText variant="caption" color="muted">Still to pay</AppText>
                <Amount value={summary.remaining} size={26} color={summary.overdueCount > 0 ? colors.expense : colors.text} fit />
              </View>
              <View style={styles.sumRight}>
                <AppText variant="caption" color="muted">Paid</AppText>
                <Amount value={summary.paid} size={16} color={colors.income} fit />
              </View>
            </View>
            <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`${summary.paidCount} of ${summary.count} bills paid`}>
              <View style={[styles.fill, { width: `${summary.total > 0 ? Math.round((summary.paid / summary.total) * 100) : 0}%`, backgroundColor: colors.income }]} />
            </View>
            {summary.overdueCount > 0 && (
              <View style={styles.warn}>
                <Icon name="alert" size={16} color={colors.expense} />
                <AppText variant="caption" color="expense" style={styles.flex}>{summary.overdueCount === 1 ? '1 bill may be unpaid' : `${summary.overdueCount} bills may be unpaid`}. Tap Mark paid if you paid another way.</AppText>
              </View>
            )}
          </View>
        </Card>
      )}

      {groups.map((g) => (
        <View key={g.key} style={styles.stack}>
          <AppText variant="overline" color="muted">{g.title}</AppText>
          <Group>
            {g.items.map((o) => {
              const insight = insights.get(o.bill.id);
              const update = insight ? billAmountUpdate(o.bill, insight) : undefined;
              return (
                <View key={o.bill.id}>
                  <ListRow
                    icon={o.state === 'PAID' ? 'check' : o.state === 'OVERDUE' ? 'alert' : 'calendar'}
                    tone={o.state === 'OVERDUE' ? 'danger' : o.state === 'DUE' ? 'warning' : o.state === 'PAID' ? 'accent' : 'default'}
                    title={o.bill.name}
                    subtitle={`${dueText(o)}${o.manual ? ' · marked by you' : ''}${o.bill.approx ? ' · about' : ''}`}
                    value={money(o.bill.amount)}
                    trailing={
                      o.state === 'OVERDUE' || o.state === 'DUE' ? <Chip label="Mark paid" icon="check" accessibilityPrefix={o.bill.name} onPress={() => markPaid(o)} />
                      : o.manual ? <Chip label="Undo" icon="undo" accessibilityPrefix={`${o.bill.name} paid`} onPress={() => undoPaid(o)} />
                      : undefined
                    }
                    onPress={() => edit(o.bill)}
                  />
                  {insight && (
                    <View style={styles.insight}>
                      <View style={styles.warn} accessible accessibilityLabel={billInsightLine(insight, money)}>
                        <Icon name="info" size={16} color={colors.muted} />
                        <AppText variant="caption" color="muted" style={styles.flex}>{billInsightLine(insight, money)}</AppText>
                      </View>
                      {insight.unusuallyHigh && (
                        <View style={styles.warn}>
                          <Icon name="arrowUp" size={16} color={colors.warning} />
                          <AppText variant="caption" color="warning" style={styles.flex}>Higher than usual</AppText>
                        </View>
                      )}
                      {update !== undefined && <Chip label={`Update the amount to about ${money(update)}`} icon="check" accessibilityPrefix={o.bill.name} onPress={() => save(updateBillAmount(bills, o.bill.id, update))} />}
                    </View>
                  )}
                </View>
              );
            })}
          </Group>
        </View>
      ))}

      {bills.length === 0 && suggestions.length === 0 && (
        <Card tone="inset">
          <View style={styles.stack}>
            <AppText variant="subtitle">Start with a common bill</AppText>
            <AppText variant="caption" color="muted">Tap one to fill in the usual days, then add the amount.</AppText>
            <Wrap>
              {TEMPLATES.map((t) => <Chip key={t.name} label={t.name} icon="plus" onPress={() => setDraft(fromTemplate(t))} />)}
            </Wrap>
          </View>
        </Card>
      )}

      <Button title="Add a bill" icon="plus" variant={bills.length ? 'secondary' : 'primary'} onPress={() => setDraft({ ...blank })} />

      {onOpenEqub && settings.equbs.length === 0 && (
        <Group>
          <ListRow icon="piggy" title="Paying into an equb?" subtitle="Track rounds and your turn on the Equb page" onPress={onOpenEqub} />
        </Group>
      )}

      <Sheet
        visible={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Edit bill' : 'New bill'}
        footer={
          <View style={styles.stack}>
            <Button title="Save bill" icon="check" disabled={!valid} onPress={commit} />
            {draft?.id && <Button title="Delete bill" icon="trash" variant="danger" onPress={() => removeBill(draft)} />}
          </View>
        }
      >
        {draft && (
          <View style={styles.stack}>
            {!draft.id && draft.name === '' && (
              <Wrap>
                {TEMPLATES.map((t) => <Chip key={t.name} label={t.name} onPress={() => setDraft({ ...fromTemplate(t), amount: draft.amount })} />)}
              </Wrap>
            )}
            <TextField label="Name" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} placeholder="Rent" />
            {isEqubName(draft.name) && onOpenEqub && (
              <Card tone="accent" padding="md">
                <View style={styles.stack}>
                  <AppText variant="caption">Equb has its own page that tracks every round, the pot and your turn.</AppText>
                  <Button title="Open Equb" icon="piggy" variant="secondary" onPress={() => { setDraft(null); onOpenEqub(); }} />
                </View>
              </Card>
            )}
            <TextField label="Amount" value={draft.amount} onChangeText={(t) => setDraft({ ...draft, amount: t.replace(/[^0-9.,]/g, '').slice(0, 12) })} keyboardType="decimal-pad" placeholder="0.00" suffix="ETB" error={draft.amount !== '' && amount === null ? 'Enter an amount like 12000 or 850.50' : undefined} />
            <Columns
              left={<TextField label="Due from day" value={draft.from} onChangeText={(t) => setDraft({ ...draft, from: digits(t) })} keyboardType="number-pad" placeholder="e.g. 1" />}
              right={<TextField label="To day (optional)" value={draft.to} onChangeText={(t) => setDraft({ ...draft, to: digits(t) })} keyboardType="number-pad" placeholder="e.g. 5" error={draft.from !== '' && !window ? 'Days 1 to 31, first before last' : undefined} />}
            />
            {window && <AppText variant="caption" color="muted">Repeats every month, due {dueWords({ dayFrom: window.from, dayTo: window.to })}.</AppText>}
            <TextField label="Paid to (optional)" value={draft.payee} onChangeText={(payee) => setDraft({ ...draft, payee })} placeholder="Name as shown in the message" autoCapitalize="characters" info={{ title: 'Paid to', text: 'The name your bank prints for the person or company you pay. With it, the bill is ticked off and filed in its bucket automatically. Without it, a payment of about the same amount near the due days is taken as the bill.' }} />
            <AppText variant="label" color="muted">Bucket</AppText>
            <Wrap>
              {settings.buckets.map((b) => (
                <Chip key={b.id} label={b.label} selected={draft.bucket === b.id} accessibilityPrefix="Bucket" onPress={() => setDraft({ ...draft, bucket: draft.bucket === b.id ? undefined : b.id })} />
              ))}
            </Wrap>
            <Group>
              <SwitchRow title="Amount varies a little" subtitle="Within 25% still counts" value={draft.approx} onValueChange={(approx) => setDraft({ ...draft, approx })} />
            </Group>
          </View>
        )}
      </Sheet>
    </Page>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    flex: { flex: 1, minWidth: 0 },
    sumHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    sumNumbers: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.lg },
    sumRight: { alignItems: 'flex-end', flexShrink: 1, maxWidth: '45%' },
    track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: radius.pill },
    insight: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, alignItems: 'flex-start' },
    warn: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  });
