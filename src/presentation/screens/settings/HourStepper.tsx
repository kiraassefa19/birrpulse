import { StyleSheet, View } from 'react-native';
import { hourWords, stepHour } from '@/application/alerts-form';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { IconButton } from '../../ui/IconButton';

/** Picks an hour of the day with minus and plus buttons, in words ("8 pm"), going round the clock. */
export function HourStepper({ label, hour, onChange, disabled }: { label: string; hour: number; onChange: (hour: number) => void; disabled?: boolean }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.row} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: hourWords(hour) }}>
      <AppText variant="label" color="muted" numberOfLines={2} style={styles.label}>{label}</AppText>
      <View style={styles.control}>
        <IconButton icon="chevronLeft" label={`Earlier: ${label}`} onPress={() => onChange(stepHour(hour, -1))} disabled={disabled} />
        <AppText variant="subtitle" align="center" tabular style={styles.value}>{hourWords(hour)}</AppText>
        <IconButton icon="chevronRight" label={`Later: ${label}`} onPress={() => onChange(stepHour(hour, 1))} disabled={disabled} />
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
    label: { flex: 1, minWidth: 0 },
    control: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, paddingHorizontal: 2, flexShrink: 0 },
    value: { minWidth: 72, paddingHorizontal: spacing.xs },
  });
