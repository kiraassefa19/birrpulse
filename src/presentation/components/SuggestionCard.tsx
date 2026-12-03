import { StyleSheet, View } from 'react-native';
import { formatEtb } from '@/domain/money';
import { ordinal } from '@/application/pay-window';
import { Suggestion } from '@/application/suggestions';
import { useConfig } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';
import { InfoButton } from '../ui/InfoButton';
import { Amount } from './Amount';

import { fmtDate } from '@/application/dates';
interface Props {
  suggestions: readonly Suggestion[];
  onAccept: (s: Suggestion) => void;
  onDismiss: (s: Suggestion) => void;
  /** The "BirrPulse noticed" heading; off where the surrounding sheet already has a title. */
  showHeader?: boolean;
}

type PaybackCard = Extract<Suggestion, { kind: 'payback' }>;

const ICON: Record<Suggestion['kind'], IconName> = { salary: 'briefcase', merge: 'swap', payback: 'undo', bank: 'bank', learnPayee: 'tag', learnKeyword: 'tag', paydayPeriod: 'calendar', fixedAmount: 'target', monthlyPayment: 'repeat', raiseLimit: 'target', billAmount: 'calendar' };
/** A one- or two-word label over each card, so a list of notices can be scanned by kind. */
const KIND: Record<Suggestion['kind'], string> = { salary: 'Salary', merge: 'Accounts', payback: 'Payback', bank: 'New bank', learnPayee: 'Bucket rule', learnKeyword: 'Bucket keyword', paydayPeriod: 'Budget period', fixedAmount: 'Bucket limit', monthlyPayment: 'Monthly payment', raiseLimit: 'Bucket limit', billAmount: 'Bill amount' };

/** "Did Abel pay you back for Cafe?" / "Did Abel and 2 others pay you back for Cafe?" */
function paybackTitle(s: PaybackCard): string {
  const who = s.names.length === 0 ? 'Someone' : s.names.length === 1 ? s.names[0]! : `${s.names[0]} and ${s.names.length - 1} other${s.names.length === 2 ? '' : 's'}`;
  return `Did ${who} pay you back for ${s.expenseName}?`;
}

/** How a payment relates to the expense in time: "same day", "3 days earlier", "2 days later". */
function timing(days: number): string {
  if (days === 0) return 'same day';
  const n = Math.abs(days);
  return `${n} day${n === 1 ? '' : 's'} ${days < 0 ? 'earlier' : 'later'}`;
}

/** Title, the evidence in one line, and the two answers. `money` masks amounts when they are hidden. */
const copy = (s: Suggestion, money: (amount: number) => string) => {
  switch (s.kind) {
    case 'payback': return { title: paybackTitle(s), yes: 'Yes, link', no: 'No' };
    case 'salary': return { title: `Is ${s.name} your salary?`, sub: `${s.count} deposits of about ${money(s.amount)}, roughly a month apart`, yes: 'Yes, it is', no: 'No' };
    case 'merge': return { title: `Is this one ${s.label} account?`, sub: `${s.numberlessCount} messages show no number, others show ••${s.digits}`, yes: 'Yes, merge', no: 'No' };
    case 'bank': return { title: `New bank found: ${s.label}`, sub: `${s.count} payment messages from ${s.sender}`, yes: 'Track it', no: 'Not now' };
    case 'learnPayee': return { title: `Always put ${s.payee} in ${s.bucketLabel}?`, sub: `You chose ${s.bucketLabel} for ${s.count} of their payments`, yes: 'Yes, always', no: 'No' };
    case 'paydayPeriod': return { title: 'Budget from payday to payday?', sub: `Your salary comes around the ${ordinal(s.day)}, so each plan would start the day it arrives instead of on the 1st.`, yes: 'Switch', no: 'Keep months' };
    case 'monthlyPayment': return { title: `Is ${s.payee} a monthly payment?`, sub: `${s.count} payments of about ${money(s.amount)}, a month apart. It would come off your daily spending and be set aside each month.`, yes: 'Yes, monthly', no: 'No' };
    case 'raiseLimit': return { title: `Raise ${s.bucketLabel} to ${s.mode === 'PERCENT' ? `${s.to}%` : money(s.to)}?`, sub: `It went over its limit in ${s.overCount} of the last ${s.months} months. It usually needs about ${money(s.typical)}.`, yes: 'Raise it', no: 'No' };
    case 'billAmount': return { title: `${s.name} usually comes to about ${money(s.to)}`, sub: `The amount is set to ${money(s.from)}. Update it?`, yes: 'Update', no: 'No' };
    case 'fixedAmount': return { title: `Set ${s.bucketLabel} to ${money(s.amount)} a month?`, sub: s.current !== undefined ? `You have paid about that for two months; the limit is ${money(s.current)}.` : `You paid about that in each of the last two months. A fixed amount stays put when income changes.`, yes: 'Set it', no: 'No' };
    case 'learnKeyword': return { title: `Add “${s.keyword}” as a ${s.bucketLabel} keyword?`, sub: `You filed ${s.payees.length} payees with it there, like ${s.payees.slice(0, 2).join(' and ')}`, yes: 'Add keyword', no: 'No' };
  }
};

