import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { describeCustom, startOfDay } from '@/application/date-ranges';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Sheet } from '../ui/Sheet';

import { fmtDate } from '@/application/dates';
interface Props {
  visible: boolean;
  initial: { from?: Date; to?: Date };
  onApply: (range: { from?: Date; to?: Date }) => void;
  onClose: () => void;
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const sameDay = (a?: Date, b?: Date) => !!a && !!b && a.getTime() === b.getTime();

/** Calendar for choosing any start and end date. Tap a day to start, tap another to finish. */
export function DateRangePicker({ visible, initial, onApply, onClose }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const today = startOfDay(new Date());
  const [from, setFrom] = useState<Date | undefined>(initial.from);
  const [to, setTo] = useState<Date | undefined>(initial.to);
  const [view, setView] = useState(() => new Date((initial.to ?? initial.from ?? today).getFullYear(), (initial.to ?? initial.from ?? today).getMonth(), 1));

  useEffect(() => {
    if (!visible) return;
    setFrom(initial.from);
    setTo(initial.to);
    const anchor = initial.to ?? initial.from ?? today;
    setView(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const tap = (day: Date) => {
    if (!from || (from && to)) {
      setFrom(day);
      setTo(undefined);
    } else if (day < from) {
      setTo(from);
      setFrom(day);
    } else {
      setTo(day);
    }
  };

  const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const lead = (new Date(view.getFullYear(), view.getMonth(), 1).getDay() + 6) % 7; // Monday first
  const cells: (Date | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => new Date(view.getFullYear(), view.getMonth(), i + 1))];
  while (cells.length % 7) cells.push(null);
  const isCurrentMonth = view.getFullYear() === today.getFullYear() && view.getMonth() === today.getMonth();

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Choose dates"
      footer={
        <View style={styles.actions}>
          <View style={styles.secondary}><Button title="Clear" variant="ghost" onPress={() => { setFrom(undefined); setTo(undefined); }} /></View>
          <View style={styles.primary}><Button title="Apply" disabled={!from} onPress={() => { onApply({ from, to }); onClose(); }} /></View>
        </View>
      }
    >
      <AppText variant="label" color="muted" accessibilityLiveRegion="polite">{from ? describeCustom({ from, to }) : 'Tap a start date, then an end date'}</AppText>

      <View style={styles.nav}>
        <IconButton icon="chevronLeft" label="Previous month" tone="filled" onPress={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))} />
        <AppText variant="subtitle" numberOfLines={1} align="center" style={styles.month}>{view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</AppText>
        <IconButton icon="chevronRight" label="Next month" tone="filled" disabled={isCurrentMonth} onPress={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))} />
      </View>

      <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {WEEKDAYS.map((w, i) => <AppText key={i} variant="caption" color="muted" align="center" style={styles.weekday}>{w}</AppText>)}
      </View>

      <View style={styles.grid}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={styles.cell} />;
          const future = d > today;
          const edge = sameDay(d, from) || sameDay(d, to);
          const inside = !!from && !!to && d > from && d < to;
          return (
            <Pressable
              key={i}
              style={styles.cell}
              disabled={future}
              onPress={() => tap(d)}
              accessibilityRole="button"
              accessibilityLabel={fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}
              accessibilityState={{ selected: edge || inside, disabled: future }}
            >
              <View style={[styles.day, inside && styles.inside, edge && styles.edge]}>
                <AppText variant="label" color={edge ? colors.accentText : 'text'} style={[future && styles.future, edge && styles.edgeText]}>{d.getDate()}</AppText>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    actions: { flexDirection: 'row', gap: spacing.md },
    primary: { flex: 3 },
    secondary: { flex: 2 },
    nav: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    month: { flex: 1, minWidth: 0 },
    week: { flexDirection: 'row' },
    weekday: { width: `${100 / 7}%` },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    cell: { width: `${100 / 7}%`, height: 48, alignItems: 'center', justifyContent: 'center' },
    day: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
    inside: { backgroundColor: colors.accentSoft, borderRadius: radius.sm },
    edge: { backgroundColor: colors.accent },
    edgeText: { fontWeight: '800' },
    future: { opacity: 0.3 },
  });
