import { useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { cumulative } from '@/application/analytics/pace';
import { MonthTotal } from '@/application/analytics/insights';
import { NetWorthPoint, RateMonth } from '@/application/analytics/history';
import { netWorthLine, negativeMonths, rateBars, rateReading, rateSummary, YearBar } from '@/application/longer-view';
import { spokenAmount } from '@/application/format';
import { formatEtb } from '@/domain/money';
import { useConfig } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';

import { fmtDate } from '@/application/dates';
/** Amounts as captions and spoken text, masked like the Amount component when the user hides amounts. */
function useMoney() {
  const { hideAmounts } = useConfig();
  return {
    text: (v: number) => (hideAmounts ? '•••• ETB' : formatEtb(v)),
    spoken: (v: number) => (hideAmounts ? 'amount hidden' : spokenAmount(v)),
  };
}

/**
 * One bar per day of the month, with a line at your daily average and the highest day marked at the top. Today is
 * highlighted and empty days show a faint stub. Tap a bar to read that day's total (tap it again to clear).
 */
export function DailyBarChart({ data, today, start, average = 0, height = 120 }: { data: number[]; today: number | null; /** The date of the first bar. */ start: Date; average?: number; height?: number }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [picked, setPicked] = useState<number | null>(null);
  const money = useMoney();
  const max = Math.max(...data, 1);
  const days = data.filter((v) => v > 0).length;
  const peak = Math.max(...data, 0);
  const dayLabel = (i: number) => fmtDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), { weekday: 'short', day: 'numeric', month: 'short' });
  const showAverage = average > 0 && average <= max;

  return (
    <View>
      <AppText variant="label" color={picked === null ? 'muted' : 'text'} numberOfLines={1} accessibilityLiveRegion="polite">
        {picked === null ? 'Tap a bar to see a day' : `${dayLabel(picked)} · ${data[picked]! > 0 ? money.text(data[picked]!) : 'no spending'}`}
      </AppText>
      <View style={[styles.plot, { height }]}>
        <View style={[styles.guide, { top: 0, backgroundColor: colors.border }]} />
        {showAverage && <View style={[styles.guide, { bottom: (average / max) * height, backgroundColor: colors.muted, opacity: 0.55 }]} />}
        <View style={[styles.bars, { height }]} accessible accessibilityRole="image" accessibilityLabel={`Daily spending chart. Spending on ${days} of ${data.length} days. Highest day ${money.spoken(peak)}.${showAverage ? ` Average ${money.spoken(average)} a day.` : ''}`}>
          {data.map((v, i) => {
            const isToday = today === i + 1;
            const isPicked = picked === i;
            return (
              <Pressable key={i} style={styles.slot} onPress={() => setPicked(isPicked ? null : i)} hitSlop={{ top: 6, bottom: 6 }}>
                <View style={{ height: v > 0 ? Math.max((v / max) * height, 4) : 3, backgroundColor: isPicked || isToday ? colors.accent : v > 0 ? colors.expense : colors.border, opacity: picked !== null && !isPicked ? 0.45 : v > 0 ? 0.92 : 0.7, borderTopLeftRadius: 3, borderTopRightRadius: 3, borderRadius: v > 0 ? 0 : 2 }} />
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={styles.axis}>
        <AppText variant="caption" color="muted">1</AppText>
        <AppText variant="caption" color="muted">{Math.ceil(data.length / 2)}</AppText>
        <AppText variant="caption" color="muted">{data.length}</AppText>
      </View>
      <View style={styles.keyRow}>
        <AppText variant="caption" color="muted" numberOfLines={1}>Highest {money.text(peak)}</AppText>
        {showAverage && (
          <View style={styles.keyItem}>
            <View style={[styles.keyLine, { backgroundColor: colors.muted }]} />
            <AppText variant="caption" color="muted" numberOfLines={1}>Average {money.text(average)}</AppText>
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * Income and spending for the last few months side by side, with the month being viewed highlighted. Tap a month to
 * look at it (`onSelect` gets how many months back from the newest it is).
 */
export function TrendChart({ months, viewedAgo, onSelect, height = 112 }: { months: readonly MonthTotal[]; viewedAgo: number; onSelect: (monthsAgo: number) => void; height?: number }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const money = useMoney();
  const max = Math.max(...months.flatMap((m) => [m.income, m.spent]), 1);
  const viewedIndex = months.length - 1 - viewedAgo;
  const viewed = months[viewedIndex];
  return (
    <View>
      <AppText variant="label" color="muted" numberOfLines={1} accessibilityLiveRegion="polite">
        {viewed ? `${viewed.label} · spent ${money.text(viewed.spent)} · in ${money.text(viewed.income)}` : 'Tap a month to look at it'}
      </AppText>
      <View style={[styles.trend, { height: height + 28 }]}>
        {months.map((m, i) => {
          const isViewed = i === viewedIndex;
          return (
            <Pressable
              key={m.from.getTime()}
              onPress={() => onSelect(months.length - 1 - i)}
              accessibilityRole="button"
              accessibilityLabel={`${m.label}. Spent ${money.spoken(m.spent)}, income ${money.spoken(m.income)}`}
              accessibilityState={{ selected: isViewed }}
              style={[styles.trendCol, isViewed && { backgroundColor: colors.surfaceAlt }]}
            >
              <View style={[styles.trendBars, { height }]}>
                <View style={{ flex: 1, height: m.income > 0 ? Math.max((m.income / max) * height, 3) : 2, backgroundColor: colors.income, opacity: isViewed ? 1 : 0.55, borderRadius: 3 }} />
                <View style={{ flex: 1, height: m.spent > 0 ? Math.max((m.spent / max) * height, 3) : 2, backgroundColor: colors.expense, opacity: isViewed ? 1 : 0.55, borderRadius: 3 }} />
              </View>
              <AppText variant="caption" tight align="center" color={isViewed ? 'text' : 'muted'} style={isViewed ? styles.letter : undefined}>{m.label}</AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.keyRow}>
        <View style={styles.keyItem}><View style={[styles.keySwatch, { backgroundColor: colors.income }]} /><AppText variant="caption" color="muted">Income</AppText></View>
        <View style={styles.keyItem}><View style={[styles.keySwatch, { backgroundColor: colors.expense }]} /><AppText variant="caption" color="muted">Spent</AppText></View>
      </View>
    </View>
  );
}

/**
 * Running total of spending through the month against last month's, so you can see at a glance whether you are ahead
 * of or behind where you were. This month is drawn up to `upTo` (today, for the current month); last month is dashed.
 */
export function PaceChart({ current, previous, upTo, height = 120 }: { current: readonly number[]; previous: readonly number[]; upTo: number; height?: number }) {
  const { colors } = useThemedStyles(makeStyles);
  const money = useMoney();
  const [width, setWidth] = useState(0);
  const span = Math.max(current.length, previous.length, 2);
  const cur = cumulative(current).slice(0, Math.min(upTo, current.length));
  const prev = cumulative(previous);
  const top = Math.max(...cur, ...prev, 1);
  const pad = 6;
  const x = (day: number) => pad + ((day - 1) / (span - 1)) * Math.max(width - pad * 2, 1);
  const y = (v: number) => height - pad - (v / top) * (height - pad * 2);
  const points = (series: readonly number[]) => series.map((v, i) => `${x(i + 1)},${y(v)}`).join(' ');
  const lastCur = cur.length ? cur[cur.length - 1]! : 0;
  const over = cur.length > 0 && lastCur > (prev[Math.min(cur.length, prev.length) - 1] ?? 0);
  const tint = over ? colors.expense : colors.accent;

  return (
    <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} accessible accessibilityRole="image" accessibilityLabel={`Running spending this month ${money.spoken(lastCur)}, ${over ? 'more' : 'less'} than at this point last month.`}>
      {width > 0 && (
        <Svg width={width} height={height}>
          {prev.length > 1 && <Polyline points={points(prev)} fill="none" stroke={colors.muted} strokeWidth={2} strokeDasharray="5 5" opacity={0.7} />}
          {cur.length > 1 && <Polyline points={points(cur)} fill="none" stroke={tint} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />}
          {cur.length > 0 && <Circle cx={x(cur.length)} cy={y(lastCur)} r={5} fill={tint} />}
        </Svg>
      )}
    </View>
  );
}

/**
 * A year as income and spending bar pairs, one pair per month, with the month's letter underneath. Tap a month to read
 * it in words (tap it again to clear); months with no messages show nothing.
 */
export function YearChart({ bars, spoken, height = 112 }: { bars: readonly YearBar[]; /** One summary of the whole chart, read aloud. */ spoken: string; height?: number }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const money = useMoney();
  const [picked, setPicked] = useState<number | null>(null);
  const chosen = picked === null ? undefined : bars[picked];
  return (
    <View>
      <AppText variant="label" color={chosen ? 'text' : 'muted'} numberOfLines={2} accessibilityLiveRegion="polite">
        {chosen ? `${chosen.name} · in ${money.text(chosen.income)} · spent ${money.text(chosen.spent)}` : 'Tap a month to read it'}
      </AppText>
      <View style={[styles.trend, { height: height + 28 }]} accessible accessibilityRole="image" accessibilityLabel={spoken}>
        {bars.map((b, i) => (
          <Pressable key={b.month.getTime()} onPress={() => setPicked(picked === i ? null : i)} style={[styles.trendCol, picked === i && { backgroundColor: colors.surfaceAlt }]} hitSlop={{ top: 6, bottom: 6 }}>
            <View style={[styles.trendBars, { height, gap: 1 }]}>
              <View style={{ flex: 1, height: b.incomeHeight || (b.active ? 2 : 0), backgroundColor: colors.income, opacity: picked === null || picked === i ? 1 : 0.5, borderRadius: 2 }} />
              <View style={{ flex: 1, height: b.spentHeight || (b.active ? 2 : 0), backgroundColor: colors.expense, opacity: picked === null || picked === i ? 1 : 0.5, borderRadius: 2 }} />
            </View>
            <AppText variant="caption" tight align="center" color={b.active ? 'text' : 'muted'}>{b.letter}</AppText>
          </Pressable>
        ))}
      </View>
      <View style={styles.keyRow}>
        <View style={styles.keyItem}><View style={[styles.keySwatch, { backgroundColor: colors.income }]} /><AppText variant="caption" color="muted">Income</AppText></View>
        <View style={styles.keyItem}><View style={[styles.keySwatch, { backgroundColor: colors.expense }]} /><AppText variant="caption" color="muted">Spent</AppText></View>
      </View>
    </View>
  );
}

/**
 * The share of income kept each month: bars rise above a marked zero line when something was kept and hang below it,
 * in the spending colour and with the month's letter marked "-", when more was spent than came in. Tap a bar to read it.
 */
export function RateChart({ series, height = 120 }: { series: readonly RateMonth[]; height?: number }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const money = useMoney();
  const [picked, setPicked] = useState<number | null>(null);
  const { bars, upSpace, downSpace } = rateBars(series, height);
  const chosen = picked === null ? undefined : series[picked];
  const below = negativeMonths(series);
  return (
    <View>
      <AppText variant="label" color={chosen ? 'text' : 'muted'} numberOfLines={2} accessibilityLiveRegion="polite">
        {chosen ? rateReading(chosen, money.text) : 'Tap a month to read it'}
      </AppText>
      <View accessible accessibilityRole="image" accessibilityLabel={rateSummary(series)}>
        <View style={styles.rateRow}>
          {bars.map((b, i) => (
            <Pressable key={b.month.getTime()} onPress={() => setPicked(picked === i ? null : i)} style={styles.rateCol} hitSlop={{ top: 6, bottom: 6 }}>
              <View style={{ height: upSpace, justifyContent: 'flex-end' }}>
                <View style={{ height: b.up, backgroundColor: colors.accent, opacity: picked === null || picked === i ? 1 : 0.5, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
              </View>
              <View style={{ height: downSpace }}>
                <View style={{ height: b.down, backgroundColor: colors.expense, opacity: picked === null || picked === i ? 1 : 0.5, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }} />
              </View>
            </Pressable>
          ))}
          <View pointerEvents="none" style={[styles.guide, { top: upSpace, backgroundColor: colors.text, opacity: 0.6 }]} />
        </View>
        <View style={[styles.axis, { gap: 4 }]}>
          {bars.map((b) => <AppText key={b.month.getTime()} variant="caption" tight align="center" color={b.negative ? colors.expense : 'muted'} style={[styles.letter, b.negative && styles.deltaText]}>{b.negative ? `-${b.letter}` : b.letter}</AppText>)}
        </View>
      </View>
      <View style={styles.keyRow}>
        <View style={styles.keyItem}><View style={[styles.keyLine, { backgroundColor: colors.text }]} /><AppText variant="caption" color="muted" numberOfLines={1}>Zero: kept nothing</AppText></View>
        <AppText variant="caption" color="muted" numberOfLines={1}>{below.length > 0 ? '- means spent more than came in' : 'Never below zero'}</AppText>
      </View>
    </View>
  );
}

/** The money across all accounts at each month's end as one line, the latest point marked. */
export function NetWorthChart({ points, spoken, height = 120 }: { points: readonly NetWorthPoint[]; spoken: string; height?: number }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const money = useMoney();
  const [width, setWidth] = useState(0);
  const line = netWorthLine(points, width, height);
  const first = points[0];
  const last = points[points.length - 1];
  const joined = line.points.map((p) => `${p.x},${p.y}`).join(' ');
  const end = line.points[line.points.length - 1];
  return (
    <View>
      <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} accessible accessibilityRole="image" accessibilityLabel={spoken}>
        {width > 0 && (
          <Svg width={width} height={height}>
            <Polyline points={joined} fill="none" stroke={colors.accent} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            {end && <Circle cx={end.x} cy={end.y} r={5} fill={colors.accent} />}
          </Svg>
        )}
        {width === 0 && <View style={{ height }} />}
      </View>
      <View style={styles.axis}>
        <AppText variant="caption" color="muted">{first ? first.month.toLocaleDateString('en-GB', { month: 'short' }) : ''}</AppText>
        <AppText variant="caption" color="muted">{last ? last.month.toLocaleDateString('en-GB', { month: 'short' }) : ''}</AppText>
      </View>
      <View style={styles.keyRow}>
        <AppText variant="caption" color="muted" numberOfLines={1}>Lowest {money.text(line.min)}</AppText>
        <AppText variant="caption" color="muted" numberOfLines={1}>Highest {money.text(line.max)}</AppText>
      </View>
    </View>
  );
}

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Spending by day of the week (Monday first), with the heaviest day highlighted. */
export function WeekdayChart({ data, height = 84 }: { data: number[]; height?: number }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const money = useMoney();
  const max = Math.max(...data, 1);
  const top = data.reduce((best, v, i) => (v > data[best]! ? i : best), 0);
  const total = data.reduce((s, v) => s + v, 0);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Spending by weekday. Highest on ${WEEKDAY_NAMES[top]}, ${money.spoken(data[top]!)}.`}>
      <View style={[styles.bars, { height, gap: 8 }]}>
        {data.map((v, i) => (
          <View key={i} style={styles.slot}>
            <View style={{ height: v > 0 ? Math.max((v / max) * height, 6) : 4, backgroundColor: i === top && v > 0 ? colors.accent : v > 0 ? colors.surfaceHigh : colors.border, borderRadius: 6 }} />
          </View>
        ))}
      </View>
      <View style={[styles.axis, { gap: 8 }]}>
        {WEEKDAY_LETTERS.map((l, i) => <AppText key={i} variant="caption" align="center" color={i === top && total > 0 ? 'accent' : 'muted'} style={styles.letter}>{l}</AppText>)}
      </View>
    </View>
  );
}

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** The last 7 days of spending as small bars (oldest first, today highlighted), for a quick sense of the week. */
export function WeekSpark({ data, now, height = 44 }: { data: number[]; now: Date; height?: number }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const money = useMoney();
  const max = Math.max(...data, 1);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Spending over the last ${data.length} days. Today ${money.spoken(data[data.length - 1] ?? 0)}.`}>
      <View style={[styles.bars, { height, gap: 6 }]}>
        {data.map((v, i) => (
          <View key={i} style={styles.slot}>
            <View style={{ height: v > 0 ? Math.max((v / max) * height, 5) : 3, borderRadius: 3, backgroundColor: i === data.length - 1 ? colors.accent : v > 0 ? colors.surfaceHigh : colors.border }} />
          </View>
        ))}
      </View>
      <View style={[styles.axis, { gap: 6 }]}>
        {data.map((_, i) => {
          const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (data.length - 1 - i));
          return <AppText key={i} variant="caption" align="center" color={i === data.length - 1 ? 'accent' : 'muted'} style={styles.letter}>{LETTERS[d.getDay()]}</AppText>;
        })}
      </View>
    </View>
  );
}

/** A single bar split into coloured shares, with a small gap between segments. */
export function StackedBar({ segments, label = 'Spending split by bucket' }: { segments: ReadonlyArray<{ color: string; value: number }>; label?: string }) {
  const { styles } = useThemedStyles(makeStyles);
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <View style={styles.stack} accessible accessibilityRole="image" accessibilityLabel={label}>
      {total > 0 && segments.filter((s) => s.value > 0).map((s, i) => <View key={i} style={{ flex: s.value, backgroundColor: s.color, borderRadius: radius.pill }} />)}
    </View>
  );
}

/** "▲ 12% vs last month", coloured by whether the change is good news. */
export function DeltaPill({ change, goodWhenDown = false, suffix = 'vs last month' }: { change: number | null; goodWhenDown?: boolean; suffix?: string }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  if (change === null) return <AppText variant="caption" color="muted">Nothing to compare with yet</AppText>;
  const up = change > 0;
  const flat = Math.abs(change) < 0.005;
  const good = goodWhenDown ? !up : up;
  const tint = flat ? colors.muted : good ? colors.income : colors.expense;
  const soft = flat ? colors.surfaceAlt : good ? colors.incomeSoft : colors.expenseSoft;
  return (
    <View style={styles.deltaRow} accessible accessibilityLabel={`${flat ? 'No change' : `${Math.round(Math.abs(change) * 100)} percent ${up ? 'higher' : 'lower'}`} ${suffix}`}>
      <View style={[styles.delta, { backgroundColor: soft }]}>
        {!flat && <Icon name={up ? 'arrowUp' : 'arrowDown'} size={12} color={tint} strokeWidth={2.6} />}
        <AppText variant="caption" tight color={tint} style={styles.deltaText}>{flat ? '0%' : `${Math.round(Math.abs(change) * 100)}%`}</AppText>
      </View>
      <AppText variant="caption" color="muted" numberOfLines={1} style={styles.deltaSuffix}>{suffix}</AppText>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    plot: { marginTop: spacing.sm },
    guide: { position: 'absolute', left: 0, right: 0, height: 1 },
    keyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginTop: spacing.xs },
    keyItem: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
    keyLine: { height: 2, width: 14, borderRadius: 1 },
    keySwatch: { height: 8, width: 8, borderRadius: 4 },
    trend: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, marginTop: spacing.sm },
    trendCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6, paddingVertical: 6, paddingHorizontal: 2, borderRadius: radius.md },
    trendBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, width: '100%' },
    bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
    slot: { flex: 1, justifyContent: 'flex-end' },
    axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
    letter: { flex: 1, fontWeight: '700' },
    stack: { flexDirection: 'row', height: 14, gap: 3, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
    rateRow: { flexDirection: 'row', gap: 4, marginTop: spacing.sm },
    rateCol: { flex: 1 },
    deltaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    delta: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, flexShrink: 0 },
    deltaText: { fontWeight: '800' },
    deltaSuffix: { flexShrink: 1 },
  });
