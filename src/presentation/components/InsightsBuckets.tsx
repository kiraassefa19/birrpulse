import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { bucketHistory, BucketHistoryRow } from '@/application/analytics/history';
import { bucketCell, BucketCell, bucketSummary, cellOfKind, CellKind, HISTORY_COUNT, monthLong, monthShort, rowHeadline, rowSpoken, splitHistoryRows } from '@/application/longer-view';
import { bucketIcon } from '@/domain/budget';
import { Transaction } from '@/domain/transaction';
import { useConfig } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { SectionHeader } from '../ui/SectionHeader';
import { Sheet } from '../ui/Sheet';
import { Amount } from './Amount';
import { NeedsMore, useBirr } from './InsightsParts';

/** Colours for a cell, from the theme; the icon or glyph and the words carry the meaning, colour only backs them up. */
function useCellLook() {
  const { colors } = useThemedStyles(makeStyles);
  return (kind: CellKind): { fg: string; bg: string; dashed: boolean } => {
    switch (kind) {
      case 'OVER': return { fg: colors.expense, bg: colors.expenseSoft, dashed: false };
      case 'WITHIN': case 'PAID': return { fg: colors.income, bg: colors.incomeSoft, dashed: false };
      case 'PART_PAID': case 'UNPAID': return { fg: colors.warning, bg: colors.warningSoft, dashed: false };
      case 'UNFINISHED': return { fg: colors.muted, bg: 'transparent', dashed: true };
      default: return { fg: colors.muted, bg: 'transparent', dashed: false };
    }
  };
}

function Cell({ cell, small }: { cell: BucketCell; small?: boolean }) {
  const { styles } = useThemedStyles(makeStyles);
  const look = useCellLook()(cell.kind);
  return (
    <View style={[styles.cell, small && styles.cellSmall, { backgroundColor: look.bg }, look.dashed && styles.dashed]}>
      {cell.icon ? <Icon name={cell.icon} size={small ? 14 : 16} color={look.fg} strokeWidth={2.4} /> : <AppText variant="caption" tight color={look.fg}>{cell.glyph}</AppText>}
    </View>
  );
}

const KEY: Array<{ kind: CellKind; label: string }> = [
  { kind: 'OVER', label: 'Over limit' },
  { kind: 'WITHIN', label: 'Within or paid' },
  { kind: 'UNPAID', label: 'Not paid' },
  { kind: 'UNFINISHED', label: 'This month, not judged' },
  { kind: 'UNUSED', label: 'Nothing spent' },
];

