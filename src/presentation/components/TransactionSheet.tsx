import { ReactNode, useEffect, useState } from 'react';
import { Share, StyleSheet, Switch, TextInput, View } from 'react-native';
import { bucketIcon } from '@/domain/budget';
import { isMarkedMonthly } from '@/application/monthly-payments';
import { expenseCandidates, incomeCandidates, NEAR_REACH, WIDE_REACH } from '@/application/paybacks';
import { isSalarySender } from '@/application/salary';
import { isIncome } from '@/application/income';
import { incomeColor, SALARY_INCOME_ID } from '@/domain/income';
import { costBreakdown, payeeHistory, shareText, sourceMessages } from '@/application/transaction-detail';
import { TransferChoice } from '@/application/transfer-rules';
import { equbExplanation, roleLabel, txRole } from '@/application/transaction-labels';
import { spokenAmount } from '@/application/format';
import { accountDigits } from '@/domain/accounts';
import { formatEtb } from '@/domain/money';
import { NO_BUCKET } from '@/application/categorization';
import { netAmount, RawSms, Transaction } from '@/domain/transaction';
import { haptic } from '../haptics';
import { useConfig, useLookups } from '../config-context';
import { TransactionEdit } from '../hooks/use-transactions';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';
import { InfoButton } from '../ui/InfoButton';
import { OptionRow } from '../ui/OptionRow';
import { Sheet } from '../ui/Sheet';
import { Amount } from './Amount';
import { PaybackPicker } from './PaybackPicker';
import { TransactionExplain } from './TransactionExplain';
import { TransactionNotes } from './TransactionNotes';
import { TransactionReceipt } from './TransactionReceipt';
import { TransactionSplit } from './TransactionSplit';
import { bucketParts } from '@/application/splits';
import { splitTag } from '@/application/split-editor';

import { fmtDate, fmtDateTime } from '@/application/dates';
interface Props {
  tx: Transaction | null;
  onClose: () => void;
  onEdit: (tx: Transaction, change: TransactionEdit) => void;
  /** All transactions, to offer payback matches. */
  transactions: readonly Transaction[];
  /** The saved messages, so the original text can be shown. */
  messages: readonly RawSms[];
  onLinkPaybacks: (changes: Record<string, string | null>) => void;
  /** Creates a bucket with the given name (0% until the user sets a share) and returns its id. */
  onCreateBucket: (name: string) => string;
  /** Adds or removes this payer from the salary sources. */
  onToggleSalarySender: (name: string) => void;
  /** Marks this payment (or every payment to its name) as paid once a month, so the daily plan does not spread it over the days. */
  onToggleMonthly: (tx: Transaction, on: boolean) => void;
  /** True when the person chose this payment's bucket (or its payee's) by hand; used to explain the bucket. */
  isManualBucket?: (tx: Transaction) => boolean;
}

const notManual = () => false;

function Label({ children }: { children: string }) {
  return <AppText variant="overline" color="muted" accessibilityRole="header" style={{ marginTop: spacing.sm }}>{children}</AppText>;
}