/**
 * Things BirrPulse worked out on its own and wants a yes or no on. Each one is its own card with the evidence it based
 * the guess on, so you can check it before saying yes. Home keeps them behind the bell (see NoticesSheet).
 */
export function SuggestionCard({ suggestions, onAccept, onDismiss, showHeader = true }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  const money = (amount: number) => (hideAmounts ? '•••• ETB' : formatEtb(amount));
  if (suggestions.length === 0) return null;
  return (
    <View style={styles.stack}>
      {showHeader && <View style={styles.head}>
        <Icon name="sparkle" size={16} color={colors.accent} />
        <AppText variant="overline" color="accent" style={styles.headText}>BirrPulse noticed</AppText>
        <InfoButton title="Found automatically" text="BirrPulse studies your messages and the choices you make to spot banks, deposits, paybacks and bucket rules it can help with. Nothing changes until you answer, and a No is remembered so it won't ask again." />
      </View>}
      {suggestions.map((s) => {
        const c = copy(s, money);
        return (
          <Card key={s.id} tone="accent" padding="md">
            <View style={styles.item}>
              <View style={styles.row}>
                <View style={styles.tile}><Icon name={ICON[s.kind]} size={20} color={colors.accent} /></View>
                <View style={styles.text}>
                  <AppText variant="overline" color="accent" numberOfLines={1}>{KIND[s.kind]}</AppText>
                  <AppText variant="subtitle" numberOfLines={3}>{c.title}</AppText>
                  {'sub' in c && c.sub && <AppText variant="caption" color="muted" numberOfLines={2}>{c.sub}</AppText>}
                </View>
              </View>

              {s.kind === 'payback' && (
                <View style={styles.evidence} accessible accessibilityLabel={`You paid ${money(s.expenseAmount)}. ${s.payments.map((p) => `${p.name} sent ${money(p.amount)}, ${timing(p.days)}`).join('. ')}. Your share becomes ${money(Math.max(s.expenseAmount - s.total, 0))}`}>
                  <View style={styles.line}>
                    <Icon name="arrowUp" size={14} color={colors.expense} strokeWidth={2.4} />
                    <AppText variant="caption" numberOfLines={1} style={styles.lineText}>You paid {s.expenseName} · {fmtDate(s.expenseAt, { day: 'numeric', month: 'short' })}</AppText>
                    <Amount value={-s.expenseAmount} size={13} fit />
                  </View>
                  {s.payments.map((p, i) => (
                    <View key={`${p.name}-${i}`} style={styles.line}>
                      <Icon name="arrowDown" size={14} color={colors.income} strokeWidth={2.4} />
                      <AppText variant="caption" color="muted" numberOfLines={1} style={styles.lineText}>{p.name} · {timing(p.days)}</AppText>
                      <Amount value={p.amount} size={13} color={colors.income} sign fit />
                    </View>
                  ))}
                  <AppText variant="caption" color="muted">Your share becomes <Amount value={Math.max(s.expenseAmount - s.total, 0)} size={12} color={colors.text} /></AppText>
                </View>
              )}

              <View style={styles.actions}>
                <View style={styles.primary}><Button title={c.yes} onPress={() => onAccept(s)} /></View>
                <View style={styles.secondary}><Button title={c.no} variant="ghost" onPress={() => onDismiss(s)} /></View>
              </View>
            </View>
          </Card>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
    headText: { flex: 1, minWidth: 0 },
    item: { gap: spacing.md },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    tile: { width: 44, height: 44, borderRadius: radius.md - 2, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    text: { flex: 1, minWidth: 0, gap: 1 },
    evidence: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
    line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    lineText: { flex: 1, minWidth: 0 },
    actions: { flexDirection: 'row', gap: spacing.md },
    primary: { flex: 3 },
    secondary: { flex: 2 },
  });
