import { useMemo } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Commitment, commitmentProgress, CommitmentKind, CommitmentState, summarizeCommitments } from '@/application/commitments';
import { COMMITMENT_PAGE, commitmentDueLabel, groupCommitments } from '@/application/commitments-view';
import { planFromSettings } from '@/application/plan-from-settings';
import { Transaction } from '@/domain/transaction';
import { Amount } from '../../components/Amount';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { IconName } from '../../ui/icons';
import { Group, ListRow, RowTone } from '../../ui/ListRow';
import { makeMoney } from './GoalSheets';
import { Page, Wrap } from './parts';
import { PageProps, SettingsPageKey } from './types';

type Props = PageProps & { transactions: Transaction[]; balance?: number; onOpenPage?: (page: SettingsPageKey) => void };

const KIND_ICON: Record<CommitmentKind, IconName> = { BUCKET: 'tag', BILL: 'calendar', EQUB: 'piggy', MONTHLY: 'repeat', GOAL: 'flag' };
const STATE_TONE: Record<CommitmentState, RowTone> = { LATE: 'danger', DUE: 'warning', PART: 'warning', UPCOMING: 'default', PAID: 'accent' };

/** Every fixed cost the plan sets aside this period, grouped by what needs attention, each opening where it is managed. */
export function CommitmentsPage({ settings, onChange: _onChange, onBack, transactions, balance, onOpenPage }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const money = makeMoney(settings.hideAmounts);
  const plan = useMemo(() => planFromSettings(transactions, settings, { balance }), [transactions, settings, balance]);
  const items = plan.commitments;
  const summary = useMemo(() => summarizeCommitments(items), [items]);
  const groups = useMemo(() => groupCommitments(items), [items]);
  const share = summary.total > 0 ? Math.min(1, summary.paid / summary.total) : 0;
  const percent = Math.round(share * 100);

  const open = (c: Commitment) => {
    const page = COMMITMENT_PAGE[c.kind];
    if (page && onOpenPage) onOpenPage(page);
    else if (!page) Alert.alert(c.name, 'A payment is marked monthly from its details sheet in Activity.');
  };

  return (
    <Page
      title="Monthly commitments"
      subtitle="Everything set aside as a fixed cost"
      onBack={onBack}
      info={{
        title: 'Monthly commitments',
        text: [
          'A fixed cost is money you must pay every month: rent, bills, equb contributions and the monthly share of yearly costs.',
          'Fixed costs are taken out before your daily "Safe to spend today", so paying them never eats into spending money.',
          'Rent kept in a "Monthly fixed cost" bucket is shown here as that bucket. Add or change items on their own pages.',
        ],
      }}
    >
      {items.length === 0 ? (
        <Card tone="inset">
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Icon name="repeat" size={28} color={colors.accent} /></View>
            <AppText variant="subtitle" align="center">No fixed costs yet</AppText>
            <AppText variant="caption" color="muted" align="center">Add rent, a bill, an equb or a yearly cost.</AppText>
            {onOpenPage && (
              <Wrap>
                <Chip label="Bills" icon="calendar" onPress={() => onOpenPage('bills')} accessibilityPrefix="Open" />
                <Chip label="Equb" icon="piggy" onPress={() => onOpenPage('equb')} accessibilityPrefix="Open" />
                <Chip label="Goals" icon="flag" onPress={() => onOpenPage('goals')} accessibilityPrefix="Open" />
                <Chip label="Buckets" icon="tag" onPress={() => onOpenPage('buckets')} accessibilityPrefix="Open" />
              </Wrap>
            )}
          </View>
        </Card>
      ) : (
        <>
          <Card>
            <View style={styles.stack}>
              <View style={styles.flex}>
                <AppText variant="caption" color="muted">Set aside this month</AppText>
                <Amount value={summary.total} size={28} fit />
              </View>
              <View
                style={styles.track}
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel={`Fixed costs paid, ${money(summary.paid)} of ${money(summary.total)}`}
                accessibilityValue={{ min: 0, max: 100, now: percent, text: `${percent} percent paid` }}
              >
                <View style={[styles.fill, { width: `${percent}%` }]} />
              </View>
              <View style={styles.split}>
                <View style={styles.half}>
                  <AppText variant="caption" color="muted">Paid</AppText>
                  <Amount value={summary.paid} size={16} cents={false} fit />
                </View>
                <View style={styles.half}>
                  <AppText variant="caption" color="muted">Still to pay</AppText>
                  <Amount value={summary.toPay} size={16} cents={false} fit />
                </View>
              </View>
              {summary.lateCount > 0 && (
                <View style={styles.line} accessible accessibilityLabel={`${summary.lateCount} late`}>
                  <Icon name="alert" size={18} color={colors.expense} />
                  <AppText variant="label" color="expense" style={styles.flex}>{summary.lateCount} late</AppText>
                </View>
              )}
            </View>
          </Card>

          {groups.map((g) => (
            <View key={g.key} style={styles.stack}>
              <AppText variant="overline" color="muted" accessibilityRole="header">{g.title}</AppText>
              <Group>
                {g.items.map((c) => {
                  const part = c.state === 'PART' || (c.paid > 0 && c.paid < c.amount);
                  const due = commitmentDueLabel(c);
                  const sub = [part ? `Paid ${money(c.paid)} of ${money(c.amount)}` : undefined, due && c.state !== 'PAID' ? due : undefined, c.note].filter(Boolean).join(' · ');
                  return (
                    <ListRow
                      key={c.id}
                      icon={KIND_ICON[c.kind]}
                      tone={STATE_TONE[c.state]}
                      title={c.name}
                      subtitle={sub || undefined}
                      subtitleLines={3}
                      value={part ? `${Math.round(commitmentProgress(c) * 100)}%` : undefined}
                      trailing={<Amount value={c.amount} size={14} cents={false} unit={false} color={c.state === 'LATE' ? colors.expense : colors.text} />}
                      onPress={() => open(c)}
                      accessibilityHint={COMMITMENT_PAGE[c.kind] ? 'Opens where it is managed' : 'Shows how to mark it monthly'}
                    />
                  );
                })}
              </Group>
            </View>
          ))}
        </>
      )}
    </Page>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    flex: { flex: 1, minWidth: 0 },
    empty: { alignItems: 'stretch', gap: spacing.sm },
    emptyIcon: { alignSelf: 'center', width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
    track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.income },
    split: { flexDirection: 'row', gap: spacing.md },
    half: { flex: 1, minWidth: 0, gap: 2 },
    line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  });