/** Bottom sheet for deciding what a transaction is: which bucket, which kind of income, a payback, or a move between my own accounts. */
export function TransactionSheet({ tx, onClose, onEdit, transactions, messages, onLinkPaybacks, onCreateBucket, onToggleSalarySender, onToggleMonthly, isManualBucket = notManual }: Props) {
  const { styles, colors, legible, scheme } = useThemedStyles(makeStyles);
  const { buckets, salarySenders, incomeCategories, equbs, hideAmounts, monthlyPayees } = useConfig();
  const { accountLabel } = useLookups();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  // Off by default: a choice changes only this payment unless the person asks for every payment with the name.
  const [applyAll, setApplyAll] = useState(false);
  const [picking, setPicking] = useState(false);
  const [lookFurther, setLookFurther] = useState(false);
  const [showMessage, setShowMessage] = useState(false);
  useEffect(() => {
    setApplyAll(false);
    setPicking(false);
    setLookFurther(false);
    setShowMessage(false);
    setCreating(false);
    setNewName('');
  }, [tx?.id]);

  if (!tx) return null;
  const name = tx.counterparty;
  const debit = tx.direction === 'DEBIT';
  const apply = applyAll && !!name;

  const edit = (change: Omit<TransactionEdit, 'applyToCounterparty'>) => {
    haptic.tap();
    onEdit(tx, { ...change, applyToCounterparty: apply });
    onClose();
  };
  const transfer = (choice: TransferChoice) => edit({ transfer: choice, bucket: choice === 'NONE' ? undefined : null });

  const transferOptions: ReadonlyArray<{ choice: TransferChoice; title: string; hint: string; show: boolean }> = [
    { choice: 'OWN', title: debit ? 'Transfer to my own account' : 'Received from my own account', hint: 'Not counted as spending or income', show: true },
    { choice: 'SAVINGS', title: 'Moved to savings', hint: 'Counts toward your savings goal', show: debit },
    { choice: 'LOAN', title: debit ? 'Paying back a debt' : 'Borrowed money', hint: debit ? 'Not spending: it lowers what you owe' : 'Not income: kept as a debt you owe', show: true },
    { choice: 'LENT', title: debit ? 'Lent money' : 'Paid back to me', hint: debit ? 'Not spending: they owe you' : 'Not income: it settles money you lent', show: true },
    { choice: 'NONE', title: tx.transferKind === 'LOAN' || tx.transferKind === 'LENT' ? (debit ? 'Count it as spending' : 'Count it as income') : 'Not a transfer', hint: 'Count it as normal spending or income', show: tx.isInternal },
  ];
  const currentTransfer = tx.isInternal ? tx.transferKind ?? 'OWN' : undefined;

  const role = txRole(tx);
  const isEqub = role === 'EQUB_CONTRIBUTION' || role === 'EQUB_PAYOUT';
  const equbNote = equbExplanation(tx, equbs.find((e) => e.id === tx.equb)?.name);
  // An equb pot is the member's own money coming back: it is neither income to sort nor a payback.
  const isPayback = !tx.isInternal && tx.direction === 'CREDIT' && role !== 'EQUB_PAYOUT';
  const isExpense = !tx.isInternal && debit;
  const linked = transactions.filter((t) => t.paybackFor === tx.id);
  const salary = isSalarySender(tx.counterparty, salarySenders);
  const income = isIncome(tx) && role !== 'EQUB_PAYOUT';
  const said = (amount: number) => (hideAmounts ? 'amount hidden' : spokenAmount(amount));
  /**
   * For a whole payer, Salary is kept as a salary payer (pay cycles and the budget base follow it) rather than a rule;
   * choosing another type for a salary payer takes them off that list. For one payment it is just a choice.
   */
  const chooseIncome = (id: string) => {
    if (!apply || !name) return edit({ income: id });
    if ((id === SALARY_INCOME_ID) !== salary) onToggleSalarySender(name);
    edit({ income: id === SALARY_INCOME_ID ? null : id });
  };

  if (picking && isPayback) {
    return (
      <PaybackPicker
        title="Which payment is this paying back?"
        hint="Link it so only your own share counts as spending, and this money isn't counted as income."
        reference={tx}
        candidates={withLinked(expenseCandidates(tx, transactions, lookFurther ? WIDE_REACH : NEAR_REACH), tx.paybackFor ? transactions.filter((t) => t.id === tx.paybackFor) : [])}
        onLookFurther={lookFurther ? undefined : () => setLookFurther(true)}
        initialSelected={tx.paybackFor ? [tx.paybackFor] : []}
        multi={false}
        onCancel={() => setPicking(false)}
        onSave={(ids) => {
          onLinkPaybacks({ [tx.id]: ids[0] ?? null });
          onClose();
        }}
      />
    );
  }
  if (picking && isExpense) {
    const options = withLinked(incomeCandidates(tx, transactions, lookFurther ? WIDE_REACH : NEAR_REACH), linked);
    return (
      <PaybackPicker
        title="Who paid you back?"
        hint="Select every payment that repaid part of this expense. Your share is what's left."
        reference={tx}
        candidates={options}
        onLookFurther={lookFurther ? undefined : () => setLookFurther(true)}
        initialSelected={linked.map((t) => t.id)}
        multi
        onCancel={() => setPicking(false)}
        onSave={(ids) => {
          const changes: Record<string, string | null> = {};
          for (const o of options) {
            if (ids.includes(o.id)) changes[o.id] = tx.id;
            else if (o.paybackFor === tx.id) changes[o.id] = null; // was linked, now unticked
          }
          onLinkPaybacks(changes);
          onClose();
        }}
      />
    );
  }
  const expenseName = isPayback && tx.paybackFor ? transactions.find((t) => t.id === tx.paybackFor)?.counterparty ?? 'a payment' : undefined;
  const digits = accountDigits(tx.counterpartyAccount);
  const notes = [
    (tx.duplicateCount ?? 1) > 1 && `${tx.duplicateCount} messages reported this payment, shown once so it is not counted twice`,
    tx.source === 'learned' && 'Read by learning this bank\'s message format',
    tx.source === 'taught' && 'Read with a message you taught BirrPulse',
    tx.checked === 'direction' && 'Direction corrected from your balance',
    tx.checked === 'fee' && 'Charge worked out from your balance',
    tx.checked === 'amount' && 'Amount corrected from your balance',
    tx.inferredOwn && 'Recognised as your own account automatically',
  ].filter((n): n is string => !!n);
  const otherSide = [tx.counterpartyBank, digits ? `••${digits}` : undefined].filter(Boolean).join(' ');
  const history = payeeHistory(tx, transactions);
  const cost = costBreakdown(tx);
  const originals = sourceMessages(tx, messages);
  const bucket = buckets.find((b) => b.id === tx.bucket);
  const bucketLabel = (id: string) => buckets.find((b) => b.id === id)?.label;
  const isSplit = debit && !tx.isInternal && !!tx.splits && tx.splits.length >= 2;
  const splitParts = isSplit ? bucketParts(tx).flatMap((p) => (p.bucket ? [{ bucket: p.bucket }] : [])) : [];
  const incomeType = incomeCategories.find((c) => c.id === tx.income);
  const time = tx.occurredAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const share = () => Share.share({ message: shareText(tx, accountLabel(tx)) }).catch(() => undefined);

  return (
    <Sheet visible onClose={onClose} title={name ?? (debit ? 'Payment' : 'Money received')}>
      <Card tone="inset" padding="md">
        <View style={styles.stack}>
          <View style={styles.summary}>
            <View style={[styles.directionTile, { backgroundColor: isEqub ? colors.accentSoft : tx.isInternal ? colors.internalSoft : debit ? colors.expenseSoft : colors.incomeSoft }]}>
              <Icon name={isEqub || role === 'SAVINGS' ? 'piggy' : tx.isInternal ? 'swap' : debit ? 'arrowUp' : 'arrowDown'} size={22} color={isEqub ? colors.accent : tx.isInternal ? colors.internal : debit ? colors.expense : colors.income} strokeWidth={2.2} />
            </View>
            <View style={styles.summaryText}>
              <AppText variant="caption" color="muted" numberOfLines={1}>{tx.transferKind === 'LOAN' ? (debit ? 'Debt repayment' : 'Borrowed money') : tx.transferKind === 'LENT' ? (debit ? 'Lent money' : 'Paid back to you') : tx.isInternal ? 'Between your accounts' : isEqub ? roleLabel(tx) : debit ? 'Paid' : 'Received'}</AppText>
              <Amount value={tx.amount} size={30} color={tx.isInternal || role === 'EQUB_PAYOUT' ? colors.muted : debit ? colors.text : colors.income} fit />
            </View>
          </View>
          <View style={styles.facts}>
            <Fact icon="calendar" text={`${fmtDate(tx.occurredAt, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${time}`} />
            <Fact icon="bank" text={accountLabel(tx)} />
            {otherSide !== '' && <Fact icon={debit ? 'arrowUp' : 'arrowDown'} text={`${debit ? 'To' : 'From'} ${otherSide}`} />}
            {tx.balanceAfter !== undefined && <Fact icon="wallet" text={<>Balance after <Amount value={tx.balanceAfter} size={12} color={colors.muted} /></>} />}
            {tx.reference && <Fact icon="tag" text={`Ref ${tx.reference}`} />}
          </View>
          {equbNote && (
            <View style={[styles.equbNote, { backgroundColor: colors.accentSoft }]} accessible accessibilityLabel={equbNote}>
              <Icon name="piggy" size={16} color={colors.accent} />
              <AppText variant="caption" style={styles.noteText}>{equbNote}</AppText>
            </View>
          )}
          {(bucket || isSplit || incomeType || tx.isSalary || tx.paybackFor) && (
            <View style={styles.tags}>
              {isSplit && splitParts.length >= 2 ? <Tag label={splitTag(splitParts, (id) => buckets.find((b) => b.id === id)?.label)} icon="swap" color={colors.accent} soft={colors.accentSoft} /> : bucket && <Tag label={bucket.label} icon={bucketIcon(bucket)} color={legible(bucket.color)} soft={`${bucket.color}26`} />}
              {incomeType ? <Tag label={incomeType.label} color={legible(incomeColor(incomeType.color, scheme === 'dark'))} soft={`${incomeColor(incomeType.color, scheme === 'dark')}26`} /> : tx.isSalary && <Tag label="Salary" color={colors.accent} soft={colors.accentSoft} />}
              {tx.paybackFor && <Tag label="Payback" color={colors.income} soft={colors.incomeSoft} />}
            </View>
          )}
        </View>
      </Card>

      <TransactionExplain tx={tx} bucketLabel={bucketLabel} isManualBucket={isManualBucket} />

      {cost.length > 0 && (
        <Card padding="md">
          <View style={styles.cost} accessible accessibilityLabel={cost.map((l) => `${l.label} ${said(Math.abs(l.amount))}`).join(', ')}>
            {cost.map((l) => (
              <View key={l.label} style={[styles.costRow, l.total && styles.costTotal]}>
                <AppText variant={l.total ? 'subtitle' : 'label'} color={l.total ? 'text' : 'muted'} numberOfLines={1} style={styles.rowTitle}>{l.label}</AppText>
                <Amount value={l.amount} size={l.total ? 16 : 14} color={l.amount < 0 ? colors.income : colors.text} fit />
              </View>
            ))}
          </View>
        </Card>
      )}

      {history && (
        <View style={styles.note}>
          <Icon name="repeat" size={14} color={colors.muted} />
          <AppText variant="caption" color="muted" style={styles.noteText}>
            {debit ? 'You have paid' : 'You have received from'} {name} {history.count} times, <Amount value={history.total} size={12} color={colors.muted} /> in all, since {fmtDate(history.first, { day: 'numeric', month: 'short', year: history.first.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}.
          </AppText>
        </View>
      )}

      {notes.length > 0 && (
        <View style={styles.notes}>
          {notes.map((note) => (
            <View key={note} style={styles.note}>
              <Icon name="sparkle" size={14} color={colors.accent} />
              <AppText variant="caption" color="muted" style={styles.noteText}>{note}</AppText>
            </View>
          ))}
        </View>
      )}

      {name && (
        <View style={[styles.apply, applyAll && { backgroundColor: colors.accentSoft }]}>
          <View style={styles.rowTitle}>
            <AppText variant="subtitle" numberOfLines={2}>Apply to all with {name}</AppText>
            <AppText variant="caption" color={applyAll ? 'accent' : 'muted'} numberOfLines={2}>{applyAll ? 'Your next choice changes every payment with this name' : 'Your next choice changes only this payment'}</AppText>
          </View>
          <InfoButton title="Apply to all" text={`Off: your next choice changes only this payment. On: every payment with ${name}, now and in future, follows it. Set this before you choose.`} />
          <Switch value={applyAll} onValueChange={setApplyAll} trackColor={{ true: colors.accent, false: colors.surfaceHigh }} thumbColor={colors.surface} accessibilityLabel={`Apply to all payments with ${name}`} />
        </View>
      )}

      {debit && !tx.isInternal && !tx.equb && (
        <View style={[styles.apply, isMarkedMonthly(tx, monthlyPayees) && { backgroundColor: colors.accentSoft }]}>
          <View style={styles.rowTitle}>
            <AppText variant="subtitle" numberOfLines={2}>Monthly payment</AppText>
            <AppText variant="caption" color={isMarkedMonthly(tx, monthlyPayees) ? 'accent' : 'muted'} numberOfLines={3}>
              {isMarkedMonthly(tx, monthlyPayees) ? (name ? `Paid once a month. Every payment to ${name} stays out of your daily spending.` : 'Paid once a month. This payment stays out of your daily spending.') : 'Rent, a tutor, a subscription: keep it out of your daily spending.'}
            </AppText>
          </View>
          <InfoButton title="Monthly payment" text={`A payment you make once a month is not spread over the days. It stays out of "Safe to spend today", and next month its usual amount is set aside before you pay it.${name ? ` This applies to every payment to ${name}.` : ''}`} />
          <Switch value={isMarkedMonthly(tx, monthlyPayees)} onValueChange={(on) => onToggleMonthly(tx, on)} trackColor={{ true: colors.accent, false: colors.surfaceHigh }} thumbColor={colors.surface} accessibilityLabel={name ? `Monthly payment, for every payment to ${name}` : 'Monthly payment'} />
        </View>
      )}

      {debit && !tx.isInternal && (
        <>
          <Label>Spending bucket</Label>
          {role === 'EQUB_CONTRIBUTION' && <AppText variant="caption" color="muted">Equb contributions go in Savings automatically. Pick another bucket only if this payment was not for the equb.</AppText>}
          <View style={styles.list}>
            <View style={styles.tags}>
              {buckets.map((b) => (
                <Chip key={b.id} label={b.label} icon={bucketIcon(b)} selected={!isSplit && tx.bucket === b.id} accessibilityPrefix="Bucket" onPress={() => edit({ bucket: b.id })} />
              ))}
              <Chip label="No bucket" icon="close" selected={!isSplit && !!tx.noBucket} accessibilityPrefix="Bucket" onPress={() => edit({ bucket: NO_BUCKET })} />
              {!creating && <Chip label="New bucket" icon="plus" onPress={() => setCreating(true)} />}
            </View>
            {creating && (
              <Card tone="accent" padding="md">
                <View style={styles.list}>
                  <View style={styles.row}>
                    <AppText variant="subtitle" style={styles.rowTitle}>New bucket</AppText>
                    <InfoButton title="New bucket" text="It starts at 0% of your income. Set its share in Settings → Budget buckets." />
                  </View>
                  <TextInput value={newName} onChangeText={setNewName} placeholder="Name, e.g. Kids" placeholderTextColor={colors.muted} autoFocus style={styles.input} accessibilityLabel="New bucket name" />
                  <Button title="Create and use" onPress={() => edit({ bucket: onCreateBucket(newName.trim()) })} disabled={!newName.trim()} />
                </View>
              </Card>
            )}
          </View>
          {role !== 'EQUB_CONTRIBUTION' && (
            // Belongs to this one payment, whatever "Apply to all" says.
            <TransactionSplit key={tx.id} tx={tx} onSave={(parts) => { haptic.tap(); onEdit(tx, { splits: parts, applyToCounterparty: false }); onClose(); }} />
          )}
        </>
      )}

      {income && (
        <>
          <Label>Income type</Label>
          <View style={styles.tags}>
            {incomeCategories.map((c) => (
              <Chip key={c.id} label={c.label} selected={tx.income === c.id} accessibilityPrefix="Income type" onPress={() => chooseIncome(c.id)} />
            ))}
          </View>
        </>
      )}

      {(isPayback || isExpense) && (
        <>
          <Label>Split or payback</Label>
          <OptionRow
            title={isPayback ? (tx.paybackFor ? `Payback for ${expenseName}` : 'This is a payback') : linked.length > 0 ? `Paid back by ${linked.length} ${linked.length === 1 ? 'payment' : 'payments'}` : 'Others paid me back'}
            subtitle={isPayback ? (tx.paybackFor ? 'Tap to change or remove' : 'Link it to the payment it repays') : linked.length > 0 ? `Got back ${hideAmounts ? '••••' : formatEtb(tx.repaid ?? 0)}. Your share: ${hideAmounts ? '••••' : formatEtb(netAmount(tx))}` : 'Split the cost with others'}
            selected={!!tx.paybackFor || linked.length > 0}
            tint={colors.income}
            mark={tx.paybackFor || linked.length > 0 ? 'check' : 'none'}
            leading={<Icon name="undo" size={20} color={tx.paybackFor || linked.length > 0 ? 'income' : 'muted'} />}
            trailing={!(tx.paybackFor || linked.length > 0) ? <Icon name="chevronRight" size={18} color="muted" /> : undefined}
            onPress={() => setPicking(true)}
          />
        </>
      )}

      <Label>Note & tags</Label>
      {/* Belongs to this one payment, whatever "Apply to all" says; saved without closing the sheet. */}
      <TransactionNotes key={tx.id} tx={tx} transactions={transactions} onSave={(change) => onEdit(tx, { ...change, applyToCounterparty: false })} />
      <TransactionReceipt key={tx.id} tx={tx} onSave={(photo) => onEdit(tx, { photo, applyToCounterparty: false })} />

      <Label>Money movement</Label>
      <View style={styles.list}>
        {transferOptions.filter((o) => o.show).map((o) => (
          <OptionRow
            key={o.choice}
            title={o.title}
            subtitle={o.hint}
            selected={currentTransfer === o.choice}
            tint={colors.internal}
            leading={<Icon name={o.choice === 'SAVINGS' ? 'piggy' : o.choice === 'LOAN' || o.choice === 'LENT' ? 'undo' : o.choice === 'NONE' ? 'close' : 'swap'} size={20} color={currentTransfer === o.choice ? 'internal' : 'muted'} />}
            onPress={() => transfer(o.choice)}
          />
        ))}
      </View>


      {originals.length > 0 && (
        <>
          <Button title={showMessage ? 'Hide original message' : 'Show original message'} icon={showMessage ? 'chevronDown' : 'message'} variant="ghost" onPress={() => setShowMessage((v) => !v)} />
          {showMessage && originals.map((m) => (
            <Card key={m.id} tone="inset" padding="md">
              <View style={styles.cost}>
                <AppText variant="caption" color="muted" numberOfLines={1}>{m.sender} · {fmtDateTime(m.receivedAt)}</AppText>
                <AppText variant="caption" selectable>{m.body}</AppText>
              </View>
            </Card>
          ))}
        </>
      )}
      <Button title="Share details" icon="download" variant="secondary" onPress={share} />
      <Button title="Reset to automatic" icon="undo" variant="ghost" onPress={() => edit({ bucket: null, income: null, transfer: null })} />
    </Sheet>
  );
}

function Fact({ icon, text }: { icon: IconName; text: ReactNode }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={14} color={colors.muted} />
      <AppText variant="caption" color="muted" numberOfLines={2} style={styles.noteText}>{text}</AppText>
    </View>
  );
}

function Tag({ label, color, soft, icon }: { label: string; color: string; soft: string; icon?: IconName }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={[styles.tag, { backgroundColor: soft }]}>
      {icon && <Icon name={icon} size={12} color={color} strokeWidth={2.4} />}
      <AppText variant="caption" tight numberOfLines={1} color={color} style={styles.tagText}>{label}</AppText>
    </View>
  );
}