/** Buckets by month for the last six months: which went over their limit, or were paid, with a sheet per bucket. */
export function InsightsBuckets({ transactions }: { transactions: Transaction[] }) {
  const { styles, colors, legible } = useThemedStyles(makeStyles);
  const { buckets, budgetBase, savingsFromSalaryOnly, bucketMoves } = useConfig();
  const birr = useBirr();
  const [showUnused, setShowUnused] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const history = useMemo(() => bucketHistory(transactions, buckets, new Date(), HISTORY_COUNT, { base: budgetBase, savingsFromSalaryOnly, moves: bucketMoves }), [transactions, buckets, budgetBase, savingsFromSalaryOnly, bucketMoves]);
  const { shown, unused } = useMemo(() => splitHistoryRows(history.rows), [history]);
  const judgedAny = shown.some((r) => r.judged > 0);
  const picked = open ? history.rows.find((r) => r.id === open) : undefined;
  const cfgOf = (r: BucketHistoryRow) => buckets.find((b) => b.id === r.id);
  const info = { title: 'Bucket history', text: 'How each bucket did in the last five finished months, and this month so far. A bucket is over when its spending went past its limit that month. A monthly bucket such as rent is read as paid or not paid instead. This month is not finished, so it is not judged. Buckets with no spending in these months fold away. Tap a bucket to see its months.' };

  return (
    <Card>
      <View style={styles.stack}>
        <SectionHeader title="Bucket history" info={info} />
        {shown.length === 0 || !judgedAny ? (
          <NeedsMore icon="calendar" title="Not enough months yet" text="Needs at least one finished month of messages, with spending in a bucket, to look back." />
        ) : (
          <>
            <View style={styles.cells} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {history.months.map((m) => <AppText key={m.getTime()} variant="caption" tight align="center" color="muted" numberOfLines={1} style={styles.monthHead}>{monthShort(m)}</AppText>)}
            </View>
            {shown.map((r) => {
              const cfg = cfgOf(r);
              const tint = legible(r.color);
              return (
                <Pressable key={r.id} onPress={() => setOpen(r.id)} accessibilityRole="button" accessibilityLabel={rowSpoken(r)} accessibilityHint="Shows this bucket's months" android_ripple={{ color: `${colors.text}14` }} style={styles.bucket}>
                  <View style={styles.head}>
                    <View style={[styles.tile, { backgroundColor: `${r.color}2E` }]}><Icon name={cfg ? bucketIcon(cfg) : 'tag'} size={14} color={tint} strokeWidth={2.2} /></View>
                    <AppText variant="subtitle" numberOfLines={1} style={styles.name}>{r.label}</AppText>
                    <Icon name="chevronRight" size={16} color={colors.muted} />
                  </View>
                  <AppText variant="caption" color={r.overCount > 0 && !r.fixed ? colors.expense : 'muted'} numberOfLines={1}>{rowHeadline(r)}</AppText>
                  <View style={styles.cells}>{r.months.map((_m, i) => <Cell key={i} cell={bucketCell(r, i)} />)}</View>
                </Pressable>
              );
            })}
            <View style={styles.key}>
              {KEY.map((k) => <KeyItem key={k.kind} kind={k.kind} label={k.label} />)}
            </View>
          </>
        )}
        {unused.length > 0 && (
          showUnused
            ? <AppText variant="caption" color="muted">No spending in these months: {unused.map((b) => b.label).join(', ')}.</AppText>
            : <View style={styles.center}><Chip icon="chevronDown" label={`Show ${unused.length} unused`} onPress={() => setShowUnused(true)} /></View>
        )}
      </View>

      <Sheet visible={!!picked} onClose={() => setOpen(null)} title={picked?.label}>
        {picked && (
          <View style={styles.stack}>
            <AppText variant="body" style={styles.summary}>{bucketSummary(picked, birr)}</AppText>
            {picked.months.map((m, i) => {
              const cell = bucketCell(picked, i);
              const look = toneOf(cell.kind, colors);
              return (
                <View key={m.month.getTime()} style={styles.month} accessible accessibilityLabel={m.active ? `${monthLong(m.month)}. ${cell.label}.${m.partial ? ' So far' : ''} ${picked.fixed ? 'Paid' : 'Spent'} ${birr(m.spent)} of ${birr(m.allocated)}.` : `${monthLong(m.month)}. ${cell.label}.`}>
                  <Cell cell={cell} small />
                  <View style={styles.rowText}>
                    <AppText variant="subtitle" numberOfLines={1}>{monthLong(m.month)}</AppText>
                    <AppText variant="caption" color={look} numberOfLines={1}>{cell.label}</AppText>
                  </View>
                  {m.active && (
                    <View style={styles.figures}>
                      <Amount value={m.spent} size={14} fit />
                      <AppText variant="caption" color="muted" numberOfLines={1}>of <Amount value={m.allocated} size={12} color={colors.muted} unit={false} cents={false} /> limit</AppText>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </Sheet>
    </Card>
  );
}

const toneOf = (kind: CellKind, colors: Palette): string => (kind === 'OVER' ? colors.expense : kind === 'PART_PAID' || kind === 'UNPAID' ? colors.warning : 'muted');

function KeyItem({ kind, label }: { kind: CellKind; label: string }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.keyItem}>
      <Cell cell={cellOfKind(kind)} small />
      <AppText variant="caption" color="muted" style={styles.keyText}>{label}</AppText>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    center: { flexDirection: 'row', justifyContent: 'center' },
    cells: { flexDirection: 'row', gap: 4 },
    monthHead: { flex: 1, minWidth: 0 },
    bucket: { gap: 4, paddingVertical: spacing.xs, minHeight: 44 },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    tile: { width: 28, height: 28, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    name: { flex: 1, minWidth: 0 },
    cell: { flex: 1, minWidth: 0, height: 34, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border },
    cellSmall: { flex: 0, width: 34, height: 28, flexShrink: 0 },
    dashed: { borderStyle: 'dashed', borderWidth: 1.5 },
    key: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.sm },
    keyItem: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
    keyText: { flexShrink: 1 },
    summary: { lineHeight: 22 },
    month: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
    rowText: { flex: 1, minWidth: 0, gap: 1 },
    figures: { flexShrink: 0, maxWidth: '42%', alignItems: 'flex-end' },
  });