/** Payments already linked stay in the list even when they fall outside the searched days, so they can be unticked. */
const withLinked = (found: Transaction[], linked: Transaction[]): Transaction[] => [...found, ...linked.filter((l) => !found.some((f) => f.id === l.id))];

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    directionTile: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    facts: { gap: spacing.xs + 2 },
    fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, maxWidth: '100%' },
    tagText: { fontWeight: '700', flexShrink: 1 },
    equbNote: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, borderRadius: radius.md, padding: spacing.md },
    cost: { gap: spacing.sm },
    costRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    costTotal: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border, paddingTop: spacing.sm },
    summaryText: { flex: 1, minWidth: 0, gap: 2 },
    meta: { flexShrink: 1, maxWidth: '45%', gap: 2, alignItems: 'flex-end' },
    list: { gap: spacing.sm },
    notes: { gap: spacing.xs + 2 },
    note: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    noteText: { flex: 1, minWidth: 0 },
    dot: { width: 12, height: 12, borderRadius: 6, flexShrink: 0 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    rowTitle: { flex: 1, minWidth: 0 },
    input: { backgroundColor: colors.surface, color: colors.text, borderRadius: radius.md, paddingHorizontal: spacing.lg, minHeight: 52, fontSize: 16, borderWidth: 1, borderColor: colors.border },
    apply: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 56, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderRadius: radius.md },
  });
